import type { Settings } from './types.js';

export const SPEED_MIN_CPM = 0;
export const SPEED_MAX_CPM = 1000;
/** Amount added/removed by the speed-up / speed-down global shortcuts (chars/words per minute). */
export const SPEED_STEP_CPM = 20;

const CJK_CHAR_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;
const WORD_CHAR_RE = /[\p{L}\p{N}]/u;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Count readable units on a visual line: CJK characters count as 1 each and
 * contiguous Latin/alphanumeric words count as 1 each. Punctuation and
 * whitespace are ignored so short lines and long lines roll at a steady pace.
 */
export function countScrollUnits(line: string): number {
  if (typeof line !== 'string' || line.length === 0) return 0;
  let units = 0;
  let inWord = false;
  for (const ch of line) {
    if (CJK_CHAR_RE.test(ch)) {
      units += 1;
      inWord = false;
    } else if (WORD_CHAR_RE.test(ch)) {
      if (!inWord) {
        units += 1;
        inWord = true;
      }
    } else {
      inWord = false;
    }
  }
  return units;
}

/** Effective weight (>= 1) used when stepping across a line. */
function resolveLineWeight(weights: readonly number[] | undefined, lineIndex: number): number {
  if (!weights || lineIndex < 0 || lineIndex >= weights.length) return 1;
  const value = weights[lineIndex];
  return Number.isFinite(value) && value >= 1 ? value : 1;
}

/** Convert characters/words per minute to units per second. */
export function charsPerSecond(cpm: number): number {
  if (!Number.isFinite(cpm)) return 0;
  return clamp(cpm, SPEED_MIN_CPM, SPEED_MAX_CPM) / 60;
}

/** Adjust speed by a delta (used by global shortcuts), clamped to [0, 1000]. */
export function adjustSpeed(cpm: number, delta: number = SPEED_STEP_CPM): number {
  const base = Number.isFinite(cpm) ? cpm : 0;
  const step = Number.isFinite(delta) ? delta : 0;
  return clamp(base + step, SPEED_MIN_CPM, SPEED_MAX_CPM);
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
  /** Scroll speed in readable units (CJK chars / words) per minute. */
  speedCpm: number;
  /** Highest position for non-loop playback (totalLines - 1). */
  maxPosition: number;
  loop: boolean;
  /**
   * Cycle length used in loop mode. Defaults to maxPosition. The overlay uses
   * totalLines so the last line scrolls fully past the focus row before the
   * loop restarts.
   */
  loopLength?: number;
  /**
   * Per-visual-line unit counts (from `countScrollUnits`). Lines with zero or
   * missing weights use a minimum weight of 1 so empty lines glide smoothly.
   */
  lineWeights?: readonly number[];
}

export interface ScrollStepResult {
  position: number;
  /** True when non-loop playback has reached the end and should stop. */
  reachedEnd: boolean;
}

/**
 * Advance the continuous visual-line scroll position by a frame/time delta at
 * a constant reading rate (units per second). Budget is consumed line by line
 * so stepping across a boundary between a short line and a long line stays
 * exact and frame-rate independent.
 */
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
  let remaining = charsPerSecond(input.speedCpm) * delta;

  if (!input.loop && position >= maxPosition) {
    return { position: maxPosition, reachedEnd: true };
  }
  if (remaining <= 0) return { position, reachedEnd: false };

  if (input.loop) {
    let totalLoopWeight = 0;
    for (let i = 0; i < loopLength; i += 1) {
      totalLoopWeight += resolveLineWeight(input.lineWeights, i);
    }
    if (remaining >= totalLoopWeight) {
      remaining %= totalLoopWeight;
    }

    while (remaining > 0) {
      const rowIndex = Math.floor(position);
      const weight = resolveLineWeight(input.lineWeights, rowIndex);
      const rowEnd = rowIndex + 1;
      const unitsToRowEnd = (rowEnd - position) * weight;

      if (remaining >= unitsToRowEnd) {
        remaining -= unitsToRowEnd;
        position = rowEnd >= loopLength ? 0 : rowEnd;
      } else {
        position += remaining / weight;
        remaining = 0;
      }
    }
    return { position: position >= loopLength ? position % loopLength : position, reachedEnd: false };
  }

  while (remaining > 0) {
    const rowIndex = Math.floor(position);
    const weight = resolveLineWeight(input.lineWeights, rowIndex);
    const rowEnd = Math.min(maxPosition, rowIndex + 1);
    const unitsToRowEnd = (rowEnd - position) * weight;

    if (remaining >= unitsToRowEnd) {
      remaining -= unitsToRowEnd;
      position = rowEnd;
      if (position >= maxPosition) {
        return { position: maxPosition, reachedEnd: true };
      }
    } else {
      position += remaining / weight;
      remaining = 0;
    }
  }

  return { position, reachedEnd: false };
}

export interface PageStepInput {
  position: number;
  /** +1 for next page, -1 for previous page. */
  direction: 1 | -1;
  /** Lines per page (typically visibleLines, clamped >= 1). */
  pageSize: number;
  /** Highest non-loop position (totalLines - 1). */
  maxPosition: number;
  loop: boolean;
}

/**
 * Compute the target integer visual-line position for a page turn. Always
 * aligns cleanly to whole visual lines so partial lines never linger at the
 * edge after paging.
 */
export function stepPage(input: PageStepInput): number {
  const maxPosition = Math.max(0, Number.isFinite(input.maxPosition) ? input.maxPosition : 0);
  if (maxPosition <= 0) return 0;
  const step = Math.max(1, Math.floor(Number.isFinite(input.pageSize) ? input.pageSize : 1));
  const pos = clamp(Number.isFinite(input.position) ? input.position : 0, 0, maxPosition);
  const eps = 1e-9;

  if (input.direction > 0) {
    if (pos >= maxPosition - eps) return input.loop ? 0 : maxPosition;
    return Math.min(maxPosition, Math.floor(pos + eps) + step);
  }
  if (pos <= eps) return input.loop ? maxPosition : 0;
  return Math.max(0, Math.ceil(pos - eps) - step);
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

export type SpeedSettings = Pick<Settings, 'speedCpm'>;
