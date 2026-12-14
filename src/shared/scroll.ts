import type { Settings } from './types.js';

export const SPEED_MIN_LPM = 0;
export const SPEED_MAX_LPM = 600;
/** Amount added/removed by the speed-up / speed-down global shortcuts. */
export const SPEED_STEP_LPM = 10;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Convert lines per minute to lines per second. */
export function linesPerSecond(lpm: number): number {
  if (!Number.isFinite(lpm)) return 0;
  return clamp(lpm, SPEED_MIN_LPM, SPEED_MAX_LPM) / 60;
}

/** Adjust speed by a delta (used by global shortcuts), clamped to [0, 600]. */
export function adjustSpeed(lpm: number, delta: number = SPEED_STEP_LPM): number {
  const base = Number.isFinite(lpm) ? lpm : 0;
  const step = Number.isFinite(delta) ? delta : 0;
  return clamp(base + step, SPEED_MIN_LPM, SPEED_MAX_LPM);
}

/**
 * Highest scroll position for non-loop playback: the last visual line has to
 * reach the focus row, so the position runs from 0 to totalLines - 1.
 */
export function computeMaxScroll(totalLines: number): number {
  const lines = Number.isFinite(totalLines) ? Math.floor(totalLines) : 0;
  return Math.max(0, lines - 1);
}

/** 1-based focusRow -> zero-based row index, clamped to the visible area. */
export function computeFocusRowIndex(focusRow: number, visibleLines: number): number {
  const lines = Math.max(1, Math.floor(Number.isFinite(visibleLines) ? visibleLines : 1));
  const row = Math.max(1, Math.floor(Number.isFinite(focusRow) ? focusRow : 1));
  return Math.min(row, lines) - 1;
}

export interface ScrollStepInput {
  position: number;
  deltaSeconds: number;
  speedLpm: number;
  /** Highest position for non-loop playback (totalLines - 1). */
  maxPosition: number;
  loop: boolean;
  /**
   * Cycle length used in loop mode. Defaults to maxPosition. The overlay uses
   * totalLines so the last line scrolls fully past the focus row before the
   * loop restarts.
   */
  loopLength?: number;
}

export interface ScrollStepResult {
  position: number;
  /** True when non-loop playback has reached the end and should stop. */
  reachedEnd: boolean;
}

/** Advance the continuous scroll position by a frame/time delta. */
export function stepScroll(input: ScrollStepInput): ScrollStepResult {
  const maxPosition = Math.max(0, Number.isFinite(input.maxPosition) ? input.maxPosition : 0);
  const loopLength = Math.max(1, Math.floor(input.loopLength ?? Math.max(1, maxPosition)));
  let position = Number.isFinite(input.position) ? Math.max(0, input.position) : 0;

  if (input.loop) {
    if (position >= loopLength) position %= loopLength;
  } else if (position > maxPosition) {
    position = maxPosition;
  }

  const delta = Number.isFinite(input.deltaSeconds) && input.deltaSeconds > 0 ? input.deltaSeconds : 0;
  const advance = linesPerSecond(input.speedLpm) * delta;

  if (input.loop) {
    if (advance <= 0) return { position, reachedEnd: false };
    const next = position + advance;
    return { position: next >= loopLength ? next % loopLength : next, reachedEnd: false };
  }

  if (!input.loop && position >= maxPosition) {
    return { position: maxPosition, reachedEnd: true };
  }
  if (advance <= 0) return { position, reachedEnd: false };

  const next = position + advance;
  if (next >= maxPosition) {
    return { position: maxPosition, reachedEnd: true };
  }
  return { position: next, reachedEnd: false };
}

/** Progress ratio in [0, 1] for the control window progress bar. */
export function progressFromPosition(position: number, maxScroll: number): number {
  if (!Number.isFinite(position) || !Number.isFinite(maxScroll) || maxScroll <= 0) return 0;
  return clamp(position / maxScroll, 0, 1);
}

/** 1-based visual line number nearest to (or just before) the focus row. */
export function lineNumberFromPosition(position: number, totalLines: number): number {
  const total = Math.max(1, Math.floor(Number.isFinite(totalLines) ? totalLines : 1));
  const pos = Number.isFinite(position) ? Math.max(0, position) : 0;
  return clamp(Math.floor(pos) + 1, 1, total);
}

/** Convenience helper for the drag-resize overlay IPC handler. */
export function clampOverlayWidth(width: number, maxWidth: number = 3840): number {
  const max = Math.max(200, Math.floor(maxWidth));
  return clamp(Math.round(Number.isFinite(width) ? width : 860), 200, max);
}

export type SpeedSettings = Pick<Settings, 'speedLpm'>;
