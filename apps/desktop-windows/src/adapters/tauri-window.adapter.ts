import type { IWindowService, WindowMode } from '@blocko/pal';

export const TAURI_DESKTOP_EVENTS = {
  WINDOW_MODE_CHANGED: 'blocko://window-mode-changed',
  WINDOW_MINIMIZED_TO_TRAY: 'blocko://window-minimized-to-tray',
  WINDOW_CLOSED: 'blocko://window-closed',
  TRAY_TODAY: 'blocko://tray-today',
  TRAY_NEW: 'blocko://tray-new',
  QUICK_CAPTURE: 'blocko://quick-capture'
} as const;

export interface TauriWindowIPC {
  invoke(cmd: string, args?: Record<string, unknown>): Promise<unknown>;
}

export class TauriWindowAdapter implements IWindowService {
  private currentMode: WindowMode = 'standard';
  private isAlwaysOnTopState: boolean = false;
  private isVisibleState: boolean = true;
  private ipc: TauriWindowIPC;

  constructor(ipc?: TauriWindowIPC) {
    this.ipc = ipc || {
      invoke: async (cmd: string, args?: Record<string, unknown>) => {
        if (typeof window !== 'undefined') {
          const tauriWin = window as unknown as { __TAURI_INTERNALS__?: { invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> } };
          if (tauriWin.__TAURI_INTERNALS__) {
            return tauriWin.__TAURI_INTERNALS__.invoke(cmd, args);
          }
        }
        return Promise.resolve();
      }
    };
  }

  async setMode(mode: WindowMode): Promise<void> {
    this.currentMode = mode;
    this.isVisibleState = true;
    await this.ipc.invoke('switch_window_mode', { mode });
    if (typeof document !== 'undefined') {
      document.body.setAttribute('data-window-mode', mode);
    }
  }

  async setAlwaysOnTop(alwaysOnTop: boolean): Promise<void> {
    this.isAlwaysOnTopState = alwaysOnTop;
    await this.ipc.invoke('set_always_on_top', { alwaysOnTop });
  }

  async minimize(): Promise<void> {
    this.isVisibleState = false;
    await this.ipc.invoke('minimize_to_tray');
  }

  async close(): Promise<void> {
    this.isVisibleState = false;
    await this.ipc.invoke('close_window');
  }

  async isVisible(): Promise<boolean> {
    return this.isVisibleState;
  }

  getMode(): WindowMode {
    return this.currentMode;
  }

  isAlwaysOnTop(): boolean {
    return this.isAlwaysOnTopState;
  }
}
