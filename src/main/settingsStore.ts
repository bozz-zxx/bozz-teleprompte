import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DEFAULT_SETTINGS } from '../shared/defaults.js';
import { parseSettings } from '../shared/settings.js';
import type { Settings } from '../shared/types.js';

/**
 * Tiny JSON-backed settings store in Electron's userData directory.
 * Writes are debounced and atomic (write temp file + rename).
 */
export class SettingsStore {
  readonly filePath: string;
  private settings: Settings;
  private saveTimer: NodeJS.Timeout | null = null;

  constructor(userDataDir: string) {
    this.filePath = path.join(userDataDir, 'settings.json');
    this.settings = this.load();
  }

  private load(): Settings {
    try {
      if (!existsSync(this.filePath)) return parseSettings(undefined);
      const raw = readFileSync(this.filePath, 'utf8');
      return parseSettings(JSON.parse(raw) as unknown);
    } catch (error) {
      console.warn('[settings] failed to load, using defaults:', error);
      return parseSettings(undefined);
    }
  }

  get(): Settings {
    return this.settings;
  }

  getDefaults(): Settings {
    return parseSettings(DEFAULT_SETTINGS);
  }

  set(next: Settings): void {
    this.settings = next;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.flush();
    }, 120);
    this.saveTimer.unref?.();
  }

  flush(): void {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    try {
      mkdirSync(path.dirname(this.filePath), { recursive: true });
      const tmpPath = `${this.filePath}.tmp`;
      writeFileSync(tmpPath, `${JSON.stringify(this.settings, null, 2)}\n`, 'utf8');
      renameSync(tmpPath, this.filePath);
    } catch (error) {
      console.error('[settings] failed to save:', error);
    }
  }
}
