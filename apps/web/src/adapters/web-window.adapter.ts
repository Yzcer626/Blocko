import type { IWindowService, WindowMode } from '@blocko/pal';

export class WebWindowAdapter implements IWindowService {
  private currentMode: WindowMode = 'standard';
  private originalTitle: string = typeof document !== 'undefined' ? document.title : '时块 - Blocko';

  async setMode(mode: WindowMode): Promise<void> {
    this.currentMode = mode;
    if (typeof document !== 'undefined') {
      document.body.setAttribute('data-window-mode', mode);
      if (mode === 'mini-widget') {
        document.body.classList.add('mini-widget-layout');
      } else {
        document.body.classList.remove('mini-widget-layout');
      }
    }
  }

  async setAlwaysOnTop(_alwaysOnTop: boolean): Promise<void> {
    // Browser tabs cannot natively set OS-level always-on-top, gracefully no-op
  }

  async minimize(): Promise<void> {
    // Browser tabs cannot minimize themselves via JS
  }

  async close(): Promise<void> {
    if (typeof window !== 'undefined') {
      window.close();
    }
  }

  async isVisible(): Promise<boolean> {
    if (typeof document === 'undefined') return true;
    return document.visibilityState === 'visible';
  }

  setTitle(title: string): void {
    if (typeof document !== 'undefined') {
      document.title = title ? `${title} · 时块` : this.originalTitle;
    }
  }
}
