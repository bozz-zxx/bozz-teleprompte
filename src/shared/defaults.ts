import type { Settings } from './types.js';

export const DEFAULT_SAMPLE_TEXT = [
  '欢迎使用 Bozz Teleprompter。这是一段示例文稿，在控制窗口里替换成你的内容即可。',
  'Welcome to Bozz Teleprompter. Replace this sample script with your own in the control window.',
].join('\n\n');

export const SYSTEM_FONT_STACK =
  'system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif';

export const DEFAULT_SETTINGS: Settings = {
  text: DEFAULT_SAMPLE_TEXT,
  visibleLines: 5,
  focusRow: 2,
  fontSize: 44,
  lineHeight: 1.4,
  fontFamily: SYSTEM_FONT_STACK,
  textColor: '#ffffff',
  outlineStrength: 0.55,
  scrollMode: 'scroll',
  speedCpm: 200,
  width: 860,
  opacity: 1,
  mirrorHorizontal: false,
  loop: false,
  overlayX: null,
  overlayY: null,
  currentOpacity: 1,
  nextOpacity: 0.5,
  upcomingOpacity: 0.25,
  pastOpacity: 0.2,
  locale: 'auto',
  theme: 'system',
};
