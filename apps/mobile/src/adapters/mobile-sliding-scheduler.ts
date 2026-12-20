import type { INotificationScheduler, NotificationItem } from '@blocko/pal';

export interface MobilePlatformBridge {
  scheduleNative(item: NotificationItem): Promise<void>;
  cancelNative(id: string): Promise<void>;
  cancelAllNative(): Promise<void>;
}

export interface NativeAlarmQueue {
  // Android persists the entire batch and advances its own wakeup window without JS.
  syncNative(items: NotificationItem[], cancelled: string[], replace: boolean): Promise<void>;
}

/**
 * MobileSlidingWindowScheduler
 * Native queues own their rolling window. For individual system requests (iOS):
 * - Sorts future events chronologically
 * - Limits registration to MAX_WINDOW_SLOTS (60 slots)
 * - Leaves 4 slots reserved for immediate dynamic alarms
 */
export class MobileSlidingWindowScheduler implements INotificationScheduler {
  public static readonly MAX_SLOTS = 60;
  public static readonly RESERVED_SLOTS = 4;

  private allEvents: Map<string, NotificationItem> = new Map();
  private activeWindow: Map<string, NotificationItem> = new Map();
  private bridge: MobilePlatformBridge | NativeAlarmQueue;
  private pendingUpdate: Promise<unknown> = Promise.resolve();

  constructor(bridge?: MobilePlatformBridge | NativeAlarmQueue) {
    this.bridge = bridge || {
      scheduleNative: async () => {},
      cancelNative: async () => {},
      cancelAllNative: async () => {}
    };
  }

  get hasNativeQueue(): boolean {
    return 'syncNative' in this.bridge;
  }

  private enqueue<T>(update: () => Promise<T>): Promise<T> {
    const next = this.pendingUpdate.then(update);
    this.pendingUpdate = next.catch(() => {});
    return next;
  }

  schedule(notification: NotificationItem): Promise<void> {
    return this.batchSchedule([notification]);
  }

  batchSchedule(notifications: NotificationItem[]): Promise<void> {
    return this.applyChanges(notifications, [], false);
  }

  restore(notifications: NotificationItem[], inactiveIds: string[]): Promise<void> {
    return this.applyChanges(notifications, inactiveIds, true);
  }

  private applyChanges(notifications: NotificationItem[], inactiveIds: string[], replace: boolean): Promise<void> {
    return this.enqueue(async () => {
      if ('syncNative' in this.bridge) {
        // A foreground/manual refresh must repair missing OS alarms even if our cache is unchanged.
        await this.bridge.syncNative(notifications, replace ? [] : inactiveIds, replace);
      } else {
        // On cold launch the OS can remember an alarm that is absent from the JS window.
        for (const id of new Set(inactiveIds)) {
          await this.bridge.cancelNative(id);
          this.activeWindow.delete(id);
        }
      }
      if (replace) {
        this.allEvents.clear();
      } else {
        for (const id of inactiveIds) this.allEvents.delete(id);
      }
      for (const notification of notifications) this.allEvents.set(notification.id, notification);
      await this.updateWindow(Date.now());
    });
  }

  cancel(id: string): Promise<void> {
    return this.applyChanges([], [id], false);
  }

  cancelAll(): Promise<void> {
    return this.enqueue(async () => {
      if ('syncNative' in this.bridge) {
        await this.bridge.syncNative([], [], true);
      } else {
        for (const id of this.activeWindow.keys()) await this.bridge.cancelNative(id);
        await this.bridge.cancelAllNative();
      }
      this.allEvents.clear();
      this.activeWindow.clear();
    });
  }

  async getPending(): Promise<NotificationItem[]> {
    return Array.from(this.activeWindow.values());
  }

  getAllRegistered(): NotificationItem[] {
    return Array.from(this.allEvents.values());
  }

  /**
   * Rebalance sliding window:
   * 1. Filter upcoming items
   * 2. Sort chronologically
   * 3. Select top 60 items
   * 4. Sync with native system bridge
   */
  rebalance(now: number = Date.now()): Promise<number> {
    return this.enqueue(() => this.updateWindow(now));
  }

  private async updateWindow(now: number): Promise<number> {
    for (const item of this.allEvents.values()) {
      if (item.triggerTimestamp > now || !Array.isArray(item.extra?.following)) continue;
      const remaining = item.extra.following.filter(slot => slot.triggerTimestamp > now);
      if (remaining.length) {
        const [next, ...following] = remaining;
        this.allEvents.set(item.id, { ...item, ...next, extra: { following } });
      }
    }
    const upcoming = Array.from(this.allEvents.values())
      .filter(item => item.triggerTimestamp > now)
      .sort((a, b) => a.triggerTimestamp - b.triggerTimestamp);

    if ('syncNative' in this.bridge) {
      this.activeWindow = new Map(upcoming.map(item => [item.id, item]));
      return this.activeWindow.size;
    }

    const targetItems = upcoming.slice(0, MobileSlidingWindowScheduler.MAX_SLOTS);
    const targetMap = new Map<string, NotificationItem>();
    for (const item of targetItems) {
      targetMap.set(item.id, item);
    }

    // Unregister items no longer in top 60
    for (const id of this.activeWindow.keys()) {
      if (!targetMap.has(id)) {
        await this.bridge.cancelNative(id);
      }
    }

    // Register new items in top 60
    for (const [id, item] of targetMap.entries()) {
      const previous = this.activeWindow.get(id);
      if (!previous || previous.triggerTimestamp !== item.triggerTimestamp || previous.title !== item.title || previous.body !== item.body ||
          JSON.stringify(previous.extra?.following) !== JSON.stringify(item.extra?.following)) {
        await this.bridge.scheduleNative(item);
      }
    }

    this.activeWindow = targetMap;
    return this.activeWindow.size;
  }
}
