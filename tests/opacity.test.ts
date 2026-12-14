import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/shared/defaults.js';
import { computeLineOpacities, opacityAtDistance } from '../src/shared/opacity.js';
import type { LayerOpacities } from '../src/shared/types.js';

const layers: LayerOpacities = {
  currentOpacity: 1,
  nextOpacity: 0.5,
  upcomingOpacity: 0.25,
  pastOpacity: 0.2,
};

describe('opacityAtDistance', () => {
  it('hits every opacity tier exactly at integer distances', () => {
    expect(opacityAtDistance(0, layers)).toBe(1);
    expect(opacityAtDistance(1, layers)).toBe(0.5);
    expect(opacityAtDistance(2, layers)).toBe(0.25);
    expect(opacityAtDistance(5, layers)).toBe(0.25);
    expect(opacityAtDistance(-1, layers)).toBe(0.2);
    expect(opacityAtDistance(-4, layers)).toBe(0.2);
  });

  it('linearly interpolates between tiers at fractional distances', () => {
    // Between past (-1) and current (0).
    expect(opacityAtDistance(-0.5, layers)).toBeCloseTo(0.6, 10);
    // Between current (0) and next (1).
    expect(opacityAtDistance(0.5, layers)).toBeCloseTo(0.75, 10);
    expect(opacityAtDistance(0.25, layers)).toBeCloseTo(0.875, 10);
    // Between next (1) and upcoming (2).
    expect(opacityAtDistance(1.5, layers)).toBeCloseTo(0.375, 10);
    // Past upcoming: stays at upcoming without decay.
    expect(opacityAtDistance(2.5, layers)).toBeCloseTo(0.25, 10);
  });

  it('supports optional gradual decay beyond two rows', () => {
    expect(opacityAtDistance(2, layers, 2)).toBeCloseTo(0.25, 10);
    expect(opacityAtDistance(3, layers, 2)).toBeCloseTo(0.125, 10);
    expect(opacityAtDistance(4, layers, 2)).toBe(0);
    expect(opacityAtDistance(6, layers, 2)).toBe(0);
    expect(opacityAtDistance(2.5, layers, 2)).toBeCloseTo(0.1875, 10);
  });

  it('works with custom tiers', () => {
    const custom: LayerOpacities = {
      currentOpacity: 1,
      nextOpacity: 0.6,
      upcomingOpacity: 0.3,
      pastOpacity: 0.1,
    };
    expect(opacityAtDistance(0.5, custom)).toBeCloseTo(0.8, 10);
    expect(opacityAtDistance(1.5, custom)).toBeCloseTo(0.45, 10);
    expect(opacityAtDistance(-0.5, custom)).toBeCloseTo(0.55, 10);
  });

  it('clamps invalid layer values and handles non-finite distances', () => {
    const wild: LayerOpacities = {
      currentOpacity: 1.4,
      nextOpacity: -1,
      upcomingOpacity: 2,
      pastOpacity: Number.NaN,
    };
    expect(opacityAtDistance(0, wild)).toBe(1);
    expect(opacityAtDistance(1, wild)).toBe(0);
    expect(opacityAtDistance(2, wild)).toBe(1);
    expect(opacityAtDistance(-1, wild)).toBe(0);
    expect(opacityAtDistance(Number.NaN, layers)).toBe(1);
  });
});

describe('computeLineOpacities', () => {
  it('gives the default layered opacities at rest with line 0 on the focus row', () => {
    const result = computeLineOpacities({
      position: 0,
      lineCount: 5,
      layers: DEFAULT_SETTINGS,
    });
    expect(result).toEqual([1, 0.5, 0.25, 0.25, 0.25]);
  });

  it('shows past lines above the focus row when scrolled to line 2', () => {
    // Position 1 puts visual line 1 on the focus row:
    // line 0 is one row above (past), line 1 current, line 2 next 50%, line 3+ upcoming.
    const result = computeLineOpacities({
      position: 1,
      lineCount: 5,
      layers: DEFAULT_SETTINGS,
    });
    expect(result[0]).toBeCloseTo(0.2, 10);
    expect(result[1]).toBeCloseTo(1, 10);
    expect(result[2]).toBeCloseTo(0.5, 10);
    expect(result[3]).toBeCloseTo(0.25, 10);
    expect(result[4]).toBeCloseTo(0.25, 10);
  });

  it('interpolates smoothly between integer positions', () => {
    const result = computeLineOpacities({
      position: 0.5,
      lineCount: 4,
      layers: DEFAULT_SETTINGS,
    });
    // distances: -0.5, 0.5, 1.5, 2.5
    expect(result[0]).toBeCloseTo(0.6, 10);
    expect(result[1]).toBeCloseTo(0.75, 10);
    expect(result[2]).toBeCloseTo(0.375, 10);
    expect(result[3]).toBeCloseTo(0.25, 10);
  });

  it('matches opacityAtDistance for every line and handles empty documents', () => {
    const result = computeLineOpacities({
      position: 2.25,
      lineCount: 8,
      layers,
      farDecayRows: 3,
    });
    for (let i = 0; i < result.length; i += 1) {
      expect(result[i]).toBe(opacityAtDistance(i - 2.25, layers, 3));
    }
    expect(computeLineOpacities({ position: 0, lineCount: 0, layers })).toEqual([]);
    expect(computeLineOpacities({ position: Number.NaN, lineCount: 3, layers })).toEqual([1, 0.5, 0.25]);
  });
});
