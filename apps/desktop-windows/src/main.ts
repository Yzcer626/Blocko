import { TauriWindowAdapter } from './adapters/tauri-window.adapter';
import { TauriNotificationAdapter } from './adapters/tauri-notify.adapter';

export const windowAdapter = new TauriWindowAdapter();
export const notificationAdapter = new TauriNotificationAdapter();

// Setup global hotkey (Win+Alt+C) listener if available
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    // Win (meta) + Alt + C
    if ((e.metaKey || e.ctrlKey) && e.altKey && e.code === 'KeyC') {
      e.preventDefault();
      // Quick add bar shortcut triggered
      console.log('[Desktop] Quick capture hotkey triggered');
    }
  });
}
