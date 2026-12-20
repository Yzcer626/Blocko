import type { INotificationScheduler, NotificationItem } from '@blocko/pal';

export interface WindowsSchedulerIPC {
  invoke(cmd: string, args?: Record<string, unknown>): Promise<unknown>;
}

export class TauriNotificationAdapter implements INotificationScheduler {
  private pending: Map<string, NotificationItem> = new Map();
  private updates: Promise<void> = Promise.resolve();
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

  private queue(update: () => Promise<void>): Promise<void> {
    const result = this.updates.then(update);
    this.updates = result.catch(() => {});
    return result;
  }

  schedule(notification: NotificationItem): Promise<void> {
    return this.queue(async () => {
      await this.ipc.invoke('register_scheduled_task', { notification });
      this.pending.set(notification.id, notification);
    });
  }

  async batchSchedule(notifications: NotificationItem[]): Promise<void> {
    for (const notification of notifications) await this.schedule(notification);
  }

  cancel(id: string): Promise<void> {
    return this.queue(async () => {
      await this.ipc.invoke('cancel_scheduled_task', { eventId: id });
      this.pending.delete(id);
    });
  }

  cancelAll(): Promise<void> {
    return this.queue(async () => {
      await this.ipc.invoke('clear_scheduled_reminders');
      this.pending.clear();
    });
  }

  async getPending(): Promise<NotificationItem[]> {
    await this.updates;
    return Array.from(this.pending.values()).filter(item => item.triggerTimestamp > Date.now());
  }
}
