# Bozz Teleprompter

开源、跨平台（Windows / macOS / Linux）的**透明背景悬浮提词器**，基于 Electron + TypeScript 构建。提词窗口完全透明、可鼠标穿透，控制窗口采用黑白灰极简风格，文稿与全部参数保存在本地 `userData/settings.json` 中。

Bilingual README: [中文](#中文) · [English](#english)

---

## 中文

### 功能特性

- **完全透明的提词窗口**：`transparent: true`、无边框、`#00000000` 背景、无阴影、始终置顶（`screen-saver` 层级，macOS 全屏/所有桌面可见）、不占任务栏。文字使用描边与柔和 `text-shadow` 保证可读，不依赖任何底色或遮罩。
- **鼠标穿透锁定与拖动**：提词窗口默认处于穿透锁定状态，点击直接落到后面的应用。锁定时把鼠标移到窗口左上角，会淡入一个黑白三点拖动把手（其余区域仍完全穿透）；在把手上按住即可拖动窗口，松开后位置保存到设置。解锁后可拖动整个窗口移动位置、拖动右边缘实时调整宽度；可通过控制窗口按钮、系统托盘或全局快捷键随时切换，不会锁死。控制窗口提供「重置提词窗口位置」按钮，一键回到主屏幕顶部居中。
- **两个窗口**：
  - 提词窗口：只渲染滚动文字，透明、无边框、默认穿透。
  - 控制窗口：文稿编辑、导入 `.txt` / `.md`（按纯文本读取）、全部参数设置、播放/暂停/重置、速度与进度控制；所有更改实时同步到提词窗口。
- **全部参数可配置并持久化**：
  - 文稿内容
  - 可见行数 N（1–15），提词窗口高度自动 = `N × 行高像素`
  - 字号（12–160 px）、行高倍数（1.0–2.5）、字体族（CSS `font-family`）、文字颜色（默认 `#ffffff`）、描边/阴影强度（0–100%）
  - 滚动速度：字/分钟（0–1000，中文按字、英文按词匀速滚动，避免短行过慢或长行过快），界面同时显示换算的「字/秒」；`requestAnimationFrame` + 时间差推进，跨行边界精确消耗字数预算，连续平滑不跳行
  - 翻页模式：可切换为手动翻页模式，每次翻过一个可见行数并带平滑过渡动画；默认全局快捷键 `Ctrl+↓` 下一页、`Ctrl+↑` 上一页（仅在翻页模式下注册，避免占用其他应用快捷键）
  - 提词窗口宽度（200–3840 px）、整体不透明度（10–100%）
  - 水平镜像翻转
  - 焦点行位置：当前行位于可见区域的第几行（1-based，默认第 2 行）
  - **行透明度分层**：当前行（默认 100%）、下一行（默认 50%）、再下一行及之后（默认 25%）、已滚过行（默认 20%）。滚动连续进行时，按「行中心距焦点行的小数距离」在这些档位之间**线性插值**，实现平滑的视觉重心过渡。
  - 自动换行：按窗口可用宽度折行（CJK 按字、拉丁按词、超长词硬折行），滚动以视觉行为单位，行高固定。
  - 滚动到末尾自动停止；可开启循环（最后一行滚过焦点行后回到开头）。
- **全局快捷键**（注册失败时不会崩溃，控制窗口会标记该项「注册失败」）：

  | 操作 | 默认快捷键 |
  | --- | --- |
  | 播放 / 暂停 | `CommandOrControl+Alt+Space` |
  | 加速（+20 字/分钟） | `CommandOrControl+Alt+Up` |
  | 减速（-20 字/分钟） | `CommandOrControl+Alt+Down` |
  | 回到开头 | `CommandOrControl+Alt+R` |
  | 显示 / 隐藏提词窗口 | `CommandOrControl+Alt+H` |
  | 切换穿透锁定 | `CommandOrControl+Alt+L` |
  | 翻到下一页（仅翻页模式） | `CommandOrControl+Down` |
  | 翻到上一页（仅翻页模式） | `CommandOrControl+Up` |

  macOS 上 `CommandOrControl` 对应 `Cmd`，Windows/Linux 对应 `Ctrl`。

- **系统托盘**：黑白简洁图标（`assets/tray.png`，macOS 使用模板图标 `assets/trayTemplate.png`），菜单包含显示/隐藏、播放/暂停、穿透锁定开关、打开控制窗口、退出。关闭控制窗口只会隐藏到托盘，不会退出应用。
- **界面**：黑白灰极简风格，无彩色强调；支持浅色/深色/跟随系统；界面文案支持中文 / English，默认跟随系统语言，可在控制窗口顶栏切换。
- **进度同步**：提词窗口渲染进程是滚动位置与播放状态的唯一数据源，通过 IPC 把状态同步到主进程与控制窗口；控制窗口显示当前进度和行号，可拖动进度条跳转。

### 快速开始

需要 Node.js ≥ 22.12（推荐 24）与 npm。首次安装或首次运行时 Electron 会下载对应平台的运行时二进制。

```bash
npm install
npm run build      # tsc 分别编译主进程(CJS)与渲染进程(ESM)，并复制静态资源
npm start          # 先 build，再启动 Electron 应用
npm run dev        # 同 start：编译后以开发方式启动
npm test           # vitest 单元测试
npm run test:watch # 监听模式
npm run dist       # 编译并用 electron-builder 打包当前平台安装包到 release/
npm run clean      # 删除 dist/
```

> 仓库不引入任何打包器：主进程 / preload / shared 由 `tsconfig.json` 编译为 CommonJS 到 `dist/`；渲染进程与 shared 由 `tsconfig.renderer.json` 编译为原生 ES module 到 `dist/renderer-build/`，静态 HTML/CSS 由 `scripts/copy-assets.mjs` 复制。渲染进程只使用原生 ES module + 原生 HTML/CSS。

### 打包配置

`electron-builder.yml`：

- Windows：NSIS 安装包 + Portable 可执行文件
- macOS：DMG + ZIP
- Linux：AppImage
- 图标由 `scripts/gen-icons.mjs` 用纯 Node 生成（`assets/tray.png`、`assets/trayTemplate.png`、`build/icon.png`），无额外图像依赖。

`.github/workflows/build.yml` 在 `windows-latest`、`macos-latest`、`ubuntu-latest` 三个平台执行 `npm test` 与 `npm run build`；推送 `v*` 标签时额外执行 `npm run dist -- --publish never`，并把 `release/` 下的产物上传到对应的 GitHub Release。

### 跨平台说明与已知限制

- **Windows**：在 Windows 10/11（DWM 合成开启）下透明、无边框、置顶、点击穿透均正常工作。高 DPI 缩放下系统会对窗口尺寸做物理像素取整，主进程在应用几何尺寸时会做一次校正，使内容区高度严格等于 `可见行数 × 行高`。源码在 Windows 11 上实测启动与交互通过。
- **macOS**：使用 `alwaysOnTop` 的 `screen-saver` 层级，并设置 `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })`，可覆盖全屏应用与所有桌面。未在 macOS 真机上运行验证（本次开发环境为 Windows）；`Cmd+Alt+...` 快捷键由 Electron `globalShortcut` 注册。未签名/未公证的构建首次打开需右键「打开」，或执行 `xattr -dr com.apple.quarantine "/Applications/Bozz Teleprompter.app"`。
- **Linux**：
  - 透明窗口依赖支持 ARGB/合成的窗口管理器（如 picom、kwin、mutter 等，需开启合成）。没有合成器的环境（部分 X11 裸桌面、部分 Wayland 合成器）可能显示黑色背景、无法透明或点击穿透异常。
  - 应用启动时附加了 `--enable-transparent-visuals`。Wayland 下 Electron 的透明、窗口定位与全局快捷键可能受合成器/门户限制，建议优先使用 X11 会话或 XWayland。
  - 全局快捷键依赖桌面环境对 `XGrabKey` / 全局热键的支持，Wayland 下可能注册失败；失败时控制窗口会显示「注册失败」，托盘与界面按钮仍可使用。
  - 系统托盘在部分桌面需要 `libappindicator` / StatusNotifier 支持，否则可能不显示图标。
  - `setIgnoreMouseEvents(true, { forward: true })` 的 `forward` 选项在部分 Linux 环境可能无效；代码在异常时回退为普通 `setIgnoreMouseEvents(true)`。
  - 未在 Linux 真机上运行验证。
- **通用限制**：
  - 全局快捷键若被其他程序占用会注册失败（不影响其余功能）。
  - 自动换行用 canvas `measureText` 测量，字体连字/字距与 DOM 渲染可能有极小差异；Emoji 与复杂文字按近似宽度折行。
  - 仅保存配置（文稿与参数），不保存滚动位置与播放状态；重启后回到开头。
  - 提词窗口位置（拖动结束后）会持久化到 `settings.json`，启动时恢复到最后位置；若保存位置所在的显示器已不存在，则回退到主显示器顶部居中。拖动时窗口被限制在当前显示器工作区内；控制窗口的「重置提词窗口位置」按钮可随时回到顶部居中。不支持同时打开多个提词窗口。
  - 安装包未做代码签名，也没有自动更新功能。

### 项目结构

```
src/
  main/                 # Electron 主进程：窗口、托盘、全局快捷键、IPC、设置存储
    main.ts
    settingsStore.ts
  preload/              # contextBridge 安全 API（contextIsolation: true, nodeIntegration: false）
    preload.ts
  renderer/
    overlay/            # 透明提词窗口（原生 HTML/CSS/ES module）
      index.html  style.css  main.ts
    control/            # 黑白极简控制窗口
      index.html  style.css  main.ts
  shared/               # 类型、默认设置、纯函数（透明度插值、滚动、换行、设置校验/合并、i18n）
tests/                  # vitest 单元测试
scripts/                # 静态资源复制、清理、图标生成
assets/ build/          # 托盘图标、应用图标
.github/workflows/      # 三平台 CI 与 tag 发布
```

配置存储位置：Electron `app.getPath('userData')/settings.json`（开发模式通常是 `%APPDATA%\bozz-teleprompter\settings.json`、`~/Library/Application Support/bozz-teleprompter/settings.json`、`~/.config/bozz-teleprompter/settings.json`）。

### 许可证

[MIT](./LICENSE)

---

## English

### Features

- **Fully transparent overlay window**: `transparent: true`, frameless, `#00000000` background, no shadow, always on top at the `screen-saver` level (also visible on all workspaces / full-screen apps on macOS), skipped from the taskbar. Text readability comes from an outline and soft `text-shadow` only — no background plate, gradient or border fill anywhere.
- **Click-through lock & dragging**: the overlay starts locked and click-through, so clicks reach the app behind it. While locked, hover the top-left corner of the overlay to fade in a minimal black/white three-dot drag grip (the rest of the window stays fully click-through); press and drag the grip to move the overlay, and its position is persisted on release. Unlocked, drag anywhere on the overlay to move it or drag its right edge to resize. Toggle the lock from the control window, the tray menu or a global shortcut, so it can never get stuck. The control window also has a "Reset overlay position" button to return to top-centre.
- **Two windows**:
  - Overlay: only renders the scrolling script, transparent and frameless, click-through by default.
  - Control window: edit/import scripts (`.txt` / `.md`, read as plain text), configure every parameter, play/pause/reset, adjust speed and scrub the progress bar. Every change is synced live to the overlay.
- **Persisted settings** (stored as JSON in Electron `userData`):
  - Script text
  - Visible lines N (1–15); overlay height is derived automatically as `N × lineHeightPx`
  - Font size (12–160 px), line-height multiplier (1.0–2.5), font family (CSS `font-family`), text colour (default `#ffffff`), outline / shadow strength (0–100%)
  - Scroll speed in readable units (0–1000 CJK chars / words per minute) with a live units/second readout; driven by `requestAnimationFrame` + frame delta so short and long lines roll at a steady reading pace
  - Page mode: switch to manual paging (advances by visible lines with a smooth transition); default global shortcuts `Ctrl+↓` (next page) and `Ctrl+↑` (previous page) are registered only while page mode is active
  - Overlay width (200–3840 px) and overall opacity (10–100%)
  - Horizontal mirror
  - Focus row: which visible row holds the current line (1-based, default row 2)
  - **Line opacity layers**: current line (default 100%), next line (50%), upcoming lines 2+ (25%), past lines (20%). While scrolling continuously, each line's opacity is **linearly interpolated between these tiers by the fractional distance of the line centre from the focus row**. The pure function lives in `src/shared/opacity.ts` and is unit-tested.
  - Auto-wrap by the overlay width (CJK breaks per character, Latin per word, over-long words are hard-broken); scrolling is measured in visual lines with a fixed line height.
  - Stop at the end, with an optional loop mode.
- **Global shortcuts** (registration failures are tolerated and flagged in the control window):

  | Action | Default shortcut |
  | --- | --- |
  | Play / Pause | `CommandOrControl+Alt+Space` |
  | Speed up (+20 words/min) | `CommandOrControl+Alt+Up` |
  | Slow down (-20 words/min) | `CommandOrControl+Alt+Down` |
  | Back to start | `CommandOrControl+Alt+R` |
  | Show / hide overlay | `CommandOrControl+Alt+H` |
  | Toggle click-through lock | `CommandOrControl+Alt+L` |
  | Next page (page mode only) | `CommandOrControl+Down` |
  | Previous page (page mode only) | `CommandOrControl+Up` |

  `CommandOrControl` maps to `Cmd` on macOS and `Ctrl` on Windows/Linux.

- **System tray**: monochrome icon (`assets/tray.png`; `assets/trayTemplate.png` on macOS). Menu: show/hide overlay, play/pause, click-through lock checkbox, open control window, quit. Closing the control window hides it to the tray.
- **UI**: minimal black/white/grey theme with no colour accents; light, dark or follow-system; Chinese/English UI that follows the system language by default and can be switched in the control window header.
- **Progress**: the overlay renderer owns the scroll position and playback state; it reports status to the main process over IPC, which broadcasts it to the control window. The control window shows progress, line numbers and a draggable seek bar.

### Quick start

Requires Node.js ≥ 22.12 (24 recommended) and npm. On first install/run Electron downloads its platform binary.

```bash
npm install
npm run build      # tsc compiles main (CJS) and renderer (ESM), then copies static assets
npm start          # build, then launch Electron
npm run dev        # same as start: build and launch for development
npm test           # vitest unit tests
npm run test:watch # watch mode
npm run dist       # build + package the current platform into release/
npm run clean      # remove dist/
```

No bundler is used: the main process, preload and shared modules compile via `tsconfig.json` to CommonJS in `dist/`; renderer code and shared modules compile via `tsconfig.renderer.json` to native ES modules in `dist/renderer-build/`; plain HTML/CSS are copied by `scripts/copy-assets.mjs`. Renderers use only native ES modules + native HTML/CSS.

### Packaging

`electron-builder.yml` targets:

- Windows: NSIS installer + portable executable
- macOS: DMG + ZIP
- Linux: AppImage
- Icons are generated with pure Node in `scripts/gen-icons.mjs` (`assets/tray.png`, `assets/trayTemplate.png`, `build/icon.png`).

`.github/workflows/build.yml` runs `npm test` and `npm run build` on `windows-latest`, `macos-latest` and `ubuntu-latest`. On `v*` tags it additionally runs `npm run dist -- --publish never` and uploads `release/*` to the matching GitHub Release.

### Platform notes & known limitations

- **Windows**: transparency, frameless window, always-on-top and click-through work on Windows 10/11 with DWM composition. At non-integer DPI scaling Windows rounds window sizes to physical pixels; the main process corrects the content box so the overlay height equals `visibleLines × lineHeight` exactly. Development and interactive verification were done on Windows 11.
- **macOS**: uses the `screen-saver` window level plus `setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })` so the overlay can cover full-screen apps and all desktops. Not run on real macOS hardware here (development machine is Windows). Unsigned/un-notarised builds have to be opened via right-click → Open or `xattr -dr com.apple.quarantine "/Applications/Bozz Teleprompter.app"`.
- **Linux**:
  - Transparency requires a compositing window manager with ARGB support (picom, kwin, mutter, …). Without a compositor the overlay may show a black background or click-through may misbehave.
  - The app adds `--enable-transparent-visuals` on Linux. Under Wayland, transparency, window positioning and global shortcuts depend on the compositor/portal; prefer an X11 session or XWayland.
  - Global shortcuts depend on `XGrabKey` / desktop hotkey support and may fail to register on Wayland; failures are shown in the control window and the tray/control buttons remain available.
  - Tray icons may require `libappindicator` / StatusNotifier support depending on the desktop.
  - The `forward` option of `setIgnoreMouseEvents(true, { forward: true })` is not honoured everywhere; the code falls back to plain `setIgnoreMouseEvents(true)` if needed.
  - Not run on real Linux hardware here.
- **General**:
  - A global shortcut can fail to register if another app already owns it; all other functionality keeps working.
  - Auto-wrap measures with canvas `measureText`; ligatures/kerning may differ slightly from DOM rendering and emoji/complex scripts use approximate widths.
  - Only configuration (script + settings) is persisted; scroll position and playing state are not.
  - The overlay position is persisted after dragging and restored on startup; if the saved position lies on a display that no longer exists, it falls back to the default top-centre of the primary display. While dragging the overlay is clamped to the current display's work area; the control window's "Reset overlay position" button returns it to top-centre. Only one overlay is supported.
  - Installers are not code-signed and there is no auto-update.

### Project layout

```
src/
  main/                 # Electron main process: windows, tray, shortcuts, IPC, settings store
    main.ts
    settingsStore.ts
  preload/              # contextBridge API (contextIsolation: true, nodeIntegration: false)
    preload.ts
  renderer/
    overlay/            # transparent teleprompter overlay (native HTML/CSS/ES modules)
      index.html  style.css  main.ts
    control/            # black & white control window
      index.html  style.css  main.ts
  shared/               # types, defaults, pure functions (opacity, scrolling, wrapping, settings validation, i18n)
tests/                  # vitest unit tests
scripts/                # asset copying, cleaning, icon generation
assets/ build/          # tray icons and app icon
.github/workflows/      # 3-platform CI and tag releases
```

Settings file: `app.getPath('userData')/settings.json` (typically `%APPDATA%\bozz-teleprompter\settings.json` in dev, `~/Library/Application Support/bozz-teleprompter/settings.json`, `~/.config/bozz-teleprompter/settings.json`).

### License

[MIT](./LICENSE)
