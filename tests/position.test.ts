import { describe, expect, it } from 'vitest';
import {
  clampOverlayPosition,
  defaultOverlayPosition,
  findDisplayForPosition,
  MAX_OVERLAY_COORD,
  parseOverlayPosition,
  resolveOverlayPosition,
  type DisplayGeometry,
  type Rect,
} from '../src/shared/position.js';

const primaryWorkArea: Rect = { x: 0, y: 0, width: 1920, height: 1040 };
const secondaryWorkArea: Rect = { x: 1920, y: 0, width: 1280, height: 984 };
const displays: DisplayGeometry[] = [
  { bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: primaryWorkArea },
  { bounds: { x: 1920, y: 0, width: 1280, height: 1024 }, workArea: secondaryWorkArea },
];
const size = { width: 860, height: 310 };

describe('parseOverlayPosition', () => {
  it('accepts a finite numeric pair and rounds to whole DIP pixels', () => {
    expect(parseOverlayPosition(120.4, 88.6)).toEqual({ x: 120, y: 89 });
    expect(parseOverlayPosition(0, 0)).toEqual({ x: 0, y: 0 });
    expect(parseOverlayPosition(-1920, -10)).toEqual({ x: -1920, y: -10 });
  });

  it('rejects missing, wrong-typed, non-finite and absurd coordinates', () => {
    expect(parseOverlayPosition(null, 10)).toBeNull();
    expect(parseOverlayPosition(10, null)).toBeNull();
    expect(parseOverlayPosition(undefined, 10)).toBeNull();
    expect(parseOverlayPosition('10', 20)).toBeNull();
    expect(parseOverlayPosition(Number.NaN, 20)).toBeNull();
    expect(parseOverlayPosition(10, Number.POSITIVE_INFINITY)).toBeNull();
    expect(parseOverlayPosition(MAX_OVERLAY_COORD + 1, 0)).toBeNull();
    expect(parseOverlayPosition(0, -MAX_OVERLAY_COORD - 1)).toBeNull();
  });
});

describe('overlay position geometry', () => {
  it('computes the default top-centre position inside a work area', () => {
    expect(defaultOverlayPosition(primaryWorkArea, size)).toEqual({ x: 530, y: 96 });
    const small: Rect = { x: 100, y: 50, width: 800, height: 200 };
    expect(defaultOverlayPosition(small, size)).toEqual({ x: 100 + (800 - 860 - 60) / 2 + 30, y: 50 + 24 });
    expect(defaultOverlayPosition({ x: 0, y: 0, width: 800, height: 200 }, size)).toEqual({ x: -30, y: 24 });
  });

  it('clamps a position so the window stays inside a work area', () => {
    expect(clampOverlayPosition({ x: -50, y: -20 }, size, primaryWorkArea)).toEqual({ x: 0, y: 0 });
    expect(clampOverlayPosition({ x: 5000, y: 5000 }, size, primaryWorkArea)).toEqual({ x: 1060, y: 730 });
    expect(clampOverlayPosition({ x: 2200, y: 200 }, size, secondaryWorkArea)).toEqual({ x: 2200, y: 200 });
    expect(clampOverlayPosition({ x: 2500, y: 200 }, size, secondaryWorkArea)).toEqual({ x: 2340, y: 200 });
    expect(clampOverlayPosition({ x: 1200, y: 200 }, size, secondaryWorkArea)).toEqual({ x: 1920, y: 200 });
  });

  it('handles a window larger than the work area without mirroring the coordinate', () => {
    const tiny: Rect = { x: 100, y: 100, width: 400, height: 200 };
    expect(clampOverlayPosition({ x: 0, y: 0 }, { width: 800, height: 400 }, tiny)).toEqual({
      x: 100,
      y: 100,
    });
  });

  it('finds the display containing a point, including negative coordinates', () => {
    expect(findDisplayForPosition({ x: 10, y: 10 }, displays)).toBe(displays[0]);
    expect(findDisplayForPosition({ x: 2500, y: 400 }, displays)).toBe(displays[1]);
    expect(findDisplayForPosition({ x: 5000, y: 400 }, displays)).toBeNull();
    expect(findDisplayForPosition({ x: -20, y: 10 }, displays)).toBeNull();
  });
});

describe('resolveOverlayPosition', () => {
  it('restores a persisted position on an existing display and clamps to its work area', () => {
    expect(resolveOverlayPosition({ x: 700, y: 200 }, size, displays, primaryWorkArea)).toEqual({
      x: 700,
      y: 200,
    });
    expect(resolveOverlayPosition({ x: 2600, y: 200 }, size, displays, primaryWorkArea)).toEqual({
      x: 2340,
      y: 200,
    });
    // Inside the display bounds but below the work area (e.g. behind a taskbar).
    expect(resolveOverlayPosition({ x: 2000, y: 1000 }, size, displays, primaryWorkArea)).toEqual({
      x: 2000,
      y: 674,
    });
  });

  it('falls back to the primary default when no stored position exists', () => {
    expect(resolveOverlayPosition(null, size, displays, primaryWorkArea)).toEqual({ x: 530, y: 96 });
  });

  it('falls back to the default when the stored screen no longer exists', () => {
    expect(resolveOverlayPosition({ x: 4200, y: 300 }, size, displays, primaryWorkArea)).toEqual({
      x: 530,
      y: 96,
    });
    expect(resolveOverlayPosition({ x: -800, y: 300 }, size, [], primaryWorkArea)).toEqual({
      x: 530,
      y: 96,
    });
  });
});
