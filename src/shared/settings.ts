import { DEFAULT_SETTINGS } from './defaults.js';
import { parseOverlayPosition } from './position.js';
import type { LocaleSetting, ScrollMode, Settings, ThemeSetting } from './types.js';

export const LIMITS = {
  visibleLines: { min: 1, max: 15 },
  focusRow: { min: 1, max: 15 },
  fontSize: { min: 12, max: 160 },
  lineHeight: { min: 1, max: 2.5 },
  outlineStrength: { min: 0, max: 1 },
  speedCpm: { min: 0, max: 1000 },
  width: { min: 200, max: 3840 },
  opacity: { min: 0.1, max: 1 },
  layerOpacity: { min: 0, max: 1 },
  textLength: 200_000,
  fontFamilyLength: 300,
} as const;

const LOCALES: readonly LocaleSetting[] = ['auto', 'zh', 'en'];
const THEMES: readonly ThemeSetting[] = ['system', 'light', 'dark'];
const SCROLL_MODES: readonly ScrollMode[] = ['scroll', 'page'];
const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function normalizeNumber(value: unknown, fallback: number, min: number, max: number): number {
  const num = finiteNumber(value);
  return num === null ? fallback : clamp(num, min, max);
}

function normalizeInt(value: unknown, fallback: number, min: number, max: number): number {
  const num = finiteNumber(value);
  return num === null ? fallback : clamp(Math.round(num), min, max);
}

function normalizeBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

export function normalizeText(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  return value
    .replace(/\r\n?/g, '\n')
    .split(String.fromCharCode(0))
    .join('')
    .slice(0, LIMITS.textLength);
}

export function normalizeColor(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return HEX_COLOR.test(trimmed) ? trimmed.toLowerCase() : fallback;
}

export function normalizeFontFamily(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value
    .replace(/[<>{};]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LIMITS.fontFamilyLength);
  return cleaned.length > 0 ? cleaned : fallback;
}

function normalizeEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

/**
 * Merge an arbitrary (possibly partial or corrupt) object into a base Settings
 * value. Every field is validated and clamped; invalid fields keep the base
 * value. The returned object is always a fresh Settings instance.
 */
export function mergeSettings(input: unknown, base: Settings = DEFAULT_SETTINGS): Settings {
  const raw: Record<string, unknown> = isRecord(input) ? input : {};
  const pick = <K extends keyof Settings>(key: K): unknown => (key in raw && raw[key] !== undefined ? raw[key] : base[key]);

  const visibleLines = normalizeInt(
    pick('visibleLines'),
    base.visibleLines,
    LIMITS.visibleLines.min,
    LIMITS.visibleLines.max,
  );
  const focusRowRaw = normalizeInt(pick('focusRow'), base.focusRow, LIMITS.focusRow.min, LIMITS.focusRow.max);
  const focusRow = Math.min(focusRowRaw, visibleLines);

  // Persisted overlay position: null means "use the default position". A pair is
  // accepted only when both coordinates are valid finite numbers.
  let overlayX = base.overlayX;
  let overlayY = base.overlayY;
  const hasOverlayPosition = ('overlayX' in raw && raw.overlayX !== undefined) || ('overlayY' in raw && raw.overlayY !== undefined);
  if (hasOverlayPosition) {
    const rawX = 'overlayX' in raw && raw.overlayX !== undefined ? raw.overlayX : base.overlayX;
    const rawY = 'overlayY' in raw && raw.overlayY !== undefined ? raw.overlayY : base.overlayY;
    if (rawX === null && rawY === null) {
      overlayX = null;
      overlayY = null;
    } else {
      const parsed = parseOverlayPosition(rawX, rawY);
      if (parsed) {
        overlayX = parsed.x;
        overlayY = parsed.y;
      }
    }
  }

  return {
    text: normalizeText(pick('text'), base.text),
    visibleLines,
    focusRow,
    fontSize: normalizeInt(pick('fontSize'), base.fontSize, LIMITS.fontSize.min, LIMITS.fontSize.max),
    lineHeight: normalizeNumber(
      pick('lineHeight'),
      base.lineHeight,
      LIMITS.lineHeight.min,
      LIMITS.lineHeight.max,
    ),
    fontFamily: normalizeFontFamily(pick('fontFamily'), base.fontFamily),
    textColor: normalizeColor(pick('textColor'), base.textColor),
    outlineStrength: normalizeNumber(
      pick('outlineStrength'),
      base.outlineStrength,
      LIMITS.outlineStrength.min,
      LIMITS.outlineStrength.max,
    ),
    scrollMode: normalizeEnum(pick('scrollMode'), SCROLL_MODES, base.scrollMode),
    speedCpm: normalizeNumber(pick('speedCpm'), base.speedCpm, LIMITS.speedCpm.min, LIMITS.speedCpm.max),
    width: normalizeInt(pick('width'), base.width, LIMITS.width.min, LIMITS.width.max),
    opacity: normalizeNumber(pick('opacity'), base.opacity, LIMITS.opacity.min, LIMITS.opacity.max),
    mirrorHorizontal: normalizeBoolean(pick('mirrorHorizontal'), base.mirrorHorizontal),
    loop: normalizeBoolean(pick('loop'), base.loop),
    overlayX,
    overlayY,
    currentOpacity: normalizeNumber(
      pick('currentOpacity'),
      base.currentOpacity,
      LIMITS.layerOpacity.min,
      LIMITS.layerOpacity.max,
    ),
    nextOpacity: normalizeNumber(
      pick('nextOpacity'),
      base.nextOpacity,
      LIMITS.layerOpacity.min,
      LIMITS.layerOpacity.max,
    ),
    upcomingOpacity: normalizeNumber(
      pick('upcomingOpacity'),
      base.upcomingOpacity,
      LIMITS.layerOpacity.min,
      LIMITS.layerOpacity.max,
    ),
    pastOpacity: normalizeNumber(
      pick('pastOpacity'),
      base.pastOpacity,
      LIMITS.layerOpacity.min,
      LIMITS.layerOpacity.max,
    ),
    locale: normalizeEnum(pick('locale'), LOCALES, base.locale),
    theme: normalizeEnum(pick('theme'), THEMES, base.theme),
  };
}

/** Parse settings loaded from disk, falling back to defaults for bad fields. */
export function parseSettings(raw: unknown): Settings {
  return mergeSettings(raw, DEFAULT_SETTINGS);
}

/** Rounded pixel height of one visual line. */
export function lineHeightPx(settings: Pick<Settings, 'fontSize' | 'lineHeight'>): number {
  return Math.max(1, Math.round(settings.fontSize * settings.lineHeight));
}

/** Overlay window content height: visible lines x line height. */
export function overlayHeight(settings: Pick<Settings, 'visibleLines' | 'fontSize' | 'lineHeight'>): number {
  return settings.visibleLines * lineHeightPx(settings);
}
