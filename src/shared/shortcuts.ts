import type { ShortcutId } from './types.js';

export interface ShortcutDefinition {
  id: ShortcutId;
  accelerator: string;
  /** When true, register globally only while scrollMode === 'page'. */
  pageModeOnly?: boolean;
}

export const SHORTCUTS: readonly ShortcutDefinition[] = [
  { id: 'togglePlay', accelerator: 'CommandOrControl+Alt+Space' },
  { id: 'speedUp', accelerator: 'CommandOrControl+Alt+Up' },
  { id: 'speedDown', accelerator: 'CommandOrControl+Alt+Down' },
  { id: 'reset', accelerator: 'CommandOrControl+Alt+R' },
  { id: 'toggleOverlay', accelerator: 'CommandOrControl+Alt+H' },
  { id: 'toggleLock', accelerator: 'CommandOrControl+Alt+L' },
  { id: 'nextPage', accelerator: 'CommandOrControl+Down', pageModeOnly: true },
  { id: 'prevPage', accelerator: 'CommandOrControl+Up', pageModeOnly: true },
];

/** Human friendly rendering of an Electron accelerator for display in the UI. */
export function formatAccelerator(accelerator: string, platform: string): string {
  const mod = platform === 'darwin' ? 'Cmd' : 'Ctrl';
  return accelerator.replace(/CommandOrControl/g, mod).replace(/\+/g, ' + ');
}
