import type { INotificationScheduler, NotificationItem } from '@blocko/pal';

export interface MobilePlatformBridge {
  scheduleNative(item: NotificationItem): Promise<void>;
  cancelNative(id: string): Promise<void>;
  cancelAllNative(): Promise<void>;
}

/**
 * MobileSlidingWindowScheduler
 * Cross-platform TypeScript implementation of the 64-slot sliding window algorithm:
 * - Sorts future events chronologically
 * - Limits registration to MAX_WINDOW_SLOTS (60 slots)
 * - Leaves 4 slots reserved for immediate dynamic alarms
 */
export class MobileSlidingWindowScheduler implements INotificationScheduler {
  public static readonly MAX_SLOTS = 60;
  public static readonly RESERVED_SLOTS = 4;

  private allEvents: Map<string, NotificationItem> = new Map();
  private activeWindow: Map<string, NotificationItem> = new Map();
  private bridge: MobilePlatformBridge;

  constructor(bridge?: MobilePlatformBridge) {
    this.bridge = bridge || {
      scheduleNative: async () => {},
      cancelNative: async () => {},
      cancelAllNative: async () => {}
    };
  }

  async schedule(notification: NotificationItem): Promise<void> {
    this.allEvents.set(notification.id, notification);
    await this.rebalance();
  }

  async batchSchedule(notifications: NotificationItem[]): Promise<void> {
    for (const notif of notifications) {
      this.allEvents.set(notif.id, notif);
    }
    await this.rebalance();
  }

  async cancel(id: string): Promise<void> {
    this.allEvents.delete(id);
    if (this.activeWindow.has(id)) {
      this.activeWindow.delete(id);
      await this.bridge.cancelNative(id);
      await this.rebalance();
    }
  }

  async cancelAll(): Promise<void> {
    this.allEvents.clear();
    this.activeWindow.clear();
    await this.bridge.cancelAllNative();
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
  async rebalance(now: number = Date.now()): Promise<number> {
    const upcoming = Array.from(this.allEvents.values())
      .filter(item => item.triggerTimestamp > now)
      .sort((a, b) => a.triggerTimestamp - b.triggerTimestamp);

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
      if (!this.activeWindow.has(id)) {
        await this.bridge.scheduleNative(item);
      }
    }

    this.activeWindow = targetMap;
    return this.activeWindow.size;
  }
}
