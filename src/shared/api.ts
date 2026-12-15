import type { AppState, OverlayStatus, PlaybackCommand, Settings } from './types.js';

export interface TeleprompterApi {
  getSettings(): Promise<Settings>;
  updateSettings(partial: Partial<Settings>): Promise<Settings>;
  getState(): Promise<AppState>;
  onSettings(callback: (settings: Settings) => void): () => void;
  onState(callback: (state: AppState) => void): () => void;
  onCommand(callback: (command: PlaybackCommand) => void): () => void;
  sendCommand(command: PlaybackCommand): Promise<void>;
  setLocked(locked: boolean): Promise<void>;
  setOverlayWidth(width: number): Promise<Settings>;
  moveOverlay(x: number, y: number): Promise<void>;
  commitOverlayPosition(x: number, y: number): Promise<void>;
  setOverlayInteractive(interactive: boolean): Promise<void>;
  resetOverlayPosition(): Promise<void>;
  reportOverlayStatus(status: OverlayStatus): void;
}

declare global {
  interface Window {
    teleprompter: TeleprompterApi;
  }
}

export {};
