import { resolveSystemLocale, translate, type MessageKey, type TranslateParams } from '../../shared/i18n.js';
import { formatAccelerator, SHORTCUTS } from '../../shared/shortcuts.js';
import { lineHeightPx, overlayHeight } from '../../shared/settings.js';
import { SPEED_MAX_CPM, SPEED_MIN_CPM, SPEED_STEP_CPM } from '../../shared/scroll.js';
import type {
  AppState,
  LocaleSetting,
  OverlayStatus,
  ResolvedLocale,
  ScrollMode,
  Settings,
  ShortcutInfo,
  ThemeSetting,
} from '../../shared/types.js';

const api = window.teleprompter;

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el as T;
}

const localeSelect = byId<HTMLSelectElement>('locale-select');
const themeSelect = byId<HTMLSelectElement>('theme-select');

const importBtn = byId<HTMLButtonElement>('import-btn');
const fileInput = byId<HTMLInputElement>('file-input');
const clearBtn = byId<HTMLButtonElement>('clear-btn');
const scriptText = byId<HTMLTextAreaElement>('script-text');
const charCount = byId<HTMLSpanElement>('char-count');
const visualLineCount = byId<HTMLSpanElement>('visual-line-count');
const fileHint = byId<HTMLSpanElement>('file-hint');

const heightNote = byId<HTMLSpanElement>('height-note');

const visibleLinesEl = byId<HTMLInputElement>('visible-lines');
const visibleLinesOut = byId<HTMLOutputElement>('visible-lines-out');
const focusRowEl = byId<HTMLInputElement>('focus-row');
const focusRowOut = byId<HTMLOutputElement>('focus-row-out');
const widthEl = byId<HTMLInputElement>('width');
const widthOut = byId<HTMLOutputElement>('width-out');
const opacityEl = byId<HTMLInputElement>('opacity');
const opacityOut = byId<HTMLOutputElement>('opacity-out');

const fontSizeEl = byId<HTMLInputElement>('font-size');
const fontSizeOut = byId<HTMLOutputElement>('font-size-out');
const lineHeightEl = byId<HTMLInputElement>('line-height');
const lineHeightOut = byId<HTMLOutputElement>('line-height-out');
const fontPreset = byId<HTMLSelectElement>('font-preset');
const fontFamilyEl = byId<HTMLInputElement>('font-family');
const textColorEl = byId<HTMLInputElement>('text-color');
const textColorOut = byId<HTMLSpanElement>('text-color-out');
const outlineEl = byId<HTMLInputElement>('outline-strength');
const outlineOut = byId<HTMLOutputElement>('outline-strength-out');
const mirrorEl = byId<HTMLInputElement>('mirror');

const layerCurrentEl = byId<HTMLInputElement>('layer-current');
const layerCurrentOut = byId<HTMLOutputElement>('layer-current-out');
const layerNextEl = byId<HTMLInputElement>('layer-next');
const layerNextOut = byId<HTMLOutputElement>('layer-next-out');
const layerUpcomingEl = byId<HTMLInputElement>('layer-upcoming');
const layerUpcomingOut = byId<HTMLOutputElement>('layer-upcoming-out');
const layerPastEl = byId<HTMLInputElement>('layer-past');
const layerPastOut = byId<HTMLOutputElement>('layer-past-out');

const scrollModeEl = byId<HTMLSelectElement>('scroll-mode');
const pageModeHint = byId<HTMLParagraphElement>('page-mode-hint');
const speedControlEl = byId<HTMLDivElement>('speed-control');
const speedEl = byId<HTMLInputElement>('speed');
const speedOut = byId<HTMLOutputElement>('speed-out');
const speedCps = byId<HTMLSpanElement>('speed-cps');
const loopEl = byId<HTMLInputElement>('loop');

const shortcutHint = byId<HTMLParagraphElement>('shortcut-hint');
const shortcutList = byId<HTMLUListElement>('shortcut-list');

const playBtn = byId<HTMLButtonElement>('play-btn');
const prevPageBtn = byId<HTMLButtonElement>('prev-page-btn');
const nextPageBtn = byId<HTMLButtonElement>('next-page-btn');
const resetBtn = byId<HTMLButtonElement>('reset-btn');
const progressEl = byId<HTMLInputElement>('progress');
const progressInfo = byId<HTMLSpanElement>('progress-info');
const speedWrapEl = byId<HTMLDivElement>('speed-wrap');
const speedNumberEl = byId<HTMLInputElement>('speed-number');
const speedCpsInline = byId<HTMLSpanElement>('speed-cps-inline');
const lockBtn = byId<HTMLButtonElement>('lock-btn');
const resetPositionBtn = byId<HTMLButtonElement>('reset-position-btn');
const statusText = byId<HTMLSpanElement>('status-text');
const lockHint = byId<HTMLSpanElement>('lock-hint');

interface FontPreset {
  id: string;
  labelKey: MessageKey;
  stack: string;
}

const FONT_PRESETS: readonly FontPreset[] = [
  {
    id: 'system',
    labelKey: 'font.system',
    stack: 'system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
  },
  { id: 'serif', labelKey: 'font.serif', stack: 'Georgia, "Times New Roman", "Songti SC", SimSun, serif' },
  {
    id: 'mono',
    labelKey: 'font.mono',
    stack: '"JetBrains Mono", "Cascadia Mono", Consolas, "Courier New", monospace',
  },
];

let settings: Settings | null = null;
let appState: AppState | null = null;
let locale: ResolvedLocale = 'en';
let importedFileName = '';
let lastShortcutsSignature = '';
let draggingProgress = false;

let textTimer = 0;
let pendingUpdate: Partial<Settings> = {};
let updateRaf = 0;

const darkMedia = window.matchMedia('(prefers-color-scheme: dark)');

function t(key: MessageKey, params?: TranslateParams): string {
  return translate(locale, key, params);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function clampInt(value: number, min: number, max: number): number {
  return Math.round(clamp(value, min, max));
}

function setText(el: HTMLElement, text: string): void {
  el.textContent = text;
}

// ---------------------------------------------------------------------------
// Updates towards the main process
// ---------------------------------------------------------------------------

function queueUpdate(partial: Partial<Settings>): void {
  pendingUpdate = { ...pendingUpdate, ...partial };
  if (updateRaf) return;
  updateRaf = requestAnimationFrame(() => {
    updateRaf = 0;
    const payload = pendingUpdate;
    pendingUpdate = {};
    void api.updateSettings(payload).catch((error) => console.error('[control] updateSettings failed:', error));
  });
}

// ---------------------------------------------------------------------------
// Translations / theme
// ---------------------------------------------------------------------------

function applyTheme(): void {
  if (!settings) return;
  const resolved = settings.theme === 'system' ? (darkMedia.matches ? 'dark' : 'light') : settings.theme;
  document.documentElement.dataset.theme = resolved;
}

function updateFileHint(): void {
  fileHint.textContent = importedFileName ? t('editor.imported', { name: importedFileName }) : t('editor.fileHint');
}

function populateFontPresetOptions(): void {
  const previous = fontPreset.value;
  fontPreset.replaceChildren();
  for (const preset of FONT_PRESETS) {
    const option = document.createElement('option');
    option.value = preset.id;
    option.textContent = t(preset.labelKey);
    fontPreset.appendChild(option);
  }
  const custom = document.createElement('option');
  custom.value = 'custom';
  custom.textContent = t('font.custom');
  fontPreset.appendChild(custom);
  if (settings) fontPreset.value = findPresetId(settings.fontFamily);
  else if (previous) fontPreset.value = previous;
}

function findPresetId(stack: string): string {
  const match = FONT_PRESETS.find((preset) => preset.stack === stack);
  return match ? match.id : 'custom';
}

function applyStaticTranslations(): void {
  document.querySelectorAll<HTMLElement>('[data-i18n]').forEach((el) => {
    const key = el.dataset.i18n as MessageKey | undefined;
    if (key) el.textContent = t(key);
  });
  document.querySelectorAll<HTMLElement>('[data-i18n-placeholder]').forEach((el) => {
    const key = el.dataset.i18nPlaceholder as MessageKey | undefined;
    if (key) el.setAttribute('placeholder', t(key));
  });
  shortcutHint.textContent = t('shortcut.hint', { n: SPEED_STEP_CPM });
  if (settings) {
    setText(pageModeHint, t('speed.pageHint', { n: settings.visibleLines }));
  }
  populateFontPresetOptions();
  updateFileHint();
}

// ---------------------------------------------------------------------------
// Form syncing
// ---------------------------------------------------------------------------

function updateCharCount(): void {
  setText(charCount, t('editor.chars', { n: scriptText.value.length }));
}

function syncIfNotFocused(el: HTMLInputElement, value: string): void {
  if (document.activeElement !== el) el.value = value;
}

function updateSpeedReadouts(value: number): void {
  setText(speedOut, String(value));
  const cps = t('speed.cps', { n: (value / 60).toFixed(2) });
  setText(speedCps, cps);
  setText(speedCpsInline, cps);
}

function syncForm(force = false): void {
  if (!settings) return;
  const s = settings;

  if (force || document.activeElement !== scriptText) {
    if (scriptText.value !== s.text) scriptText.value = s.text;
  }
  updateCharCount();

  if (force || document.activeElement !== visibleLinesEl) visibleLinesEl.value = String(s.visibleLines);
  setText(visibleLinesOut, String(s.visibleLines));

  focusRowEl.max = String(s.visibleLines);
  if (force || document.activeElement !== focusRowEl) focusRowEl.value = String(s.focusRow);
  setText(focusRowOut, `${s.focusRow} / ${s.visibleLines}`);

  if (force || document.activeElement !== widthEl) widthEl.value = String(s.width);
  setText(widthOut, `${s.width} px`);

  const opacityPct = Math.round(s.opacity * 100);
  if (force || document.activeElement !== opacityEl) opacityEl.value = String(opacityPct);
  setText(opacityOut, `${opacityPct}%`);

  if (force || document.activeElement !== fontSizeEl) fontSizeEl.value = String(s.fontSize);
  setText(fontSizeOut, `${s.fontSize} px`);

  if (force || document.activeElement !== lineHeightEl) lineHeightEl.value = String(s.lineHeight);
  setText(lineHeightOut, `× ${s.lineHeight.toFixed(2)}`);

  fontPreset.value = findPresetId(s.fontFamily);
  if (force || document.activeElement !== fontFamilyEl) fontFamilyEl.value = s.fontFamily;

  textColorEl.value = s.textColor;
  setText(textColorOut, s.textColor);

  const outlinePct = Math.round(s.outlineStrength * 100);
  if (force || document.activeElement !== outlineEl) outlineEl.value = String(outlinePct);
  setText(outlineOut, `${outlinePct}%`);
  mirrorEl.checked = s.mirrorHorizontal;

  const layerValues: Array<[HTMLInputElement, HTMLOutputElement, number]> = [
    [layerCurrentEl, layerCurrentOut, s.currentOpacity],
    [layerNextEl, layerNextOut, s.nextOpacity],
    [layerUpcomingEl, layerUpcomingOut, s.upcomingOpacity],
    [layerPastEl, layerPastOut, s.pastOpacity],
  ];
  for (const [input, output, value] of layerValues) {
    const pct = Math.round(value * 100);
    if (force || document.activeElement !== input) input.value = String(pct);
    setText(output, `${pct}%`);
  }

  const isPageMode = s.scrollMode === 'page';
  scrollModeEl.value = s.scrollMode;
  setText(pageModeHint, t('speed.pageHint', { n: s.visibleLines }));
  pageModeHint.classList.toggle('is-hidden', !isPageMode);
  speedControlEl.classList.toggle('is-hidden', isPageMode);
  speedWrapEl.classList.toggle('is-hidden', isPageMode);
  playBtn.classList.toggle('is-hidden', isPageMode);
  prevPageBtn.classList.toggle('is-hidden', !isPageMode);
  nextPageBtn.classList.toggle('is-hidden', !isPageMode);

  const speed = Math.round(s.speedCpm);
  if (force || document.activeElement !== speedEl) speedEl.value = String(speed);
  if (force || document.activeElement !== speedNumberEl) speedNumberEl.value = String(speed);
  updateSpeedReadouts(speed);
  loopEl.checked = s.loop;

  localeSelect.value = s.locale;
  themeSelect.value = s.theme;

  setText(
    heightNote,
    t('settings.heightNote', {
      lines: s.visibleLines,
      px: lineHeightPx(s),
      height: overlayHeight(s),
    }),
  );

  applyTheme();
}

// ---------------------------------------------------------------------------
// State syncing (playback progress, lock, locale, shortcuts)
// ---------------------------------------------------------------------------

function updateProgressInfo(status: OverlayStatus): void {
  const total = Math.max(1, status.totalLines);
  const pct = Math.round(clamp(status.progress, 0, 1) * 100);
  setText(progressInfo, `${t('transport.lineInfo', { line: status.lineNumber, total })} · ${pct}%`);
}

function updateProgressPreview(fraction: number): void {
  if (!appState) return;
  const total = Math.max(1, appState.status.totalLines);
  const maxScroll = Math.max(0, appState.status.maxScroll);
  const line = clamp(Math.floor(fraction * maxScroll + 1e-9) + 1, 1, total);
  const pct = Math.round(clamp(fraction, 0, 1) * 100);
  setText(progressInfo, `${t('transport.lineInfo', { line, total })} · ${pct}%`);
}

function rebuildShortcutList(shortcuts: ShortcutInfo[]): void {
  shortcutList.replaceChildren();
  const platform = appState?.meta.platform ?? 'win32';
  const ordered = SHORTCUTS.map((def) => shortcuts.find((info) => info.id === def.id)).filter(
    (info): info is ShortcutInfo => info !== undefined,
  );
  for (const info of ordered) {
    const li = document.createElement('li');
    const row = document.createElement('div');
    row.className = 'shortcut-row';

    const label = document.createElement('span');
    label.textContent = t(`shortcut.${info.id}` as MessageKey);

    const keys = document.createElement('span');
    keys.className = 'keys';
    for (const part of formatAccelerator(info.accelerator, platform).split(' + ')) {
      const kbd = document.createElement('kbd');
      kbd.textContent = part;
      keys.appendChild(kbd);
    }

    row.append(label, keys);
    li.appendChild(row);

    if (!info.active) {
      const inactive = document.createElement('div');
      inactive.className = 'shortcut-failed';
      inactive.textContent = t('shortcut.pageOnly');
      li.appendChild(inactive);
    } else if (!info.registered) {
      const failed = document.createElement('div');
      failed.className = 'shortcut-failed';
      failed.textContent = t('shortcut.failed');
      li.appendChild(failed);
    }
    shortcutList.appendChild(li);
  }
}

function syncState(state: AppState): void {
  appState = state;
  let localeChanged = false;
  if (state.meta.locale !== locale) {
    locale = state.meta.locale;
    localeChanged = true;
  }
  if (localeChanged) {
    applyStaticTranslations();
    if (settings) syncForm(true);
  }

  const shortcutSignature = JSON.stringify(state.meta.shortcuts);
  if (localeChanged || shortcutSignature !== lastShortcutsSignature) {
    lastShortcutsSignature = shortcutSignature;
    rebuildShortcutList(state.meta.shortcuts);
  }

  const status = state.status;
  const total = Math.max(1, status.totalLines);
  setText(visualLineCount, t('editor.visualLines', { n: total }));

  if (!state.overlayVisible) {
    statusText.className = 'status hidden';
    setText(statusText, t('transport.statusHidden'));
  } else if (settings?.scrollMode === 'page') {
    statusText.className = 'status';
    setText(statusText, t('transport.statusPage'));
  } else {
    statusText.className = status.isPlaying ? 'status playing' : 'status';
    setText(statusText, status.isPlaying ? t('transport.statusPlaying') : t('transport.statusPaused'));
  }

  playBtn.textContent = status.isPlaying ? `❚❚ ${t('transport.pause')}` : `▶ ${t('transport.play')}`;
  lockBtn.textContent = state.locked ? t('transport.unlock') : t('transport.lock');
  setText(lockHint, state.locked ? t('transport.lockedHint') : t('transport.unlockedHint'));

  if (!draggingProgress) {
    progressEl.value = String(Math.round(clamp(status.progress, 0, 1) * 1000));
    updateProgressInfo(status);
  }
}

// ---------------------------------------------------------------------------
// Event handlers
// ---------------------------------------------------------------------------

function bindRange(el: HTMLInputElement, onInput: (value: number) => void): void {
  el.addEventListener('input', () => onInput(Number(el.value)));
  el.addEventListener('change', () => {
    onInput(Number(el.value));
    el.blur();
  });
}

function applySpeed(raw: number, source: 'range' | 'number'): void {
  if (!Number.isFinite(raw)) return;
  const value = clampInt(raw, SPEED_MIN_CPM, SPEED_MAX_CPM);
  if (source === 'range') {
    syncIfNotFocused(speedNumberEl, String(value));
  } else {
    syncIfNotFocused(speedEl, String(value));
  }
  speedNumberEl.value = String(value);
  speedEl.value = String(value);
  updateSpeedReadouts(value);
  queueUpdate({ speedCpm: value });
}

function bindEvents(): void {
  scriptText.addEventListener('input', () => {
    updateCharCount();
    window.clearTimeout(textTimer);
    textTimer = window.setTimeout(() => {
      textTimer = 0;
      if (!settings) return;
      const value = scriptText.value;
      if (value !== settings.text) {
        void api.updateSettings({ text: value }).catch((error) => console.error('[control] text update failed:', error));
      }
    }, 180);
  });

  scriptText.addEventListener('blur', () => {
    window.clearTimeout(textTimer);
    textTimer = 0;
    if (!settings) return;
    const value = scriptText.value;
    if (value !== settings.text) {
      void api.updateSettings({ text: value }).catch((error) => console.error('[control] text update failed:', error));
    }
  });

  importBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    file
      .text()
      .then((content) => {
        window.clearTimeout(textTimer);
        textTimer = 0;
        scriptText.value = content;
        importedFileName = file.name;
        updateFileHint();
        updateCharCount();
        void api.updateSettings({ text: content }).catch((error) => console.error('[control] import failed:', error));
      })
      .catch((error) => console.error('[control] import failed:', error))
      .finally(() => {
        fileInput.value = '';
      });
  });

  clearBtn.addEventListener('click', () => {
    window.clearTimeout(textTimer);
    textTimer = 0;
    scriptText.value = '';
    importedFileName = '';
    updateFileHint();
    updateCharCount();
    void api.updateSettings({ text: '' }).catch((error) => console.error('[control] clear failed:', error));
  });

  bindRange(visibleLinesEl, (raw) => {
    const value = clampInt(raw, 1, 15);
    setText(visibleLinesOut, String(value));
    focusRowEl.max = String(value);
    const visibleFocus = Math.min(settings?.focusRow ?? 1, value);
    setText(focusRowOut, `${visibleFocus} / ${value}`);
    queueUpdate({ visibleLines: value });
  });

  bindRange(focusRowEl, (raw) => {
    const value = clampInt(raw, 1, settings?.visibleLines ?? 15);
    setText(focusRowOut, `${value} / ${settings?.visibleLines ?? value}`);
    queueUpdate({ focusRow: value });
  });

  bindRange(widthEl, (raw) => {
    const value = clampInt(raw, 200, 3840);
    setText(widthOut, `${value} px`);
    queueUpdate({ width: value });
  });

  bindRange(opacityEl, (raw) => {
    const pct = clampInt(raw, 10, 100);
    setText(opacityOut, `${pct}%`);
    queueUpdate({ opacity: pct / 100 });
  });

  bindRange(fontSizeEl, (raw) => {
    const value = clampInt(raw, 12, 160);
    setText(fontSizeOut, `${value} px`);
    queueUpdate({ fontSize: value });
  });

  bindRange(lineHeightEl, (raw) => {
    const value = clamp(Number.isFinite(raw) ? raw : 1.4, 1, 2.5);
    setText(lineHeightOut, `× ${value.toFixed(2)}`);
    queueUpdate({ lineHeight: value });
  });

  fontPreset.addEventListener('change', () => {
    if (fontPreset.value === 'custom') {
      fontFamilyEl.focus();
      return;
    }
    const preset = FONT_PRESETS.find((item) => item.id === fontPreset.value);
    if (!preset) return;
    fontFamilyEl.value = preset.stack;
    queueUpdate({ fontFamily: preset.stack });
  });

  fontFamilyEl.addEventListener('change', () => {
    const value = fontFamilyEl.value.trim();
    if (!value) {
      if (settings) fontFamilyEl.value = settings.fontFamily;
      return;
    }
    queueUpdate({ fontFamily: value });
  });

  fontFamilyEl.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') fontFamilyEl.blur();
  });

  textColorEl.addEventListener('input', () => {
    setText(textColorOut, textColorEl.value);
    queueUpdate({ textColor: textColorEl.value });
  });

  bindRange(outlineEl, (raw) => {
    const pct = clampInt(raw, 0, 100);
    setText(outlineOut, `${pct}%`);
    queueUpdate({ outlineStrength: pct / 100 });
  });

  scrollModeEl.addEventListener('change', () => {
    void api.updateSettings({ scrollMode: scrollModeEl.value as ScrollMode });
  });

  mirrorEl.addEventListener('change', () => queueUpdate({ mirrorHorizontal: mirrorEl.checked }));
  loopEl.addEventListener('change', () => queueUpdate({ loop: loopEl.checked }));

  bindRange(layerCurrentEl, (raw) => {
    const pct = clampInt(raw, 0, 100);
    setText(layerCurrentOut, `${pct}%`);
    queueUpdate({ currentOpacity: pct / 100 });
  });
  bindRange(layerNextEl, (raw) => {
    const pct = clampInt(raw, 0, 100);
    setText(layerNextOut, `${pct}%`);
    queueUpdate({ nextOpacity: pct / 100 });
  });
  bindRange(layerUpcomingEl, (raw) => {
    const pct = clampInt(raw, 0, 100);
    setText(layerUpcomingOut, `${pct}%`);
    queueUpdate({ upcomingOpacity: pct / 100 });
  });
  bindRange(layerPastEl, (raw) => {
    const pct = clampInt(raw, 0, 100);
    setText(layerPastOut, `${pct}%`);
    queueUpdate({ pastOpacity: pct / 100 });
  });

  speedEl.addEventListener('input', () => applySpeed(Number(speedEl.value), 'range'));
  speedEl.addEventListener('change', () => {
    applySpeed(Number(speedEl.value), 'range');
    speedEl.blur();
  });

  const applySpeedNumber = (): void => {
    const raw = Number(speedNumberEl.value);
    if (speedNumberEl.value.trim() === '' || !Number.isFinite(raw)) {
      if (settings) speedNumberEl.value = String(Math.round(settings.speedCpm));
      return;
    }
    applySpeed(raw, 'number');
  };
  speedNumberEl.addEventListener('change', applySpeedNumber);
  speedNumberEl.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') speedNumberEl.blur();
  });

  localeSelect.addEventListener('change', () => {
    void api.updateSettings({ locale: localeSelect.value as LocaleSetting });
  });
  themeSelect.addEventListener('change', () => {
    void api.updateSettings({ theme: themeSelect.value as ThemeSetting });
  });

  playBtn.addEventListener('click', () => {
    if (!appState) return;
    void api.sendCommand({ type: appState.status.isPlaying ? 'pause' : 'play' });
  });
  prevPageBtn.addEventListener('click', () => {
    void api.sendCommand({ type: 'prevPage' });
  });
  nextPageBtn.addEventListener('click', () => {
    void api.sendCommand({ type: 'nextPage' });
  });
  resetBtn.addEventListener('click', () => {
    void api.sendCommand({ type: 'reset' });
  });
  lockBtn.addEventListener('click', () => {
    void api.setLocked(!(appState?.locked ?? true));
  });
  resetPositionBtn.addEventListener('click', () => {
    void api.resetOverlayPosition().catch((error) => console.error('[control] reset position failed:', error));
  });

  // Progress bar: local preview while dragging, seek throttled per animation frame.
  let pendingSeekFraction: number | null = null;
  let seekRaf = 0;

  const sendPendingSeek = (): void => {
    if (seekRaf) {
      cancelAnimationFrame(seekRaf);
      seekRaf = 0;
    }
    if (pendingSeekFraction === null) return;
    const maxScroll = appState?.status.maxScroll ?? 0;
    const position = pendingSeekFraction * maxScroll;
    pendingSeekFraction = null;
    void api.sendCommand({ type: 'seek', position });
  };

  progressEl.addEventListener('pointerdown', () => {
    draggingProgress = true;
  });
  progressEl.addEventListener('input', () => {
    draggingProgress = true;
    const fraction = clamp(Number(progressEl.value) / 1000, 0, 1);
    pendingSeekFraction = fraction;
    updateProgressPreview(fraction);
    if (seekRaf) return;
    seekRaf = requestAnimationFrame(() => {
      seekRaf = 0;
      if (pendingSeekFraction === null) return;
      const maxScroll = appState?.status.maxScroll ?? 0;
      const position = pendingSeekFraction * maxScroll;
      pendingSeekFraction = null;
      void api.sendCommand({ type: 'seek', position });
    });
  });
  progressEl.addEventListener('change', () => {
    const fraction = clamp(Number(progressEl.value) / 1000, 0, 1);
    pendingSeekFraction = fraction;
    sendPendingSeek();
    draggingProgress = false;
  });
  window.addEventListener('pointerup', () => {
    if (!draggingProgress) return;
    sendPendingSeek();
    draggingProgress = false;
  });

  darkMedia.addEventListener('change', applyTheme);
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

async function init(): Promise<void> {
  locale = resolveSystemLocale(navigator.language || 'en');
  populateFontPresetOptions();
  applyStaticTranslations();
  bindEvents();

  api.onSettings((next) => {
    settings = next;
    syncForm();
    if (appState) syncState(appState);
  });
  api.onState((state) => syncState(state));

  try {
    const [initialSettings, initialState] = await Promise.all([api.getSettings(), api.getState()]);
    settings = initialSettings;
    appState = initialState;
    locale = initialState.meta.locale;
    applyStaticTranslations();
    syncForm(true);
    syncState(initialState);
  } catch (error) {
    console.error('[control] failed to initialise:', error);
  }
}

void init();
