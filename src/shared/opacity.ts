import type { LayerOpacities } from './types.js';

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Opacity of a visual line given its signed distance from the focus row.
 *
 * `distance` is measured in visual lines: 0 means the line centre sits exactly
 * on the focus row, 1 means one full line below it, -1 means one full line
 * above it, and fractional values happen while scrolling continuously.
 *
 * Knots (linear interpolation between them):
 *   d <= -1 : pastOpacity
 *   d =  0  : currentOpacity
 *   d =  1  : nextOpacity
 *   d >= 2  : upcomingOpacity (optionally decaying linearly to 0 over
 *             `farDecayRows` rows when farDecayRows > 0)
 */
export function opacityAtDistance(distance: number, layers: LayerOpacities, farDecayRows = 0): number {
  const current = clamp01(layers.currentOpacity);
  const next = clamp01(layers.nextOpacity);
  const upcoming = clamp01(layers.upcomingOpacity);
  const past = clamp01(layers.pastOpacity);

  if (!Number.isFinite(distance)) return current;
  if (distance <= -1) return past;
  if (distance < 0) return lerp(past, current, distance + 1);
  if (distance < 1) return lerp(current, next, distance);
  if (distance < 2) return lerp(next, upcoming, distance - 1);
  if (farDecayRows > 0 && Number.isFinite(farDecayRows)) {
    return upcoming * clamp01(1 - (distance - 2) / farDecayRows);
  }
  return upcoming;
}

export interface LineOpacityInput {
  /**
   * Visual-line coordinate currently placed on the focus row. Line `i` is at
   * signed distance `i - position` from the focus row.
   */
  position: number;
  /** Number of visual lines in the document. */
  lineCount: number;
  layers: LayerOpacities;
  /** Optional gradual fade for lines two or more rows below the focus row. */
  farDecayRows?: number;
}

/** Compute the opacity for every visual line of the document. */
export function computeLineOpacities({
  position,
  lineCount,
  layers,
  farDecayRows = 0,
}: LineOpacityInput): number[] {
  const count = Math.max(0, Math.floor(lineCount));
  const result = new Array<number>(count);
  const base = Number.isFinite(position) ? position : 0;
  for (let i = 0; i < count; i += 1) {
    result[i] = opacityAtDistance(i - base, layers, farDecayRows);
  }
  return result;
}
