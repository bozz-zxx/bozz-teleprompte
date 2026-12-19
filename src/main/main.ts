import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  Tray,
  type MenuItemConstructorOptions,
} from 'electron';
import path from 'node:path';
import { translate, resolveSystemLocale, type MessageKey } from '../shared/i18n.js';
import { SHORTCUTS } from '../shared/shortcuts.js';
import {
  clampOverlayPosition,
  defaultOverlayPosition,
  resolveOverlayPosition,
  type DisplayGeometry,
} from '../shared/position.js';
import { LIMITS, mergeSettings, overlayHeight } from '../shared/settings.js';
import {
  adjustSpeed,
  clampOverlayWidth,
  computeMaxScroll,
  lineNumberFromPosition,
  progressFromPosition,
  SPEED_STEP_CPM,
} from '../shared/scroll.js';
import type {
  AppState,
  OverlayStatus,
  PlaybackCommand,
  ResolvedLocale,
  ResolvedMeta,
  Settings,
  ShortcutId,
  ShortcutInfo,
} from '../shared/types.js';
import { SettingsStore } from './settingsStore.js';

const APP_NAME = 'Bozz Teleprompter';

let settingsStore: SettingsStore | null = null;
let settings: Settings;
let locked = true;
/** True only while the pointer is over the locked-mode drag grip. */
let overlayPointerActive = false;
let overlayVisible = true;
let overlayReady = false;
let isQuitting = false;

let overlayWindow: BrowserWindow | null = null;
let controlWindow: BrowserWindow | null = null;
let tray: Tray | null = null;

let shortcutRegistrations: ShortcutInfo[] = [];
let lastTraySignature = '';

let overlayStatus: OverlayStatus = {
  position: 0,
  totalLines: 0,
  maxScroll: 0,
  isPlaying: false,
  progress: 0,
  lineNumber: 1,
};

const PRELOAD_PATH = path.join(__dirname, '..', 'preload', 'preload.js');
const RENDERER_ROOT = path.join(__dirname, '..', 'renderer-build', 'renderer');
const ASSETS_ROOT = path.join(app.getAppPath(), 'assets');

if (process.platform === 'linux') {
  app.commandLine.appendSwitch('enable-transparent-visuals');
}

function resolveLocale(): ResolvedLocale {
  if (settings.locale === 'auto') return resolveSystemLocale(app.getLocale());
  return settings.locale;
}

function t(key: MessageKey, params?: Record<string, string | number>): string {
  return translate(resolveLocale(), key, params);
}

function buildMeta(): ResolvedMeta {
  return {
    locale: resolveLocale(),
    platform: process.platform,
    version: app.getVersion(),
    shortcuts: shortcutRegistrations,
  };
}

function buildState(): AppState {
  return {
    status: overlayStatus,
    locked,
    overlayVisible,
    meta: buildMeta(),
  };
}

function isAlive(win: BrowserWindow | null): win is BrowserWindow {
  return win !== null && !win.isDestroyed() && !win.webContents.isDestroyed();
}

function broadcast(channel: string, payload: unknown): void {
  if (isAlive(controlWindow)) controlWindow.webContents.send(channel, payload);
  if (isAlive(overlayWindow)) overlayWindow.webContents.send(channel, payload);
}

function broadcastState(): void {
  broadcast('state:changed', buildState());
}

function broadcastSettings(): void {
  broadcast('settings:changed', settings);
}

function sanitizeOverlayStatus(input: unknown): OverlayStatus {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Partial<OverlayStatus>;
  const num = (value: unknown, fallback: number): number =>
    typeof value === 'number' && Number.isFinite(value) ? value : fallback;
  const totalLines = Math.max(0, Math.floor(num(raw.totalLines, 0)));
  const maxScroll = Math.max(0, num(raw.maxScroll, computeMaxScroll(totalLines)));
  const position = Math.max(0, num(raw.position, 0));
  return {
    position,
    totalLines,
    maxScroll,
    isPlaying: raw.isPlaying === true,
    progress: progressFromPosition(position, maxScroll),
    lineNumber: lineNumberFromPosition(position, totalLines),
  };
}

// ---------------------------------------------------------------------------
// Overlay window
// ---------------------------------------------------------------------------

function getDisplayGeometries(): DisplayGeometry[] {
  return screen.getAllDisplays().map((display) => ({ bounds: display.bounds, workArea: display.workArea }));
}

function storedOverlayPosition(): { x: number; y: number } | null {
  if (settings.overlayX === null || settings.overlayY === null) return null;
  return { x: settings.overlayX, y: settings.overlayY };
}

function createOverlayWindow(): void {
  const workArea = screen.getPrimaryDisplay().workArea;
  const width = Math.min(
    Math.max(settings.width, LIMITS.width.min),
    Math.max(LIMITS.width.min, Math.min(LIMITS.width.max, workArea.width)),
  );
  const height = overlayHeight(settings);
  const position = resolveOverlayPosition(
    storedOverlayPosition(),
    { width, height },
    getDisplayGeometries(),
    workArea,
  );
  const x = position.x;
  const y = position.y;

  overlayWindow = new BrowserWindow({
    x,
    y,
    width,
    height,
    show: false,
    title: `${APP_NAME} Overlay`,
    // Hard requirement: fully transparent, frameless, shadowless floating overlay.
    transparent: true,
    frame: false,
    backgroundColor: '#00000000',
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: true,
    roundedCorners: false,
    thickFrame: false,
    useContentSize: true,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      spellcheck: false,
    },
  });

  overlayWindow.setAlwaysOnTop(true, 'screen-saver');
  if (process.platform === 'darwin') {
    overlayWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }
  overlayWindow.setMenuBarVisibility(false);

  overlayWindow.once('ready-to-show', () => {
    if (!overlayWindow) return;
    applyOverlayGeometry(true);
    if (overlayVisible) overlayWindow.showInactive();
    applyLockState();
  });

  overlayWindow.webContents.once('did-finish-load', () => {
    overlayReady = true;
    applyLockState();
    if (isAlive(overlayWindow)) {
      overlayWindow.webContents.send('settings:changed', settings);
      overlayWindow.webContents.send('state:changed', buildState());
    }
  });

  overlayWindow.webContents.on('render-process-gone', (_event, details) => {
    console.error('[overlay] renderer process gone:', details.reason);
    overlayReady = false;
  });

  overlayWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  overlayWindow.on('closed', () => {
    overlayWindow = null;
    overlayReady = false;
    overlayPointerActive = false;
  });

  void overlayWindow.loadFile(path.join(RENDERER_ROOT, 'overlay', 'index.html'));
}

function applyOverlayGeometry(force = false): void {
  if (!isAlive(overlayWindow)) return;
  const currentContent = overlayWindow.getContentBounds();
  const currentBounds = overlayWindow.getBounds();
  const display = screen.getDisplayMatching(currentContent.width > 0 ? currentContent : currentBounds);
  const workArea = display.workArea;
  const maxWidth = Math.max(LIMITS.width.min, Math.min(LIMITS.width.max, workArea.width));
  const width = Math.min(Math.max(settings.width, LIMITS.width.min), maxWidth);
  const height = overlayHeight(settings);
  if (!force && currentContent.width === width && currentContent.height === height) return;

  const clamped = clampOverlayPosition(
    { x: currentContent.x, y: currentContent.y },
    { width, height },
    workArea,
  );
  const x = clamped.x;
  const y = clamped.y;

  // On HiDPI displays Windows rounds window size to physical pixels, so the
  // resulting content box can be a few pixels off. Correct it once or twice so
  // the overlay height really is visibleLines x lineHeight.
  let requestWidth = width;
  let requestHeight = height;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    overlayWindow.setBounds(
      { x, y, width: Math.max(1, requestWidth), height: Math.max(1, requestHeight) },
      false,
    );
    const actual = overlayWindow.getContentBounds();
    if (actual.width === width && actual.height === height) break;
    requestWidth += width - actual.width;
    requestHeight += height - actual.height;
  }
}

function overlayContentSize(workArea: { width: number }): { width: number; height: number } {
  const maxWidth = Math.max(LIMITS.width.min, Math.min(LIMITS.width.max, workArea.width));
  const width = Math.min(Math.max(settings.width, LIMITS.width.min), maxWidth);
  return { width, height: overlayHeight(settings) };
}

function applyLockState(): void {
  if (!isAlive(overlayWindow)) return;
  // While locked the window is click-through, except while the pointer is over
  // the tiny drag grip (then only that area becomes interactive).
  const ignore = locked && !overlayPointerActive;
  try {
    if (ignore) overlayWindow.setIgnoreMouseEvents(true, { forward: true });
    else overlayWindow.setIgnoreMouseEvents(false);
  } catch {
    try {
      overlayWindow.setIgnoreMouseEvents(ignore);
    } catch (error) {
      console.warn('[overlay] setIgnoreMouseEvents failed:', error);
    }
  }
  try {
    overlayWindow.setFocusable(!locked);
  } catch {
    // setFocusable is not available on every platform/version; ignore.
  }
}

function setOverlayPointerActive(active: boolean): void {
  const next = active && locked;
  if (overlayPointerActive === next) return;
  overlayPointerActive = next;
  applyLockState();
}

function setLocked(value: boolean): void {
  if (locked === value) {
    applyLockState();
    return;
  }
  locked = value;
  overlayPointerActive = false;
  applyLockState();
  broadcastState();
  updateTray();
}

function setOverlayVisible(value: boolean): void {
  if (overlayVisible === value) return;
  overlayVisible = value;
  if (isAlive(overlayWindow)) {
    if (value) {
      overlayWindow.showInactive();
      applyLockState();
    } else {
      overlayPointerActive = false;
      overlayWindow.hide();
    }
  }
  broadcastState();
  updateTray();
}

function sendOverlayCommand(command: PlaybackCommand): void {
  if (!isAlive(overlayWindow)) return;
  if (!overlayReady) return;
  overlayWindow.webContents.send('overlay:command', command);
}

function handleOverlayStatus(payload: unknown): void {
  const previousPlaying = overlayStatus.isPlaying;
  overlayStatus = sanitizeOverlayStatus(payload);
  if (previousPlaying !== overlayStatus.isPlaying) updateTray();
  broadcastState();
}

// ---------------------------------------------------------------------------
// Control window
// ---------------------------------------------------------------------------

function createControlWindow(): void {
  controlWindow = new BrowserWindow({
    width: 1080,
    height: 800,
    minWidth: 780,
    minHeight: 600,
    show: false,
    title: APP_NAME,
    backgroundColor: '#ffffff',
    autoHideMenuBar: true,
    webPreferences: {
      preload: PRELOAD_PATH,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false,
    },
  });

  controlWindow.setMenuBarVisibility(false);

  controlWindow.once('ready-to-show', () => {
    if (controlWindow) controlWindow.show();
  });

  controlWindow.webContents.once('did-finish-load', () => {
    if (isAlive(controlWindow)) {
      controlWindow.webContents.send('settings:changed', settings);
      controlWindow.webContents.send('state:changed', buildState());
    }
  });

  controlWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

  controlWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      controlWindow?.hide();
    }
  });

  controlWindow.on('closed', () => {
    controlWindow = null;
  });

  void controlWindow.loadFile(path.join(RENDERER_ROOT, 'control', 'index.html'));
}

function showControlWindow(): void {
  if (!isAlive(controlWindow)) {
    createControlWindow();
    return;
  }
  if (controlWindow.isMinimized()) controlWindow.restore();
  controlWindow.show();
  controlWindow.focus();
}

// ---------------------------------------------------------------------------
// Tray
// ---------------------------------------------------------------------------

function createTray(): void {
  const iconFile = process.platform === 'darwin' ? 'trayTemplate.png' : 'tray.png';
  const iconPath = path.join(ASSETS_ROOT, iconFile);
  const icon = nativeImage.createFromPath(iconPath);
  if (process.platform === 'darwin') {
    icon.setTemplateImage(true);
  }
  tray = new Tray(icon);
  tray.setToolTip(APP_NAME);
  if (process.platform !== 'darwin') {
    tray.on('click', () => showControlWindow());
  }
  updateTray(true);
}

function updateTray(force = false): void {
  if (!tray || tray.isDestroyed()) return;
  const locale = resolveLocale();
  const mode = settings.scrollMode;
  const signature = [locale, mode, locked, overlayVisible, overlayStatus.isPlaying].join('|');
  if (!force && signature === lastTraySignature) return;
  lastTraySignature = signature;

  const playbackItems: MenuItemConstructorOptions[] =
    mode === 'page'
      ? [
          {
            label: translate(locale, 'tray.nextPage'),
            click: () => sendOverlayCommand({ type: 'nextPage' }),
          },
          {
            label: translate(locale, 'tray.prevPage'),
            click: () => sendOverlayCommand({ type: 'prevPage' }),
          },
        ]
      : [
          {
            label: translate(locale, overlayStatus.isPlaying ? 'tray.pause' : 'tray.play'),
            click: () => sendOverlayCommand({ type: 'toggle' }),
          },
        ];

  const template: MenuItemConstructorOptions[] = [
    {
      label: translate(locale, overlayVisible ? 'tray.hideOverlay' : 'tray.showOverlay'),
      click: () => setOverlayVisible(!overlayVisible),
    },
    ...playbackItems,
    {
      label: translate(locale, 'tray.lock'),
      type: 'checkbox',
      checked: locked,
      click: (menuItem) => setLocked(menuItem.checked),
    },
    { type: 'separator' },
    {
      label: translate(locale, 'tray.openControl'),
      click: () => showControlWindow(),
    },
    { type: 'separator' },
    {
      label: translate(locale, 'tray.quit'),
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ];
  tray.setContextMenu(Menu.buildFromTemplate(template));
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

function updateSettings(partial: unknown): Settings {
  const previousLocale = resolveLocale();
  const previousMode = settings.scrollMode;
  settings = mergeSettings(partial, settings);
  settingsStore?.set(settings);
  applyOverlayGeometry();
  const modeChanged = previousMode !== settings.scrollMode;
  if (modeChanged) {
    syncPageShortcuts();
    if (settings.scrollMode === 'page') sendOverlayCommand({ type: 'pause' });
  }
  broadcastSettings();
  broadcastState();
  if (previousLocale !== resolveLocale() || modeChanged) updateTray();
  return settings;
}

// ---------------------------------------------------------------------------
// Global shortcuts
// ---------------------------------------------------------------------------

function handleShortcut(id: ShortcutId): void {
  switch (id) {
    case 'togglePlay':
      sendOverlayCommand({ type: 'toggle' });
      break;
    case 'speedUp':
      updateSettings({ speedCpm: adjustSpeed(settings.speedCpm, SPEED_STEP_CPM) });
      break;
    case 'speedDown':
      updateSettings({ speedCpm: adjustSpeed(settings.speedCpm, -SPEED_STEP_CPM) });
      break;
    case 'reset':
      sendOverlayCommand({ type: 'reset' });
      break;
    case 'toggleOverlay':
      setOverlayVisible(!overlayVisible);
      break;
    case 'toggleLock':
      setLocked(!locked);
      break;
    case 'nextPage':
      if (settings.scrollMode === 'page') sendOverlayCommand({ type: 'nextPage' });
      break;
    case 'prevPage':
      if (settings.scrollMode === 'page') sendOverlayCommand({ type: 'prevPage' });
      break;
    default:
      break;
  }
}

function registerShortcutDefinition(definition: (typeof SHORTCUTS)[number]): ShortcutInfo {
  const shouldBeActive = !definition.pageModeOnly || settings.scrollMode === 'page';
  if (!shouldBeActive) {
    return { id: definition.id, accelerator: definition.accelerator, registered: false, active: false };
  }
  let registered = false;
  try {
    registered = globalShortcut.register(definition.accelerator, () => handleShortcut(definition.id));
  } catch (error) {
    console.warn(`[shortcuts] registration threw for ${definition.accelerator}:`, error);
    registered = false;
  }
  if (!registered) {
    console.warn(`[shortcuts] failed to register ${definition.id} (${definition.accelerator})`);
  }
  return { id: definition.id, accelerator: definition.accelerator, registered, active: true };
}

function registerShortcuts(): void {
  shortcutRegistrations = SHORTCUTS.map((definition) => registerShortcutDefinition(definition));
}

function syncPageShortcuts(): void {
  const pageMode = settings.scrollMode === 'page';
  shortcutRegistrations = SHORTCUTS.map((definition) => {
    if (!definition.pageModeOnly) {
      const existing = shortcutRegistrations.find((info) => info.id === definition.id);
      return (
        existing ?? {
          id: definition.id,
          accelerator: definition.accelerator,
          registered: false,
          active: true,
        }
      );
    }
    if (!pageMode) {
      try {
        globalShortcut.unregister(definition.accelerator);
      } catch (error) {
        console.warn(`[shortcuts] unregister threw for ${definition.accelerator}:`, error);
      }
      return { id: definition.id, accelerator: definition.accelerator, registered: false, active: false };
    }
    try {
      if (globalShortcut.isRegistered(definition.accelerator)) {
        return { id: definition.id, accelerator: definition.accelerator, registered: true, active: true };
      }
    } catch {
      // Fall through to re-registration.
    }
    return registerShortcutDefinition(definition);
  });
}

// ---------------------------------------------------------------------------
// IPC
// ---------------------------------------------------------------------------

const COMMAND_TYPES = new Set(['play', 'pause', 'toggle', 'reset', 'nextPage', 'prevPage', 'seek']);

function parseCommand(input: unknown): PlaybackCommand | null {
  if (typeof input !== 'object' || input === null) return null;
  const raw = input as { type?: unknown; position?: unknown };
  if (typeof raw.type !== 'string' || !COMMAND_TYPES.has(raw.type)) return null;
  if (raw.type === 'seek') {
    const position = typeof raw.position === 'number' && Number.isFinite(raw.position) ? raw.position : 0;
    return { type: 'seek', position: Math.max(0, position) };
  }
  return { type: raw.type as 'play' | 'pause' | 'toggle' | 'reset' | 'nextPage' | 'prevPage' };
}

function registerIpcHandlers(): void {
  ipcMain.handle('settings:get', () => settings);
  ipcMain.handle('settings:update', (_event, partial: unknown) => updateSettings(partial));
  ipcMain.handle('state:get', () => buildState());

  ipcMain.handle('playback:command', (_event, input: unknown) => {
    const command = parseCommand(input);
    if (!command) return;
    if (command.type === 'seek') {
      const maxPosition = Math.max(0, overlayStatus.maxScroll);
      sendOverlayCommand({ type: 'seek', position: Math.min(command.position, maxPosition) });
      return;
    }
    sendOverlayCommand(command);
  });

  ipcMain.handle('overlay:set-locked', (_event, value: unknown) => {
    setLocked(value === true);
  });

  ipcMain.handle('overlay:set-width', (_event, value: unknown) => {
    const bounds = isAlive(overlayWindow) ? overlayWindow.getBounds() : null;
    const workArea = bounds ? screen.getDisplayMatching(bounds).workArea : screen.getPrimaryDisplay().workArea;
    const maxWidth = Math.min(LIMITS.width.max, Math.max(LIMITS.width.min, workArea.width));
    const width = clampOverlayWidth(typeof value === 'number' ? value : settings.width, maxWidth);
    return updateSettings({ width });
  });

  ipcMain.handle('overlay:move', (_event, rawX: unknown, rawY: unknown) => {
    if (!isAlive(overlayWindow)) return;
    const bounds = overlayWindow.getBounds();
    const x = typeof rawX === 'number' && Number.isFinite(rawX) ? rawX : bounds.x;
    const y = typeof rawY === 'number' && Number.isFinite(rawY) ? rawY : bounds.y;
    const targetRect = { x: Math.round(x), y: Math.round(y), width: bounds.width, height: bounds.height };
    const workArea = screen.getDisplayMatching(targetRect).workArea;
    const size = overlayContentSize(workArea);
    const next = clampOverlayPosition({ x, y }, size, workArea);
    overlayWindow.setBounds({ x: next.x, y: next.y, width: size.width, height: size.height }, false);
  });

  ipcMain.handle('overlay:move-end', (_event, rawX: unknown, rawY: unknown) => {
    if (!isAlive(overlayWindow)) return;
    const bounds = overlayWindow.getBounds();
    const x = typeof rawX === 'number' && Number.isFinite(rawX) ? rawX : bounds.x;
    const y = typeof rawY === 'number' && Number.isFinite(rawY) ? rawY : bounds.y;
    const targetRect = { x: Math.round(x), y: Math.round(y), width: bounds.width, height: bounds.height };
    const workArea = screen.getDisplayMatching(targetRect).workArea;
    const size = overlayContentSize(workArea);
    const next = clampOverlayPosition({ x, y }, size, workArea);
    overlayWindow.setBounds({ x: next.x, y: next.y, width: size.width, height: size.height }, false);
    updateSettings({ overlayX: next.x, overlayY: next.y });
  });

  ipcMain.handle('overlay:set-interactive', (event, value: unknown) => {
    if (!isAlive(overlayWindow)) return;
    if (event.sender !== overlayWindow.webContents) return;
    setOverlayPointerActive(value === true);
  });

  ipcMain.handle('overlay:reset-position', () => {
    if (!isAlive(overlayWindow)) return;
    const workArea = screen.getPrimaryDisplay().workArea;
    const size = overlayContentSize(workArea);
    const position = defaultOverlayPosition(workArea, size);
    overlayWindow.setBounds({ x: position.x, y: position.y, width: size.width, height: size.height }, false);
    updateSettings({ overlayX: null, overlayY: null });
  });

  ipcMain.on('overlay:status', (event, payload: unknown) => {
    if (!isAlive(overlayWindow)) return;
    if (event.sender !== overlayWindow.webContents) return;
    handleOverlayStatus(payload);
  });
}

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => showControlWindow());

  app.whenReady().then(() => {
    settingsStore = new SettingsStore(app.getPath('userData'));
    settings = settingsStore.get();

    registerIpcHandlers();
    createOverlayWindow();
    createControlWindow();
    createTray();
    registerShortcuts();
    broadcastState();
  });

  app.on('activate', () => showControlWindow());

  app.on('before-quit', () => {
    isQuitting = true;
    settingsStore?.flush();
  });

  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });

  // The app lives in the tray; closing the control window only hides it.
  app.on('window-all-closed', () => {
    // Intentionally empty.
  });
}
