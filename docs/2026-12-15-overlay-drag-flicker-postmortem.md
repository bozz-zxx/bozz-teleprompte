# 拖动透明提词窗口闪烁与卡顿问题复盘

- 日期：2026-12-15
- 环境：Windows 11、Electron 45.7、系统显示缩放 125%
- 状态：已修复并验证

## 问题现象

拖动透明提词窗口（overlay）时窗口明显闪烁且卡顿，移动速度越快闪烁越快。拖动过程中窗口尺寸会异常膨胀，例如从 860×310 增大到 1364×668。

## 根因

完整链路：

1. 渲染进程 `handleMovePointerMove` 在每个 `requestAnimationFrame` 中调用 `api.moveOverlay`，经 IPC 进入主进程 `overlay:move` 处理器，最终调用 `overlayWindow.setPosition(next.x, next.y, false)`。
2. overlay 窗口配置为 `transparent: true`、`useContentSize: true` 的无边框窗口。在 125% 非整数缩放环境下，反复调用 `setPosition` 时，Electron 会回读当前窗口 bounds 并按内容尺寸换算窗口尺寸，产生取整累积：即使目标 x/y 完全不变，每次调用 bounds 宽高也会增大约 1px。
3. 窗口尺寸每次变化都会触发渲染进程的 `resize` 事件，进入 `rebuildLines()`：
   - 可用宽度变化导致每次都用 canvas 重新测量并换行（日志中行数从 10 变为 9、8、7）；
   - `rebuildDom()` 用 `replaceChildren` 清空并重建全部 `.line` DOM，新节点 `opacity: 0`，要等下一帧 `draw()` 才恢复，形成空白闪烁。
4. 拖动期间 `resize` → `rebuildLines` → `rebuildDom` 高频触发（约 70-110 次/秒），叠加主进程高频同步窗口调用，造成明显卡顿与闪烁；移动越快，pointermove/setPosition 越密集，闪烁越快。

### 日志证据

- 复现三段解锁模式拖动，共 1465 次移动调用，速率约 90-120 次/秒。
- 第一段开头连续 14 次 IPC 入参 x/y 完全相同（249, 53），窗口 bounds 却从 861×311 逐步增大到 879×328。
- 三段拖动结束时窗口内容尺寸分别膨胀到 1364×668、1368×600、1200×620；松手后 `applyOverlayGeometry` 才将其校正回 860×310。
- 拖动期间 `resize`/`rebuildDom` 触发约 1070 次。
- 主进程单次 `setPosition` 耗时：中位 1.68ms、p90 2.79ms、最大 6.08ms。

## 假设排查结论

通过 17 条临时日志埋点采集复现日志：

- H1（高频 IPC + `setPosition` 移动透明窗口导致开销/尺寸异常）：**成立**，并定位到 `setPosition` 引起的窗口尺寸累积漂移，进而触发高频 resize 重建。
- H2（锁定模式交互/穿透/焦点状态反复切换导致闪烁）：**不成立**。拖动期间 `setOverlayInteractive`、`applyLockState` 切换 0 次，无 `pointercancel`；本次复现为解锁模式拖动。
- H3（拖动结束设置广播导致全量重建）：**不成立**（不是拖动中闪烁主因）。`settings:changed` 全程仅 4 次（含启动 1 次），只在每次松手时发生一次。
- H4（每行 `will-change: opacity` 合成层过多）：**不成立**。当时文本仅 7-10 行，`draw()` 次数与 DOM 重建次数一致。

## 修复方案

### 1. `src/main/main.ts`

- 新增 `overlayContentSize(workArea)`：按目标显示器 `workArea` 限制 `settings.width`，高度使用 `overlayHeight(settings)`，得到固定的内容尺寸。
- `overlay:move`、`overlay:move-end`、`overlay:reset-position` 中不再使用 `setPosition`，改为用固定内容宽高做位置 clamp，并调用 `overlayWindow.setBounds({ x, y, width, height }, false)`，避免 `setPosition` 回读当前 bounds 产生的尺寸漂移。

### 2. `src/renderer/overlay/main.ts`

- `rebuildLines()` 在 `rebuildDom()` 之后立即调用 `draw()`，避免重建后新行以 `opacity: 0` 空白至少一帧造成闪烁；覆盖 resize、settings 变更等重建路径。

## 验证

- `npm run build`：主进程与渲染进程 TypeScript 编译通过。
- `npm test`：5 个测试文件、50 项测试全部通过。
- 实际启动应用测试：
  - 锁定模式拖动左上角三点把手：无闪烁、不卡顿，窗口尺寸稳定。
  - 解锁模式拖动窗口任意位置：无闪烁、不卡顿，松手后位置持久化正常。

## 经验与后续建议

- 透明无边框且启用 `useContentSize` 的窗口，在非整数 DPI 缩放下应避免反复调用 `setPosition`，移动时应显式传入固定尺寸使用 `setBounds`（或 `setContentBounds`）。
- 窗口 resize 目前仍会全量重建行 DOM，后续可考虑复用已有行节点或仅在文本/宽度实际变化时重建，以进一步降低真实 resize 场景的开销。
- 涉及窗口尺寸、DPI、多显示器的改动，建议在 100%、125%、150% 等缩放比例下分别回归。
