import type { ResolvedLocale } from './types.js';

const zh = {
  'app.subtitle': '透明悬浮提词器',
  'common.on': '开',
  'common.off': '关',
  'lang.label': '界面语言',
  'lang.auto': '跟随系统',
  'lang.zh': '中文',
  'lang.en': 'English',
  'theme.label': '外观',
  'theme.system': '跟随系统',
  'theme.light': '浅色',
  'theme.dark': '深色',

  'editor.heading': '文稿',
  'editor.placeholder': '在此输入或粘贴提词文稿…',
  'editor.import': '导入 txt / md',
  'editor.clear': '清空',
  'editor.chars': '{n} 字符',
  'editor.visualLines': '{n} 视觉行',
  'editor.fileHint': '支持 .txt 与 .md，按纯文本导入',
  'editor.imported': '已导入：{name}',

  'settings.heading': '参数',
  'group.layout': '布局',
  'group.type': '文字',
  'group.layers': '行透明度分层',
  'group.scroll': '滚动',
  'group.shortcuts': '全局快捷键',
  'settings.visibleLines': '可见行数',
  'settings.focusRow': '焦点行位置',
  'settings.focusRowHint': '当前行位于可见区域的第几行（1 = 最上方）。上方行显示为已滚过层。',
  'settings.width': '提词窗口宽度 (px)',
  'settings.opacity': '整体不透明度',
  'settings.fontSize': '字号 (px)',
  'settings.lineHeight': '行高倍数',
  'settings.fontFamily': '字体族（CSS font-family）',
  'settings.fontPreset': '常用字体',
  'font.system': '系统无衬线',
  'font.serif': '衬线',
  'font.mono': '等宽',
  'font.custom': '自定义',
  'settings.textColor': '文字颜色',
  'settings.outline': '描边 / 阴影强度',
  'settings.mirror': '水平镜像翻转',
  'settings.loop': '滚动到末尾后循环',
  'settings.heightNote': '窗口高度自动计算：{lines} 行 × {px} px = {height} px',

  'layers.hint': '每行透明度按「行中心距焦点行的小数距离」在各档位间线性插值，滚动时平滑过渡。',
  'layers.current': '当前行',
  'layers.next': '下一行',
  'layers.upcoming': '再下一行及之后',
  'layers.past': '已滚过行',

  'speed.label': '滚动速度',
  'speed.cpm': '字/分钟',
  'speed.cps': '≈ {n} 字/秒',
  'speed.range': '0 – 1000 字/分钟',
  'speed.hint': '中文按字、英文按词匀速滚动，避免短行过慢或长行过快。',

  'shortcut.togglePlay': '播放 / 暂停',
  'shortcut.speedUp': '加速',
  'shortcut.speedDown': '减速',
  'shortcut.reset': '回到开头',
  'shortcut.toggleOverlay': '显示 / 隐藏提词窗口',
  'shortcut.toggleLock': '切换穿透锁定',
  'shortcut.hint': '全局快捷键在其他应用中同样生效；每次加速/减速 ±{n} 字/分钟。',
  'shortcut.failed': '注册失败（可能被其他程序占用）',

  'transport.play': '播放',
  'transport.pause': '暂停',
  'transport.reset': '重置',
  'transport.progress': '进度',
  'transport.statusPlaying': '滚动中',
  'transport.statusPaused': '已暂停',
  'transport.statusHidden': '提词窗口已隐藏',
  'transport.lineInfo': '第 {line} / {total} 视觉行',
  'transport.lock': '锁定穿透',
  'transport.unlock': '解锁（可拖动）',
  'transport.lockedHint': '鼠标穿透已开启：点击会落到后面的应用；悬停左上角把手可拖动窗口。',
  'transport.unlockedHint': '已解锁：拖动提词窗口移动，拖右边缘调整宽度。',
  'transport.resetPosition': '重置提词窗口位置',
  'transport.playShortcut': '播放/暂停',
  'transport.lockShortcut': '锁定切换',

  'tray.showOverlay': '显示提词窗口',
  'tray.hideOverlay': '隐藏提词窗口',
  'tray.play': '播放',
  'tray.pause': '暂停',
  'tray.lock': '锁定穿透（鼠标穿透）',
  'tray.unlock': '解锁（拖动与调整宽度）',
  'tray.openControl': '打开控制窗口',
  'tray.quit': '退出',
} as const;

export type MessageKey = keyof typeof zh;

const en: Record<MessageKey, string> = {
  'app.subtitle': 'Transparent floating teleprompter',
  'common.on': 'On',
  'common.off': 'Off',
  'lang.label': 'Language',
  'lang.auto': 'Follow system',
  'lang.zh': '中文',
  'lang.en': 'English',
  'theme.label': 'Appearance',
  'theme.system': 'Follow system',
  'theme.light': 'Light',
  'theme.dark': 'Dark',

  'editor.heading': 'Script',
  'editor.placeholder': 'Type or paste your script here…',
  'editor.import': 'Import txt / md',
  'editor.clear': 'Clear',
  'editor.chars': '{n} characters',
  'editor.visualLines': '{n} visual lines',
  'editor.fileHint': 'Supports .txt and .md, imported as plain text',
  'editor.imported': 'Imported: {name}',

  'settings.heading': 'Settings',
  'group.layout': 'Layout',
  'group.type': 'Typography',
  'group.layers': 'Line opacity layers',
  'group.scroll': 'Scrolling',
  'group.shortcuts': 'Global shortcuts',
  'settings.visibleLines': 'Visible lines',
  'settings.focusRow': 'Focus row',
  'settings.focusRowHint': 'Row where the current line sits (1 = top). Rows above use the past layer.',
  'settings.width': 'Overlay width (px)',
  'settings.opacity': 'Overall opacity',
  'settings.fontSize': 'Font size (px)',
  'settings.lineHeight': 'Line height',
  'settings.fontFamily': 'Font family (CSS font-family)',
  'settings.fontPreset': 'Common stacks',
  'font.system': 'System sans-serif',
  'font.serif': 'Serif',
  'font.mono': 'Monospace',
  'font.custom': 'Custom',
  'settings.textColor': 'Text colour',
  'settings.outline': 'Outline / shadow strength',
  'settings.mirror': 'Mirror horizontally',
  'settings.loop': 'Loop at end of script',
  'settings.heightNote': 'Window height is automatic: {lines} lines × {px} px = {height} px',

  'layers.hint':
    'Each line opacity is linearly interpolated between tiers by the fractional distance of its centre from the focus row, so transitions stay smooth while scrolling.',
  'layers.current': 'Current line',
  'layers.next': 'Next line',
  'layers.upcoming': 'Upcoming (2+)',
  'layers.past': 'Past lines',

  'speed.label': 'Scroll speed',
  'speed.cpm': 'words/min',
  'speed.cps': '≈ {n} words/s',
  'speed.range': '0 – 1000 words/min',
  'speed.hint': 'Rolls at a steady pace (CJK chars / words), so short lines do not crawl and long lines do not rush.',

  'shortcut.togglePlay': 'Play / Pause',
  'shortcut.speedUp': 'Speed up',
  'shortcut.speedDown': 'Slow down',
  'shortcut.reset': 'Back to start',
  'shortcut.toggleOverlay': 'Show / hide overlay',
  'shortcut.toggleLock': 'Toggle click-through lock',
  'shortcut.hint': 'Global shortcuts work from any app; speed steps are ±{n} words/min.',
  'shortcut.failed': 'Not registered (another app may own it)',

  'transport.play': 'Play',
  'transport.pause': 'Pause',
  'transport.reset': 'Reset',
  'transport.progress': 'Progress',
  'transport.statusPlaying': 'Rolling',
  'transport.statusPaused': 'Paused',
  'transport.statusHidden': 'Overlay hidden',
  'transport.lineInfo': 'Line {line} / {total} visual',
  'transport.lock': 'Lock click-through',
  'transport.unlock': 'Unlock (drag & resize)',
  'transport.lockedHint': 'Click-through is on: clicks reach the app behind the overlay; hover the top-left grip to drag it.',
  'transport.unlockedHint': 'Unlocked: drag the overlay to move it, drag its right edge to resize.',
  'transport.resetPosition': 'Reset overlay position',
  'transport.playShortcut': 'Play/Pause',
  'transport.lockShortcut': 'Lock toggle',

  'tray.showOverlay': 'Show overlay',
  'tray.hideOverlay': 'Hide overlay',
  'tray.play': 'Play',
  'tray.pause': 'Pause',
  'tray.lock': 'Lock click-through',
  'tray.unlock': 'Unlock (drag & resize)',
  'tray.openControl': 'Open control window',
  'tray.quit': 'Quit',
};

const dictionaries: Record<ResolvedLocale, Record<MessageKey, string>> = { zh, en };

export type TranslateParams = Record<string, string | number>;

export function translate(locale: ResolvedLocale, key: MessageKey, params?: TranslateParams): string {
  const dict = dictionaries[locale] ?? dictionaries.en;
  let text = dict[key] ?? dictionaries.en[key] ?? key;
  if (params) {
    for (const [name, value] of Object.entries(params)) {
      text = text.split(`{${name}}`).join(String(value));
    }
  }
  return text;
}

export function resolveSystemLocale(systemLocale: string): ResolvedLocale {
  return systemLocale.toLowerCase().startsWith('zh') ? 'zh' : 'en';
}

export { zh as zhMessages, en as enMessages };
