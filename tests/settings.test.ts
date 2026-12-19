import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/shared/defaults.js';
import {
  LIMITS,
  lineHeightPx,
  mergeSettings,
  normalizeColor,
  normalizeFontFamily,
  normalizeText,
  overlayHeight,
  parseSettings,
} from '../src/shared/settings.js';

describe('parseSettings / mergeSettings', () => {
  it('returns a fresh copy of the defaults for missing or corrupt input', () => {
    const fromUndefined = parseSettings(undefined);
    const fromNull = parseSettings(null);
    const fromArray = parseSettings([1, 2, 3]);
    const fromString = parseSettings('nope');
    expect(fromUndefined).toEqual(DEFAULT_SETTINGS);
    expect(fromNull).toEqual(DEFAULT_SETTINGS);
    expect(fromArray).toEqual(DEFAULT_SETTINGS);
    expect(fromString).toEqual(DEFAULT_SETTINGS);
    expect(fromUndefined).not.toBe(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.visibleLines).toBe(5);
    expect(DEFAULT_SETTINGS.focusRow).toBe(2);
    expect(DEFAULT_SETTINGS.currentOpacity).toBe(1);
    expect(DEFAULT_SETTINGS.nextOpacity).toBe(0.5);
    expect(DEFAULT_SETTINGS.upcomingOpacity).toBe(0.25);
    expect(DEFAULT_SETTINGS.pastOpacity).toBe(0.2);
  });

  it('merges a partial update and preserves untouched fields', () => {
    const base = mergeSettings({ text: 'hello', fontSize: 60, speedCpm: 240 });
    const updated = mergeSettings({ speedCpm: 180, mirrorHorizontal: true }, base);
    expect(updated.text).toBe('hello');
    expect(updated.fontSize).toBe(60);
    expect(updated.speedCpm).toBe(180);
    expect(updated.mirrorHorizontal).toBe(true);
    expect(updated.visibleLines).toBe(base.visibleLines);
    expect(base.speedCpm).toBe(240);
  });

  it('clamps visible lines and focus row into valid ranges', () => {
    expect(mergeSettings({ visibleLines: 99 }).visibleLines).toBe(15);
    expect(mergeSettings({ visibleLines: -3 }).visibleLines).toBe(1);
    expect(mergeSettings({ visibleLines: 3.7 }).visibleLines).toBe(4);

    const focusClamped = mergeSettings({ visibleLines: 3, focusRow: 9 });
    expect(focusClamped.focusRow).toBe(3);
    expect(mergeSettings({ focusRow: 0 }).focusRow).toBe(1);
    expect(mergeSettings({ visibleLines: 1, focusRow: 2 }).focusRow).toBe(1);
  });

  it('clamps every numeric setting to its documented limits', () => {
    const low = mergeSettings({
      fontSize: 1,
      lineHeight: 0.1,
      outlineStrength: -2,
      speedCpm: -50,
      width: 10,
      opacity: 0,
      currentOpacity: -1,
      nextOpacity: -1,
      upcomingOpacity: -1,
      pastOpacity: -1,
    });
    expect(low.fontSize).toBe(LIMITS.fontSize.min);
    expect(low.lineHeight).toBe(LIMITS.lineHeight.min);
    expect(low.outlineStrength).toBe(0);
    expect(low.speedCpm).toBe(0);
    expect(low.width).toBe(LIMITS.width.min);
    expect(low.opacity).toBe(LIMITS.opacity.min);
    expect(low.currentOpacity).toBe(0);
    expect(low.nextOpacity).toBe(0);
    expect(low.upcomingOpacity).toBe(0);
    expect(low.pastOpacity).toBe(0);

    const high = mergeSettings({
      fontSize: 999,
      lineHeight: 9,
      outlineStrength: 5,
      speedCpm: 9999,
      width: 99999,
      opacity: 2,
      currentOpacity: 3,
      nextOpacity: 3,
      upcomingOpacity: 3,
      pastOpacity: 3,
    });
    expect(high.fontSize).toBe(LIMITS.fontSize.max);
    expect(high.lineHeight).toBe(LIMITS.lineHeight.max);
    expect(high.outlineStrength).toBe(1);
    expect(high.speedCpm).toBe(LIMITS.speedCpm.max);
    expect(high.width).toBe(LIMITS.width.max);
    expect(high.opacity).toBe(1);
    expect(high.currentOpacity).toBe(1);
    expect(high.nextOpacity).toBe(1);
    expect(high.upcomingOpacity).toBe(1);
    expect(high.pastOpacity).toBe(1);
  });

  it('falls back to the base value for wrong types, NaN and Infinity', () => {
    const base = mergeSettings({ fontSize: 50, speedCpm: 180 });
    const result = mergeSettings(
      {
        fontSize: '80',
        speedCpm: Number.NaN,
        width: Number.POSITIVE_INFINITY,
        visibleLines: null,
        mirrorHorizontal: 'true',
        loop: 1,
        text: 42,
      },
      base,
    );
    expect(result.fontSize).toBe(50);
    expect(result.speedCpm).toBe(180);
    expect(result.width).toBe(base.width);
    expect(result.visibleLines).toBe(base.visibleLines);
    expect(result.mirrorHorizontal).toBe(base.mirrorHorizontal);
    expect(result.loop).toBe(base.loop);
    expect(result.text).toBe(base.text);
  });

  it('normalizes text line endings, strips NUL characters and caps length', () => {
    expect(normalizeText('a\r\nb\rc', 'x')).toBe('a\nb\nc');
    expect(normalizeText(`a${String.fromCharCode(0)}b`, 'x')).toBe('ab');
    expect(normalizeText(123, 'fallback')).toBe('fallback');
    const long = 'a'.repeat(LIMITS.textLength + 50);
    expect(normalizeText(long, 'x')).toHaveLength(LIMITS.textLength);
  });

  it('validates colours as #rrggbb and lowercases them', () => {
    expect(normalizeColor('#AABBCC', '#ffffff')).toBe('#aabbcc');
    expect(normalizeColor(' #123456 ', '#ffffff')).toBe('#123456');
    expect(normalizeColor('#fff', '#ffffff')).toBe('#ffffff');
    expect(normalizeColor('white', '#ffffff')).toBe('#ffffff');
    expect(normalizeColor(123, '#ffffff')).toBe('#ffffff');
    expect(mergeSettings({ textColor: 'red' }).textColor).toBe(DEFAULT_SETTINGS.textColor);
    expect(mergeSettings({ textColor: '#00FF88' }).textColor).toBe('#00ff88');
  });

  it('sanitizes font families and falls back when empty', () => {
    expect(normalizeFontFamily('  Inter,   sans-serif  ', 'x')).toBe('Inter, sans-serif');
    expect(normalizeFontFamily('Arial; } body{', 'x')).toBe('Arial body');
    expect(normalizeFontFamily('   ', 'fallback')).toBe('fallback');
    expect(normalizeFontFamily(null, 'fallback')).toBe('fallback');
    expect(normalizeFontFamily('x'.repeat(500), 'fallback')).toHaveLength(LIMITS.fontFamilyLength);
  });

  it('persists and validates the overlay position pair', () => {
    const defaults = parseSettings(undefined);
    expect(defaults.overlayX).toBeNull();
    expect(defaults.overlayY).toBeNull();

    const stored = parseSettings({ overlayX: 120.6, overlayY: -40.2 });
    expect(stored.overlayX).toBe(121);
    expect(stored.overlayY).toBe(-40);

    const preserved = mergeSettings({ text: 'keep me' }, stored);
    expect(preserved.overlayX).toBe(121);
    expect(preserved.overlayY).toBe(-40);

    const reset = mergeSettings({ overlayX: null, overlayY: null }, stored);
    expect(reset.overlayX).toBeNull();
    expect(reset.overlayY).toBeNull();

    const invalidTypes = mergeSettings({ overlayX: '10', overlayY: 20 }, stored);
    expect(invalidTypes.overlayX).toBe(121);
    expect(invalidTypes.overlayY).toBe(-40);

    const invalidPair = parseSettings({ overlayX: 10, overlayY: Number.NaN });
    expect(invalidPair.overlayX).toBeNull();
    expect(invalidPair.overlayY).toBeNull();

    const absurd = parseSettings({ overlayX: 999999, overlayY: 10 });
    expect(absurd.overlayX).toBeNull();
    expect(absurd.overlayY).toBeNull();
  });

  it('validates locale and theme enums', () => {
    expect(mergeSettings({ locale: 'zh', theme: 'dark' })).toMatchObject({ locale: 'zh', theme: 'dark' });
    expect(mergeSettings({ locale: 'fr', theme: 'neon' })).toMatchObject({
      locale: DEFAULT_SETTINGS.locale,
      theme: DEFAULT_SETTINGS.theme,
    });
    expect(mergeSettings({ locale: 'en', theme: 'light' }, mergeSettings({ locale: 'zh' }))).toMatchObject({
      locale: 'en',
      theme: 'light',
    });
  });

  it('falls back to default speedCpm when loading legacy speedLpm settings', () => {
    const loaded = parseSettings({ speedLpm: 120, text: 'legacy' });
    expect(loaded.speedCpm).toBe(DEFAULT_SETTINGS.speedCpm);
    expect(loaded.text).toBe('legacy');
  });

  it('validates scrollMode enum and defaults to scroll', () => {
    expect(DEFAULT_SETTINGS.scrollMode).toBe('scroll');
    expect(mergeSettings({ scrollMode: 'page' }).scrollMode).toBe('page');
    expect(mergeSettings({ scrollMode: 'invalid' }).scrollMode).toBe('scroll');
    expect(mergeSettings({ text: 'keep' }, mergeSettings({ scrollMode: 'page' })).scrollMode).toBe('page');
  });
});

describe('overlay geometry', () => {
  it('derives line height and overlay height from lines, font size and line-height multiplier', () => {
    expect(lineHeightPx({ fontSize: 44, lineHeight: 1.4 })).toBe(62);
    expect(lineHeightPx({ fontSize: 20, lineHeight: 1.5 })).toBe(30);
    expect(lineHeightPx({ fontSize: 1, lineHeight: 1 })).toBe(1);
    expect(
      overlayHeight({ visibleLines: 5, fontSize: 44, lineHeight: 1.4 }),
    ).toBe(5 * 62);
    expect(overlayHeight({ visibleLines: 1, fontSize: 12, lineHeight: 1 })).toBe(12);
    expect(overlayHeight({ visibleLines: 15, fontSize: 160, lineHeight: 2.5 })).toBe(15 * 400);
  });
});
