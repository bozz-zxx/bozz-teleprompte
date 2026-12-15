export interface Point {
  x: number;
  y: number;
}

export interface Size {
  width: number;
  height: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DisplayGeometry {
  bounds: Rect;
  workArea: Rect;
}

/** Reject absurd coordinates so corrupt persisted values cannot place windows off-Earth. */
export const MAX_OVERLAY_COORD = 100_000;

/** Validate a persisted overlay position pair. Both values must be finite numbers. */
export function parseOverlayPosition(x: unknown, y: unknown): Point | null {
  if (typeof x !== 'number' || typeof y !== 'number') return null;
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (Math.abs(x) > MAX_OVERLAY_COORD || Math.abs(y) > MAX_OVERLAY_COORD) return null;
  return { x: Math.round(x), y: Math.round(y) };
}

/** Default overlay position: horizontally centred near the top of a work area. */
export function defaultOverlayPosition(workArea: Rect, size: Size): Point {
  const x = Math.round(workArea.x + (workArea.width - size.width) / 2);
  const y = Math.round(workArea.y + Math.min(96, Math.max(24, workArea.height * 0.1)));
  return { x, y };
}

/** Clamp a position so the whole overlay stays inside the given work area. */
export function clampOverlayPosition(position: Point, size: Size, workArea: Rect): Point {
  const maxX = workArea.x + Math.max(0, workArea.width - size.width);
  const maxY = workArea.y + Math.max(0, workArea.height - size.height);
  const x = Math.min(Math.max(position.x, workArea.x), maxX);
  const y = Math.min(Math.max(position.y, workArea.y), maxY);
  return { x: Math.round(x), y: Math.round(y) };
}

/** Find the display whose bounds contain a point (used to validate a restored position). */
export function findDisplayForPosition(position: Point, displays: readonly DisplayGeometry[]): DisplayGeometry | null {
  for (const display of displays) {
    const { bounds } = display;
    if (
      position.x >= bounds.x &&
      position.x <= bounds.x + bounds.width &&
      position.y >= bounds.y &&
      position.y <= bounds.y + bounds.height
    ) {
      return display;
    }
  }
  return null;
}

/**
 * Resolve the startup position: use the persisted position when it still lies on
 * an existing display (clamped into that display's work area), otherwise fall
 * back to the default top-centre position of the primary work area.
 */
export function resolveOverlayPosition(
  stored: Point | null,
  size: Size,
  displays: readonly DisplayGeometry[],
  primaryWorkArea: Rect,
): Point {
  if (stored) {
    const display = findDisplayForPosition(stored, displays);
    if (display) return clampOverlayPosition(stored, size, display.workArea);
  }
  return defaultOverlayPosition(primaryWorkArea, size);
}
