export type LocaleSetting = 'auto' | 'zh' | 'en';
export type ResolvedLocale = 'zh' | 'en';
export type ThemeSetting = 'system' | 'light' | 'dark';
export type ScrollMode = 'scroll' | 'page';

/** Opacity tiers for the visible line layers. All values are in [0, 1]. */
export interface LayerOpacities {
  /** Opacity of the line sitting exactly on the focus row. */
  currentOpacity: number;
  /** Opacity of the line one row below the focus row. */
  nextOpacity: number;
  /** Opacity of lines two rows below the focus row and further. */
  upcomingOpacity: number;
  /** Opacity of lines above the focus row. */
  pastOpacity: number;
}

export interface Settings extends LayerOpacities {
  text: string;
  /** Number of visible visual lines (1-15). */
  visibleLines: number;
  /** 1-based row inside the overlay where the current line is placed. */
  focusRow: number;
  /** Font size in CSS pixels. */
  fontSize: number;
  /** Line height multiplier. */
  lineHeight: number;
  /** CSS font-family stack. */
  fontFamily: string;
  /** Text colour as #rrggbb. */
  textColor: string;
  /** Outline / shadow strength in [0, 1]. */
  outlineStrength: number;
  /** Scroll mode: continuous word-paced scroll or manual page turning. */
  scrollMode: ScrollMode;
  /** Scroll speed in readable units (CJK chars / words) per minute (0-1000). */
  speedCpm: number;
  /** Overlay window width in CSS pixels. */
  width: number;
  /** Overall overlay opacity in [0.1, 1]. */
  opacity: number;
  mirrorHorizontal: boolean;
  loop: boolean;
  /** Persisted overlay window position (DIP), or null for the default top-centre. */
  overlayX: number | null;
  overlayY: number | null;
  locale: LocaleSetting;
  theme: ThemeSetting;
}

export type ShortcutId =
  | 'togglePlay'
  | 'speedUp'
  | 'speedDown'
  | 'reset'
  | 'toggleOverlay'
  | 'toggleLock'
  | 'nextPage'
  | 'prevPage';

export interface ShortcutInfo {
  id: ShortcutId;
  accelerator: string;
  registered: boolean;
  /** False when the shortcut is intentionally inactive in the current mode. */
  active: boolean;
}

export interface OverlayStatus {
  /** Visual-line coordinate currently positioned on the focus row (float). */
  position: number;
  /** Total number of visual lines after wrapping. */
  totalLines: number;
  /** Highest position for non-loop playback (totalLines - 1). */
  maxScroll: number;
  isPlaying: boolean;
  /** Progress in [0, 1] derived from position / maxScroll. */
  progress: number;
  /** 1-based visual line number nearest to the focus row. */
  lineNumber: number;
}

export interface ResolvedMeta {
  locale: ResolvedLocale;
  platform: string;
  version: string;
  shortcuts: ShortcutInfo[];
}

export interface AppState {
  status: OverlayStatus;
  locked: boolean;
  overlayVisible: boolean;
  meta: ResolvedMeta;
}

export type PlaybackCommand =
  | { type: 'play' }
  | { type: 'pause' }
  | { type: 'toggle' }
  | { type: 'reset' }
  | { type: 'nextPage' }
  | { type: 'prevPage' }
  | { type: 'seek'; position: number };
