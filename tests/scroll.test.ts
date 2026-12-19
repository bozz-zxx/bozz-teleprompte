import { describe, expect, it } from 'vitest';
import {
  adjustSpeed,
  charsPerSecond,
  clampOverlayWidth,
  computeFocusRowIndex,
  computeMaxScroll,
  countScrollUnits,
  lineNumberFromPosition,
  progressFromPosition,
  SPEED_MAX_CPM,
  SPEED_STEP_CPM,
  stepPage,
  stepScroll,
} from '../src/shared/scroll.js';

describe('countScrollUnits', () => {
  it('counts CJK characters individually and Latin/alphanumeric words as one unit', () => {
    expect(countScrollUnits('')).toBe(0);
    expect(countScrollUnits('   ...  ——  ')).toBe(0);
    expect(countScrollUnits('你好，世界！')).toBe(4);
    expect(countScrollUnits('Hello, world!')).toBe(2);
    expect(countScrollUnits('欢迎使用 Bozz Teleprompter。')).toBe(6);
    expect(countScrollUnits('2026年12月')).toBe(4);
    expect(countScrollUnits('hello你好world')).toBe(4);
    expect(countScrollUnits('こんにちは 세계')).toBe(7);
  });
});

describe('speed conversion', () => {
  it('converts units per minute to units per second', () => {
    expect(charsPerSecond(0)).toBe(0);
    expect(charsPerSecond(60)).toBe(1);
    expect(charsPerSecond(120)).toBe(2);
    expect(charsPerSecond(200)).toBeCloseTo(200 / 60, 10);
    expect(charsPerSecond(1000)).toBeCloseTo(1000 / 60, 10);
  });

  it('clamps speed to the supported 0-1000 range', () => {
    expect(charsPerSecond(-30)).toBe(0);
    expect(charsPerSecond(2000)).toBeCloseTo(SPEED_MAX_CPM / 60, 10);
    expect(charsPerSecond(Number.NaN)).toBe(0);
  });

  it('adjusts speed in fixed 20 cpm steps and clamps', () => {
    expect(SPEED_STEP_CPM).toBe(20);
    expect(adjustSpeed(200)).toBe(220);
    expect(adjustSpeed(200, -20)).toBe(180);
    expect(adjustSpeed(990, 20)).toBe(1000);
    expect(adjustSpeed(10, -20)).toBe(0);
    expect(adjustSpeed(Number.NaN, 20)).toBe(20);
  });
});

describe('scroll geometry', () => {
  it('computes max scroll so the last line can reach the focus row', () => {
    expect(computeMaxScroll(5)).toBe(4);
    expect(computeMaxScroll(1)).toBe(0);
    expect(computeMaxScroll(0)).toBe(0);
    expect(computeMaxScroll(-3)).toBe(0);
  });

  it('converts the 1-based focus row to a zero-based clamped row index', () => {
    expect(computeFocusRowIndex(2, 5)).toBe(1);
    expect(computeFocusRowIndex(1, 5)).toBe(0);
    expect(computeFocusRowIndex(5, 5)).toBe(4);
    expect(computeFocusRowIndex(9, 5)).toBe(4);
    expect(computeFocusRowIndex(0, 5)).toBe(0);
  });

  it('computes progress and line numbers', () => {
    expect(progressFromPosition(0, 4)).toBe(0);
    expect(progressFromPosition(2, 4)).toBe(0.5);
    expect(progressFromPosition(9, 4)).toBe(1);
    expect(progressFromPosition(0, 0)).toBe(0);
    expect(lineNumberFromPosition(0, 5)).toBe(1);
    expect(lineNumberFromPosition(3.2, 5)).toBe(4);
    expect(lineNumberFromPosition(4, 5)).toBe(5);
    expect(lineNumberFromPosition(99, 5)).toBe(5);
  });

  it('clamps overlay width to the allowed range', () => {
    expect(clampOverlayWidth(900)).toBe(900);
    expect(clampOverlayWidth(10)).toBe(200);
    expect(clampOverlayWidth(99999)).toBe(3840);
    expect(clampOverlayWidth(700, 640)).toBe(640);
  });
});

describe('stepScroll', () => {
  it('scrolls short lines faster than long lines at a constant reading rate', () => {
    // 120 units/min = 2 units/s. Line 0 has 2 units (1s), line 1 has 20 units (10s).
    const weights = [2, 20, 10];
    const shortLine = stepScroll({
      position: 0,
      deltaSeconds: 0.5,
      speedCpm: 120,
      maxPosition: 2,
      loop: false,
      lineWeights: weights,
    });
    expect(shortLine.position).toBeCloseTo(0.5, 10);
    expect(shortLine.reachedEnd).toBe(false);

    const longLine = stepScroll({
      position: 1,
      deltaSeconds: 0.5,
      speedCpm: 120,
      maxPosition: 2,
      loop: false,
      lineWeights: weights,
    });
    expect(longLine.position).toBeCloseTo(1.05, 10);
    expect(longLine.reachedEnd).toBe(false);
  });

  it('crosses line boundaries accurately and independently of frame rate', () => {
    // 240 units/min = 4 units/s.
    // Line 0: 2 units (0.5s), Line 1: 10 units (2.5s), Line 2: 4 units (1s).
    const weights = [2, 10, 4, 4];
    const singleStep = stepScroll({
      position: 0,
      deltaSeconds: 1.5, // 6 units: consumes line 0 (2) + 4/10 of line 1
      speedCpm: 240,
      maxPosition: 3,
      loop: false,
      lineWeights: weights,
    });
    expect(singleStep.position).toBeCloseTo(1.4, 10);

    let position = 0;
    const dt = 1 / 60;
    for (let i = 0; i < 90; i += 1) {
      position = stepScroll({
        position,
        deltaSeconds: dt,
        speedCpm: 240,
        maxPosition: 3,
        loop: false,
        lineWeights: weights,
      }).position;
    }
    expect(position).toBeCloseTo(singleStep.position, 6);
  });

  it('glides over empty lines using a minimum weight of 1', () => {
    const step = stepScroll({
      position: 0,
      deltaSeconds: 0.5, // at 120 units/min = 2 units/s -> 1 unit
      speedCpm: 120,
      maxPosition: 2,
      loop: false,
      lineWeights: [0, 10, 10],
    });
    expect(step.position).toBeCloseTo(1, 10);
    expect(step.reachedEnd).toBe(false);
  });

  it('falls back to weight 1 per line when lineWeights are omitted', () => {
    let position = 0;
    const dt = 1 / 60;
    for (let i = 0; i < 300; i += 1) {
      position = stepScroll({
        position,
        deltaSeconds: dt,
        speedCpm: 90, // 1.5 units/s => 5s -> 7.5 lines when each line has weight 1
        maxPosition: 100,
        loop: false,
      }).position;
    }
    expect(position).toBeCloseTo(7.5, 6);
  });

  it('stops at the end when loop is disabled', () => {
    const atEnd = stepScroll({
      position: 3.8,
      deltaSeconds: 0.5,
      speedCpm: 120,
      maxPosition: 4,
      loop: false,
      lineWeights: [4, 4, 4, 4, 4],
    });
    expect(atEnd.position).toBe(4);
    expect(atEnd.reachedEnd).toBe(true);

    const alreadyAtEnd = stepScroll({
      position: 4,
      deltaSeconds: 0.5,
      speedCpm: 120,
      maxPosition: 4,
      loop: false,
    });
    expect(alreadyAtEnd.position).toBe(4);
    expect(alreadyAtEnd.reachedEnd).toBe(true);
  });

  it('wraps around accurately across unequal lines when loop is enabled', () => {
    // 120 units/min = 2 units/s.
    // Loop weights: [10, 2] (total 12). From position 1.5 (1 unit left on line 1):
    // +1.5s = 3 units => 1 unit finishes line 1, wraps to 0, consumes 2/10 of line 0 -> 0.2
    const wrapped = stepScroll({
      position: 1.5,
      deltaSeconds: 1.5,
      speedCpm: 120,
      maxPosition: 1,
      loop: true,
      loopLength: 2,
      lineWeights: [10, 2],
    });
    expect(wrapped.position).toBeCloseTo(0.2, 10);
    expect(wrapped.reachedEnd).toBe(false);

    // Large delta wraps cleanly across multiple full cycles.
    const multiWrap = stepScroll({
      position: 0,
      deltaSeconds: 13, // 26 units = 2 * 12 + 2 -> 0.2
      speedCpm: 120,
      maxPosition: 1,
      loop: true,
      loopLength: 2,
      lineWeights: [10, 2],
    });
    expect(multiWrap.position).toBeCloseTo(0.2, 10);
    expect(multiWrap.reachedEnd).toBe(false);
  });

  it('does not move when speed is zero or delta is invalid', () => {
    expect(
      stepScroll({ position: 1.25, deltaSeconds: 1, speedCpm: 0, maxPosition: 4, loop: false }).position,
    ).toBe(1.25);
    expect(
      stepScroll({ position: 1.25, deltaSeconds: -1, speedCpm: 120, maxPosition: 4, loop: false }).position,
    ).toBe(1.25);
    expect(
      stepScroll({ position: 1.25, deltaSeconds: Number.NaN, speedCpm: 120, maxPosition: 4, loop: true, loopLength: 5 })
        .position,
    ).toBe(1.25);
  });

  it('clamps an out-of-range non-loop position and reports end for single-line documents', () => {
    const outOfRange = stepScroll({
      position: 12,
      deltaSeconds: 0.1,
      speedCpm: 120,
      maxPosition: 4,
      loop: false,
    });
    expect(outOfRange).toEqual({ position: 4, reachedEnd: true });

    const single = stepScroll({
      position: 0,
      deltaSeconds: 0.1,
      speedCpm: 120,
      maxPosition: 0,
      loop: false,
    });
    expect(single).toEqual({ position: 0, reachedEnd: true });
  });
});

describe('stepPage', () => {
  it('advances and rewinds by visible page size aligned to whole lines', () => {
    expect(stepPage({ position: 0, direction: 1, pageSize: 5, maxPosition: 12, loop: false })).toBe(5);
    expect(stepPage({ position: 5, direction: 1, pageSize: 5, maxPosition: 12, loop: false })).toBe(10);
    expect(stepPage({ position: 10, direction: 1, pageSize: 5, maxPosition: 12, loop: false })).toBe(12);
    expect(stepPage({ position: 12, direction: 1, pageSize: 5, maxPosition: 12, loop: false })).toBe(12);

    expect(stepPage({ position: 12, direction: -1, pageSize: 5, maxPosition: 12, loop: false })).toBe(7);
    expect(stepPage({ position: 7, direction: -1, pageSize: 5, maxPosition: 12, loop: false })).toBe(2);
    expect(stepPage({ position: 2, direction: -1, pageSize: 5, maxPosition: 12, loop: false })).toBe(0);
    expect(stepPage({ position: 0, direction: -1, pageSize: 5, maxPosition: 12, loop: false })).toBe(0);
  });

  it('snaps fractional scroll positions to whole visual lines when paging', () => {
    expect(stepPage({ position: 1.3, direction: 1, pageSize: 5, maxPosition: 12, loop: false })).toBe(6);
    expect(stepPage({ position: 6.7, direction: -1, pageSize: 5, maxPosition: 12, loop: false })).toBe(2);
  });

  it('wraps around at ends when loop is enabled and handles empty/single-line scripts', () => {
    expect(stepPage({ position: 8, direction: 1, pageSize: 5, maxPosition: 8, loop: true })).toBe(0);
    expect(stepPage({ position: 0, direction: -1, pageSize: 5, maxPosition: 8, loop: true })).toBe(8);
    expect(stepPage({ position: 0, direction: 1, pageSize: 5, maxPosition: 0, loop: true })).toBe(0);
    expect(stepPage({ position: 0, direction: -1, pageSize: 5, maxPosition: 0, loop: false })).toBe(0);
  });
});
