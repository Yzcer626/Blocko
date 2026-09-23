import { TauriWindowAdapter } from '../adapters/tauri-window.adapter';
import { TauriNotificationAdapter } from '../adapters/tauri-notify.adapter';

export const windowAdapter = new TauriWindowAdapter();
export const notificationAdapter = new TauriNotificationAdapter();
