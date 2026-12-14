import { opacityAtDistance } from '../../shared/opacity.js';
import {
  computeFocusRowIndex,
  computeMaxScroll,
  lineNumberFromPosition,
  progressFromPosition,
  stepScroll,
} from '../../shared/scroll.js';
import { lineHeightPx } from '../../shared/settings.js';
import type { AppState, OverlayStatus, PlaybackCommand, Settings } from '../../shared/types.js';
import { wrapText } from '../../shared/wrap.js';

const HORIZONTAL_PADDING = 24;
const MAX_FRAME_DELTA_SECONDS = 0.1;
const STATUS_INTERVAL_MS = 80;

const api = window.teleprompter;
const viewport = document.getElementById('text-viewport') as HTMLDivElement;
const linesLayer = document.getElementById('lines-layer') as HTMLDivElement;
const resizeHandle = document.getElementById('resize-handle') as HTMLDivElement;
const dragLayer = document.getElementById('drag-layer') as HTMLDivElement;

let settings: Settings | null = null;
let locked = true;

/** Visual-line coordinate currently placed on the focus row (overlay owns this while running). */
let position = 0;
let isPlaying = false;
let totalLines = 0;
let maxScroll = 0;
let focusRowIndex = 1;
let lineHeightValue = 62;

let visualLines: string[] = [];
let lineElements: HTMLDivElement[] = [];

let wrappedText = '';
let wrappedWidth = -1;
let wrappedFontKey = '';

let needsRedraw = true;
let lastFrameTime: number | null = null;
let lastStatusAt = 0;
let measureCtx: CanvasRenderingContext2D | null = null;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function applyLockClass(): void {
  document.body.classList.toggle('unlocked', !locked);
  document.body.classList.toggle('locked', locked);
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
    wrappedText = settings.text;
    wrappedWidth = availableWidth;
    wrappedFontKey = fontKey;
  }

  totalLines = visualLines.length;
  maxScroll = computeMaxScroll(totalLines);
  const loopLength = Math.max(1, totalLines);
  if (settings.loop) {
    if (position >= loopLength) position %= loopLength;
  } else if (position > maxScroll) {
    position = maxScroll;
  }

  applyStyles();
  rebuildDom();
  needsRedraw = true;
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
  if (!settings || isPlaying) return;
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
      if (isPlaying) pause();
      else play();
      break;
    case 'reset':
      position = 0;
      isPlaying = false;
      lastFrameTime = null;
      needsRedraw = true;
      sendStatus(true);
      break;
    case 'seek': {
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

  if (isPlaying) {
    const previous = lastFrameTime ?? now;
    lastFrameTime = now;
    let dt = (now - previous) / 1000;
    if (!Number.isFinite(dt) || dt < 0) dt = 0;
    if (dt > MAX_FRAME_DELTA_SECONDS) dt = MAX_FRAME_DELTA_SECONDS;
    if (dt > 0) {
      const step = stepScroll({
        position,
        deltaSeconds: dt,
        speedLpm: settings.speedLpm,
        maxPosition: maxScroll,
        loop: settings.loop,
        loopLength: Math.max(1, totalLines),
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
// Move by dragging anywhere on the overlay (only while unlocked)
// ---------------------------------------------------------------------------

let moving = false;
let moveStartScreenX = 0;
let moveStartScreenY = 0;
let moveStartWindowX = 0;
let moveStartWindowY = 0;
let pendingMove: { x: number; y: number } | null = null;
let moveRaf = 0;

function flushPendingMove(): void {
  if (moveRaf) {
    cancelAnimationFrame(moveRaf);
    moveRaf = 0;
  }
  if (pendingMove !== null) {
    const target = pendingMove;
    pendingMove = null;
    void api.moveOverlay(target.x, target.y);
  }
}

dragLayer.addEventListener('pointerdown', (event) => {
  if (locked || event.button !== 0) return;
  event.preventDefault();
  moving = true;
  moveStartScreenX = event.screenX;
  moveStartScreenY = event.screenY;
  moveStartWindowX = window.screenX;
  moveStartWindowY = window.screenY;
  document.body.classList.add('dragging');
  try {
    dragLayer.setPointerCapture(event.pointerId);
  } catch {
    // ignore capture failures
  }
});

dragLayer.addEventListener('pointermove', (event) => {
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
});

function endMove(event: PointerEvent): void {
  if (!moving) return;
  moving = false;
  document.body.classList.remove('dragging');
  pendingMove = {
    x: moveStartWindowX + (event.screenX - moveStartScreenX),
    y: moveStartWindowY + (event.screenY - moveStartScreenY),
  };
  flushPendingMove();
  try {
    dragLayer.releasePointerCapture(event.pointerId);
  } catch {
    // ignore
  }
}

dragLayer.addEventListener('pointerup', endMove);
dragLayer.addEventListener('pointercancel', (event) => {
  moving = false;
  document.body.classList.remove('dragging');
  pendingMove = null;
  flushPendingMove();
  try {
    dragLayer.releasePointerCapture(event.pointerId);
  } catch {
    // ignore
  }
});

// ---------------------------------------------------------------------------
// Resize / settings / state wiring
// ---------------------------------------------------------------------------

let resizeRaf = 0;
window.addEventListener('resize', () => {
  if (resizeRaf) return;
  resizeRaf = requestAnimationFrame(() => {
    resizeRaf = 0;
    if (!settings) return;
    rebuildLines();
    sendStatus(true);
  });
});

window.addEventListener('contextmenu', (event) => event.preventDefault());

api.onSettings((next) => {
  settings = next;
  rebuildLines();
  sendStatus(true);
});

api.onState((state: AppState) => {
  if (state.locked === locked) return;
  locked = state.locked;
  if (locked) {
    dragging = false;
    pendingWidth = null;
    moving = false;
    pendingMove = null;
    document.body.classList.remove('dragging');
  }
  applyLockClass();
});

api.onCommand((command) => handleCommand(command));

async function init(): Promise<void> {
  try {
    const [initialSettings, initialState] = await Promise.all([api.getSettings(), api.getState()]);
    settings = initialSettings;
    locked = initialState.locked;
    applyLockClass();
    rebuildLines();
    draw();
    sendStatus(true);
    requestAnimationFrame(frame);
  } catch (error) {
    console.error('[overlay] failed to initialise:', error);
  }
}

void init();
