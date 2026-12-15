import { contextBridge, ipcRenderer } from 'electron';
import type { TeleprompterApi } from '../shared/api.js';
import type { AppState, OverlayStatus, PlaybackCommand, Settings } from '../shared/types.js';

function subscribe<T>(channel: string, callback: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T): void => {
    callback(payload);
  };
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const api: TeleprompterApi = {
  getSettings: () => ipcRenderer.invoke('settings:get') as Promise<Settings>,
  updateSettings: (partial) => ipcRenderer.invoke('settings:update', partial) as Promise<Settings>,
  getState: () => ipcRenderer.invoke('state:get') as Promise<AppState>,
  onSettings: (callback) => subscribe<Settings>('settings:changed', callback),
  onState: (callback) => subscribe<AppState>('state:changed', callback),
  onCommand: (callback) => subscribe<PlaybackCommand>('overlay:command', callback),
  sendCommand: (command: PlaybackCommand) => ipcRenderer.invoke('playback:command', command) as Promise<void>,
  setLocked: (locked: boolean) => ipcRenderer.invoke('overlay:set-locked', locked) as Promise<void>,
  setOverlayWidth: (width: number) => ipcRenderer.invoke('overlay:set-width', width) as Promise<Settings>,
  moveOverlay: (x: number, y: number) => ipcRenderer.invoke('overlay:move', x, y) as Promise<void>,
  commitOverlayPosition: (x: number, y: number) =>
    ipcRenderer.invoke('overlay:move-end', x, y) as Promise<void>,
  setOverlayInteractive: (interactive: boolean) =>
    ipcRenderer.invoke('overlay:set-interactive', interactive) as Promise<void>,
  resetOverlayPosition: () => ipcRenderer.invoke('overlay:reset-position') as Promise<void>,
  reportOverlayStatus: (status: OverlayStatus) => {
    ipcRenderer.send('overlay:status', status);
  },
};

contextBridge.exposeInMainWorld('teleprompter', api);
