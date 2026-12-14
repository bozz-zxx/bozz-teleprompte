import { describe, expect, it } from 'vitest';
import {
  adjustSpeed,
  clampOverlayWidth,
  computeFocusRowIndex,
  computeMaxScroll,
  lineNumberFromPosition,
  linesPerSecond,
  progressFromPosition,
  SPEED_STEP_LPM,
  stepScroll,
} from '../src/shared/scroll.js';

describe('speed conversion', () => {
  it('converts lines per minute to lines per second', () => {
    expect(linesPerSecond(0)).toBe(0);
    expect(linesPerSecond(60)).toBe(1);
    expect(linesPerSecond(120)).toBe(2);
    expect(linesPerSecond(90)).toBe(1.5);
    expect(linesPerSecond(600)).toBe(10);
  });

  it('clamps speed to the supported 0-600 range', () => {
    expect(linesPerSecond(-30)).toBe(0);
    expect(linesPerSecond(900)).toBe(10);
    expect(linesPerSecond(Number.NaN)).toBe(0);
  });

  it('adjusts speed in fixed 10 lpm steps and clamps', () => {
    expect(SPEED_STEP_LPM).toBe(10);
    expect(adjustSpeed(120)).toBe(130);
    expect(adjustSpeed(120, -10)).toBe(110);
    expect(adjustSpeed(595, 10)).toBe(600);
    expect(adjustSpeed(5, -10)).toBe(0);
    expect(adjustSpeed(Number.NaN, 10)).toBe(10);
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
  it('advances smoothly by speed x delta time', () => {
    const first = stepScroll({
      position: 0,
      deltaSeconds: 0.5,
      speedLpm: 120,
      maxPosition: 4,
      loop: false,
    });
    expect(first.position).toBeCloseTo(1, 10);
    expect(first.reachedEnd).toBe(false);

    const halfFrame = stepScroll({
      position: 0,
      deltaSeconds: 1 / 60,
      speedLpm: 120,
      maxPosition: 4,
      loop: false,
    });
    expect(halfFrame.position).toBeCloseTo(2 / 60, 10);
  });

  it('accumulates fractional positions continuously over many frames', () => {
    let position = 0;
    const dt = 1 / 60;
    for (let i = 0; i < 300; i += 1) {
      position = stepScroll({
        position,
        deltaSeconds: dt,
        speedLpm: 90, // 1.5 lines/s => 5 seconds -> 7.5 lines, but capped at maxPosition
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
      speedLpm: 120,
      maxPosition: 4,
      loop: false,
    });
    expect(atEnd.position).toBe(4);
    expect(atEnd.reachedEnd).toBe(true);

    const alreadyAtEnd = stepScroll({
      position: 4,
      deltaSeconds: 0.5,
      speedLpm: 120,
      maxPosition: 4,
      loop: false,
    });
    expect(alreadyAtEnd.position).toBe(4);
    expect(alreadyAtEnd.reachedEnd).toBe(true);
  });

  it('wraps around when loop is enabled', () => {
    const nearingEnd = stepScroll({
      position: 4.75,
      deltaSeconds: 0.25,
      speedLpm: 120, // +0.5 -> 5.25 wraps to 0.25 with loopLength 5
      maxPosition: 4,
      loop: true,
      loopLength: 5,
    });
    expect(nearingEnd.position).toBeCloseTo(0.25, 10);
    expect(nearingEnd.reachedEnd).toBe(false);

    const staysInRange = stepScroll({
      position: 3.5,
      deltaSeconds: 0.25,
      speedLpm: 120,
      maxPosition: 4,
      loop: true,
      loopLength: 5,
    });
    expect(staysInRange.position).toBeCloseTo(4, 10);
    expect(staysInRange.reachedEnd).toBe(false);
  });

  it('does not move when speed is zero or delta is invalid', () => {
    expect(
      stepScroll({ position: 1.25, deltaSeconds: 1, speedLpm: 0, maxPosition: 4, loop: false }).position,
    ).toBe(1.25);
    expect(
      stepScroll({ position: 1.25, deltaSeconds: -1, speedLpm: 120, maxPosition: 4, loop: false }).position,
    ).toBe(1.25);
    expect(
      stepScroll({ position: 1.25, deltaSeconds: Number.NaN, speedLpm: 120, maxPosition: 4, loop: true, loopLength: 5 })
        .position,
    ).toBe(1.25);
  });

  it('clamps an out-of-range non-loop position and reports end for single-line documents', () => {
    const outOfRange = stepScroll({
      position: 12,
      deltaSeconds: 0.1,
      speedLpm: 120,
      maxPosition: 4,
      loop: false,
    });
    expect(outOfRange).toEqual({ position: 4, reachedEnd: true });

    const single = stepScroll({
      position: 0,
      deltaSeconds: 0.1,
      speedLpm: 120,
      maxPosition: 0,
      loop: false,
    });
    expect(single).toEqual({ position: 0, reachedEnd: true });
  });
});
