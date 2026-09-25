import type { INotificationScheduler, NotificationItem } from '@blocko/pal';

export interface WindowsSchedulerIPC {
  invoke(cmd: string, args?: Record<string, unknown>): Promise<unknown>;
}

export class TauriNotificationAdapter implements INotificationScheduler {
  private pending: Map<string, NotificationItem> = new Map();
  private timers: Map<string, number> = new Map();
  private ipc: WindowsSchedulerIPC;

  constructor(ipc?: WindowsSchedulerIPC) {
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

  async schedule(notification: NotificationItem): Promise<void> {
    await this.cancel(notification.id);
    this.pending.set(notification.id, notification);

    const now = Date.now();
    const delay = Math.max(0, notification.triggerTimestamp - now);

    // 1. In-process timer for runtime execution
    const timerId = (typeof window !== 'undefined' ? window.setTimeout : setTimeout)(() => {
      this.triggerToast(notification);
      this.cancel(notification.id);
    }, delay) as unknown as number;

    this.timers.set(notification.id, timerId);

    // 2. Register zero-background Windows Task Scheduler task via Rust IPC
    const triggerIso = new Date(notification.triggerTimestamp).toISOString();
    await this.ipc.invoke('register_scheduled_task', {
      eventId: notification.id,
      triggerTime: triggerIso
    });
  }

  async batchSchedule(notifications: NotificationItem[]): Promise<void> {
    for (const notif of notifications) {
      await this.schedule(notif);
    }
  }

  async cancel(id: string): Promise<void> {
    const timer = this.timers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(id);
    }
    this.pending.delete(id);
    await this.ipc.invoke('cancel_scheduled_task', { eventId: id });
  }

  async cancelAll(): Promise<void> {
    for (const id of Array.from(this.pending.keys())) {
      await this.cancel(id);
    }
  }

  async getPending(): Promise<NotificationItem[]> {
    return Array.from(this.pending.values());
  }

  private triggerToast(notification: NotificationItem): void {
    // Calls WinRT Toast via Tauri IPC
    this.ipc.invoke('show_native_toast', {
      title: notification.title,
      body: notification.body,
      sound: notification.sound,
      eventId: notification.id
    }).catch(() => {
      // Graceful fallback to HTML5 Notification in WebView2
      if (typeof window !== 'undefined' && 'Notification' in window) {
        if (Notification.permission === 'granted') {
          try {
            new Notification(notification.title, { body: notification.body });
          } catch {
            // Ignore notification construction errors in untrusted contexts
          }
        } else if (Notification.permission !== 'denied') {
          Notification.requestPermission().then((perm) => {
            if (perm === 'granted') {
              try {
                new Notification(notification.title, { body: notification.body });
              } catch {
                // Ignore
              }
            }
          });
        }
      }
    });
  }
}
