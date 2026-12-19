import { opacityAtDistance } from '../../shared/opacity.js';
import {
  computeFocusRowIndex,
  computeMaxScroll,
  countScrollUnits,
  lineNumberFromPosition,
  progressFromPosition,
  stepPage,
  stepScroll,
} from '../../shared/scroll.js';
import { lineHeightPx } from '../../shared/settings.js';
import type { AppState, OverlayStatus, PlaybackCommand, Settings } from '../../shared/types.js';
import { wrapText } from '../../shared/wrap.js';

const HORIZONTAL_PADDING = 24;
const MAX_FRAME_DELTA_SECONDS = 0.1;
const STATUS_INTERVAL_MS = 80;
const PAGE_ANIM_DURATION_MS = 180;

const api = window.teleprompter;
const viewport = document.getElementById('text-viewport') as HTMLDivElement;
const linesLayer = document.getElementById('lines-layer') as HTMLDivElement;
const resizeHandle = document.getElementById('resize-handle') as HTMLDivElement;
const dragLayer = document.getElementById('drag-layer') as HTMLDivElement;
const grip = document.getElementById('grip') as HTMLDivElement;

let settings: Settings | null = null;
let locked = true;

let gripRect = { left: 0, top: 0, right: 56, bottom: 24 };
let gripVisible = false;
let overlayInteractive = false;

/** Visual-line coordinate currently placed on the focus row (overlay owns this while running). */
let position = 0;
let isPlaying = false;
let totalLines = 0;
let maxScroll = 0;
let focusRowIndex = 1;
let lineHeightValue = 62;

let visualLines: string[] = [];
let visualLineWeights: number[] = [];
let lineElements: HTMLDivElement[] = [];

let wrappedText = '';
let wrappedWidth = -1;
let wrappedFontKey = '';

let needsRedraw = true;
let lastFrameTime: number | null = null;
let lastStatusAt = 0;
let measureCtx: CanvasRenderingContext2D | null = null;
let pageAnim: { startPos: number; targetPos: number; startTime: number } | null = null;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function refreshGripRect(): void {
  const rect = grip.getBoundingClientRect();
  if (rect.width > 0 && rect.height > 0) {
    gripRect = { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
  }
}

function applyLockClass(): void {
  document.body.classList.toggle('unlocked', !locked);
  document.body.classList.toggle('locked', locked);
  if (locked) refreshGripRect();
}

function isPointInGrip(x: number, y: number): boolean {
  return x >= gripRect.left && x <= gripRect.right && y >= gripRect.top && y <= gripRect.bottom;
}

function isPointNearGrip(x: number, y: number): boolean {
  return (
    x >= gripRect.left &&
    x <= gripRect.right + 40 &&
    y >= gripRect.top &&
    y <= gripRect.bottom + 16
  );
}

function setGripVisible(visible: boolean): void {
  if (gripVisible === visible) return;
  gripVisible = visible;
  document.body.classList.toggle('grip-hover', visible);
}

function setOverlayInteractive(next: boolean): void {
  if (overlayInteractive === next) return;
  overlayInteractive = next;
  void api.setOverlayInteractive(next).catch((error) => {
    console.error('[overlay] setOverlayInteractive failed:', error);
  });
}

function resetGripInteraction(): void {
  setGripVisible(false);
  document.body.classList.remove('grip-hover', 'grip-dragging');
  setOverlayInteractive(false);
}

function buildTextShadow(strengthRaw: number): string {
  const s = clamp(Number.isFinite(strengthRaw) ? strengthRaw : 0, 0, 1);
  if (s <= 0.001) return 'none';
  const d = 0.6 + s * 2.4;
  const soft = 2 + s * 8;
  const diagonal = d * 0.7;
  const offsets: Array<[number, number]> = [
    [-d, 0],
    [d, 0],
    [0, -d],
    [0, d],
    [-diagonal, -diagonal],
    [diagonal, -diagonal],
    [-diagonal, diagonal],
    [diagonal, diagonal],
  ];
  const shadows = offsets.map(([x, y]) => `${x.toFixed(2)}px ${y.toFixed(2)}px 0 rgba(0, 0, 0, 0.85)`);
  shadows.push(`0 0 ${soft.toFixed(2)}px rgba(0, 0, 0, ${(0.55 * s).toFixed(2)})`);
  shadows.push(`0 ${(1 + s * 2).toFixed(2)}px ${(2 + s * 4).toFixed(2)}px rgba(0, 0, 0, ${(0.45 * s).toFixed(2)})`);
  return shadows.join(', ');
}

function getMeasureContext(): CanvasRenderingContext2D | null {
  if (measureCtx) return measureCtx;
  const canvas = document.createElement('canvas');
  measureCtx = canvas.getContext('2d');
  return measureCtx;
}

function applyStyles(): void {
  if (!settings) return;
  viewport.style.opacity = String(settings.opacity);
  viewport.classList.toggle('mirrored', settings.mirrorHorizontal);
  viewport.style.fontFamily = settings.fontFamily;
  viewport.style.fontWeight = '500';
  viewport.style.fontSize = `${settings.fontSize}px`;
  viewport.style.color = settings.textColor;
  viewport.style.textShadow = buildTextShadow(settings.outlineStrength);
  const strength = clamp(settings.outlineStrength, 0, 1);
  viewport.style.setProperty(
    '-webkit-text-stroke',
    strength > 0.001 ? `${(strength * 1.1).toFixed(2)}px rgba(0, 0, 0, ${(0.5 * strength).toFixed(2)})` : '0',
  );
  viewport.style.setProperty('paint-order', 'stroke fill');
}

function rebuildDom(): void {
  linesLayer.replaceChildren();
  const fragment = document.createDocumentFragment();
  lineElements = visualLines.map((text, index) => {
    const div = document.createElement('div');
    div.className = 'line';
    div.textContent = text;
    div.style.top = `${index * lineHeightValue}px`;
    div.style.height = `${lineHeightValue}px`;
    div.style.lineHeight = `${lineHeightValue}px`;
    div.style.opacity = '0';
    fragment.appendChild(div);
    return div;
  });
  linesLayer.appendChild(fragment);
}

function rebuildLines(): void {
  if (!settings) return;
  lineHeightValue = lineHeightPx(settings);
  focusRowIndex = computeFocusRowIndex(settings.focusRow, settings.visibleLines);

  const availableWidth = Math.max(1, window.innerWidth - HORIZONTAL_PADDING * 2);
  const fontKey = `${settings.fontSize}|${settings.fontFamily}`;
  if (settings.text !== wrappedText || availableWidth !== wrappedWidth || fontKey !== wrappedFontKey) {
    const ctx = getMeasureContext();
    if (ctx) ctx.font = `500 ${settings.fontSize}px ${settings.fontFamily}`;
    const measure = (text: string): number => {
      if (ctx) return ctx.measureText(text).width;
      return Array.from(text).length * settings!.fontSize * 0.6;
    };
    visualLines = wrapText(settings.text, availableWidth, measure);
    visualLineWeights = visualLines.map(countScrollUnits);
    wrappedText = settings.text;
    wrappedWidth = availableWidth;
    wrappedFontKey = fontKey;
  }

  totalLines = visualLines.length;
  maxScroll = computeMaxScroll(totalLines);
  const loopLength = Math.max(1, totalLines);
  if (settings.loop) {
    if (position >= loopLength) {
      position %= loopLength;
      pageAnim = null;
    }
  } else if (position > maxScroll) {
    position = maxScroll;
    pageAnim = null;
  }

  applyStyles();
  rebuildDom();
  needsRedraw = true;
  // Draw synchronously so freshly rebuilt lines (opacity 0) never show as a blank frame.
  draw();
}

function draw(): void {
  if (!settings) return;
  const offsetPx = (focusRowIndex - position) * lineHeightValue;
  linesLayer.style.transform = `translate3d(0, ${offsetPx.toFixed(3)}px, 0)`;

  const visibleLines = Math.max(0, Math.floor(settings.visibleLines));
  const start = Math.max(0, Math.floor(position - focusRowIndex) - 2);
  const end = Math.min(lineElements.length - 1, Math.ceil(position + visibleLines - focusRowIndex) + 2);
  for (let i = start; i <= end; i += 1) {
    const opacity = opacityAtDistance(i - position, settings);
    lineElements[i].style.opacity = String(Math.round(opacity * 10000) / 10000);
  }
}

function computeStatus(): OverlayStatus {
  return {
    position,
    totalLines,
    maxScroll,
    isPlaying,
    progress: progressFromPosition(position, maxScroll),
    lineNumber: lineNumberFromPosition(position, totalLines),
  };
}

function sendStatus(force = false): void {
  const now = performance.now();
  if (!force && now - lastStatusAt < STATUS_INTERVAL_MS) return;
  lastStatusAt = now;
  api.reportOverlayStatus(computeStatus());
}

function play(): void {
  if (!settings || settings.scrollMode === 'page' || isPlaying) return;
  pageAnim = null;
  if (!settings.loop && maxScroll > 0 && position >= maxScroll) position = 0;
  if (!settings.loop && maxScroll === 0) position = 0;
  isPlaying = true;
  lastFrameTime = null;
  needsRedraw = true;
  sendStatus(true);
}

function pause(): void {
  if (!isPlaying) return;
  isPlaying = false;
  lastFrameTime = null;
  needsRedraw = true;
  sendStatus(true);
}

function turnPage(direction: 1 | -1): void {
  if (!settings) return;
  isPlaying = false;
  lastFrameTime = null;
  const basePos = pageAnim ? pageAnim.targetPos : position;
  const targetPos = stepPage({
    position: basePos,
    direction,
    pageSize: settings.visibleLines,
    maxPosition: maxScroll,
    loop: settings.loop,
  });
  if (Math.abs(targetPos - position) < 1e-6) {
    pageAnim = null;
    position = targetPos;
    needsRedraw = true;
    sendStatus(true);
    return;
  }
  pageAnim = { startPos: position, targetPos, startTime: performance.now() };
  needsRedraw = true;
  sendStatus(true);
}

function handleCommand(command: PlaybackCommand): void {
  if (!settings) return;
  switch (command.type) {
    case 'play':
      play();
      break;
    case 'pause':
      pause();
      break;
    case 'toggle':
      if (settings.scrollMode === 'page') return;
      if (isPlaying) pause();
      else play();
      break;
    case 'reset':
      pageAnim = null;
      position = 0;
      isPlaying = false;
      lastFrameTime = null;
      needsRedraw = true;
      sendStatus(true);
      break;
    case 'nextPage':
      turnPage(1);
      break;
    case 'prevPage':
      turnPage(-1);
      break;
    case 'seek': {
      pageAnim = null;
      const target = Number.isFinite(command.position) ? command.position : 0;
      position = clamp(target, 0, maxScroll);
      lastFrameTime = null;
      needsRedraw = true;
      sendStatus(true);
      break;
    }
    default:
      break;
  }
}

function frame(now: number): void {
  requestAnimationFrame(frame);
  if (!settings) return;

  if (pageAnim) {
    const elapsed = Math.max(0, now - pageAnim.startTime);
    const t = Math.min(1, elapsed / PAGE_ANIM_DURATION_MS);
    const eased = 1 - Math.pow(1 - t, 3);
    position = pageAnim.startPos + (pageAnim.targetPos - pageAnim.startPos) * eased;
    needsRedraw = true;
    if (t >= 1) {
      position = pageAnim.targetPos;
      pageAnim = null;
      sendStatus(true);
    } else {
      sendStatus(false);
    }
  } else if (isPlaying) {
    const previous = lastFrameTime ?? now;
    lastFrameTime = now;
    let dt = (now - previous) / 1000;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    if (dt > MAX_FRAME_DELTA_SECONDS) dt = MAX_FRAME_DELTA_SECONDS;
    if (dt > 0) {
      const step = stepScroll({
        position,
        deltaSeconds: dt,
        speedCpm: settings.speedCpm,
        maxPosition: maxScroll,
        loop: settings.loop,
        loopLength: Math.max(1, totalLines),
        lineWeights: visualLineWeights,
      });
      position = step.position;
      needsRedraw = true;
      if (step.reachedEnd) {
        isPlaying = false;
        lastFrameTime = null;
        sendStatus(true);
      }
    }
  } else {
    lastFrameTime = null;
  }

  if (needsRedraw) {
    needsRedraw = false;
    draw();
  }
  if (isPlaying) sendStatus(false);
}

// ---------------------------------------------------------------------------
// Resize by dragging the right edge (only while unlocked)
// ---------------------------------------------------------------------------

let dragging = false;
let dragStartScreenX = 0;
let dragStartWidth = 860;
let pendingWidth: number | null = null;
let widthRaf = 0;

function pushWidth(rawWidth: number): void {
  const width = clamp(Math.round(rawWidth), 200, 3840);
  void api.setOverlayWidth(width);
}

function flushPendingWidth(): void {
  if (widthRaf) {
    cancelAnimationFrame(widthRaf);
    widthRaf = 0;
  }
  if (pendingWidth !== null) {
    const width = pendingWidth;
    pendingWidth = null;
    pushWidth(width);
  }
}

resizeHandle.addEventListener('pointerdown', (event) => {
  if (locked) return;
  event.preventDefault();
  dragging = true;
  dragStartScreenX = event.screenX;
  dragStartWidth = window.innerWidth;
  try {
    resizeHandle.setPointerCapture(event.pointerId);
  } catch {
    // ignore capture failures
  }
});

resizeHandle.addEventListener('pointermove', (event) => {
  if (!dragging) return;
  pendingWidth = dragStartWidth + (event.screenX - dragStartScreenX);
  if (!widthRaf) {
    widthRaf = requestAnimationFrame(() => {
      widthRaf = 0;
      if (pendingWidth !== null) {
        const width = pendingWidth;
        pendingWidth = null;
        pushWidth(width);
      }
    });
  }
});

function endDrag(event: PointerEvent): void {
  if (!dragging) return;
  dragging = false;
  pendingWidth = dragStartWidth + (event.screenX - dragStartScreenX);
  flushPendingWidth();
  try {
    resizeHandle.releasePointerCapture(event.pointerId);
  } catch {
    // ignore
  }
}

resizeHandle.addEventListener('pointerup', endDrag);
resizeHandle.addEventListener('pointercancel', (event) => {
  dragging = false;
  pendingWidth = null;
  flushPendingWidth();
  try {
    resizeHandle.releasePointerCapture(event.pointerId);
  } catch {
    // ignore
  }
});

// ---------------------------------------------------------------------------
// Move: unlocked = drag anywhere; locked = drag only via the top-left grip
// ---------------------------------------------------------------------------

let moving = false;
let moveSource: 'drag-layer' | 'grip' | null = null;
let moveTarget: HTMLElement | null = null;
let moveStartScreenX = 0;
let moveStartScreenY = 0;
let moveStartWindowX = 0;
let moveStartWindowY = 0;
let pendingMove: { x: number; y: number } | null = null;
let lastMoveTarget: { x: number; y: number } | null = null;
let moveRaf = 0;

function flushPendingMove(): void {
  if (moveRaf) {
    cancelAnimationFrame(moveRaf);
    moveRaf = 0;
  }
  if (pendingMove !== null) {
    const target = pendingMove;
    pendingMove = null;
    lastMoveTarget = target;
    void api.moveOverlay(target.x, target.y).catch((error) => {
      console.error('[overlay] moveOverlay failed:', error);
    });
  }
}

function beginMove(event: PointerEvent, target: HTMLElement, source: 'drag-layer' | 'grip'): void {
  if (moving) return;
  moving = true;
  moveSource = source;
  moveTarget = target;
  moveStartScreenX = event.screenX;
  moveStartScreenY = event.screenY;
  moveStartWindowX = window.screenX;
  moveStartWindowY = window.screenY;
  lastMoveTarget = null;
  document.body.classList.add('dragging');
  if (source === 'grip') document.body.classList.add('grip-dragging');
  try {
    target.setPointerCapture(event.pointerId);
  } catch {
    // ignore capture failures
  }
}

function handleMovePointerMove(event: PointerEvent): void {
  if (!moving) return;
  pendingMove = {
    x: moveStartWindowX + (event.screenX - moveStartScreenX),
    y: moveStartWindowY + (event.screenY - moveStartScreenY),
  };
  if (!moveRaf) {
    moveRaf = requestAnimationFrame(() => {
      moveRaf = 0;
      flushPendingMove();
    });
  }
}

function endMove(event: PointerEvent, canceled: boolean): void {
  if (!moving) return;
  const source = moveSource;
  const target = moveTarget;
  moving = false;
  moveSource = null;
  moveTarget = null;
  document.body.classList.remove('dragging');
  if (source === 'grip') document.body.classList.remove('grip-dragging');

  if (canceled) {
    pendingMove = null;
  } else {
    pendingMove = {
      x: moveStartWindowX + (event.screenX - moveStartScreenX),
      y: moveStartWindowY + (event.screenY - moveStartScreenY),
    };
  }
  flushPendingMove();

  if (lastMoveTarget) {
    const committed = lastMoveTarget;
    void api.commitOverlayPosition(committed.x, committed.y).catch((error) => {
      console.error('[overlay] commitOverlayPosition failed:', error);
    });
  }

  if (target) {
    try {
      target.releasePointerCapture(event.pointerId);
    } catch {
      // ignore
    }
  }

  if (locked && source === 'grip') {
    const inside = !canceled && isPointInGrip(event.clientX, event.clientY);
    setGripVisible(inside);
    setOverlayInteractive(inside);
  }
}

dragLayer.addEventListener('pointerdown', (event) => {
  if (locked || event.button !== 0) return;
  event.preventDefault();
  beginMove(event, dragLayer, 'drag-layer');
});

grip.addEventListener('pointerdown', (event) => {
  if (!locked || event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  setGripVisible(true);
  beginMove(event, grip, 'grip');
});

for (const target of [dragLayer, grip]) {
  target.addEventListener('pointermove', handleMovePointerMove);
  target.addEventListener('pointerup', (event) => endMove(event, false));
  target.addEventListener('pointercancel', (event) => endMove(event, true));
}

// While locked the whole window is click-through (with forward: true), so only
// forwarded mousemove events arrive here. Entering the grip rectangle asks the
// main process to stop ignoring mouse events; leaving it restores click-through.
window.addEventListener('mousemove', (event) => {
  if (!locked) return;
  const x = event.clientX;
  const y = event.clientY;
  if (moving && moveSource === 'grip') {
    setGripVisible(true);
    return;
  }
  const inside = isPointInGrip(x, y);
  setGripVisible(isPointNearGrip(x, y));
  setOverlayInteractive(inside);
});

function handlePointerLeaveWindow(): void {
  if (!locked) return;
  if (moving && moveSource === 'grip') return;
  setGripVisible(false);
  setOverlayInteractive(false);
}

window.addEventListener('mouseleave', handlePointerLeaveWindow);
document.documentElement.addEventListener('mouseleave', handlePointerLeaveWindow);
window.addEventListener('mouseout', (event) => {
  if (!event.relatedTarget) handlePointerLeaveWindow();
});

// ---------------------------------------------------------------------------
// Resize / settings / state wiring
// ---------------------------------------------------------------------------

let resizeRaf = 0;
window.addEventListener('resize', () => {
  if (resizeRaf) return;
  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = 0;
    refreshGripRect();
    if (!settings) return;
    rebuildLines();
    sendStatus(true);
  });
});

window.addEventListener('contextmenu', (event) => event.preventDefault());

api.onSettings((next) => {
  settings = next;
  if (settings.scrollMode === 'page' && isPlaying) {
    isPlaying = false;
    lastFrameTime = null;
  }
  rebuildLines();
  sendStatus(true);
});

api.onState((state: AppState) => {
  if (state.locked === locked) return;
  locked = state.locked;
  if (locked) {
    dragging = false;
    pendingWidth = null;
  }
  moving = false;
  moveSource = null;
  moveTarget = null;
  pendingMove = null;
  document.body.classList.remove('dragging');
  resetGripInteraction();
  applyLockClass();
});

api.onCommand((command) => handleCommand(command));

async function init(): Promise<void> {
  try {
    const [initialSettings, initialState] = await Promise.all([api.getSettings(), api.getState()]);
    settings = initialSettings;
    locked = initialState.locked;
    applyLockClass();
    refreshGripRect();
    rebuildLines();
    draw();
    sendStatus(true);
    requestAnimationFrame(frame);
  } catch (error) {
    console.error('[overlay] failed to initialise:', error);
  }
}

void init();
