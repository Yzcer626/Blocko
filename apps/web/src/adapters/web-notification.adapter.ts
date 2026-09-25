import type { INotificationScheduler, NotificationItem } from '@blocko/pal';

export interface WebNotificationConfig {
  enableAudio?: boolean;
  onInAppBanner?: (notification: NotificationItem) => void;
}

export class WebNotificationAdapter implements INotificationScheduler {
  private pendingList: NotificationItem[] = [];
  private timers: Map<string, number> = new Map();
  private config: WebNotificationConfig;

  constructor(config: WebNotificationConfig = {}) {
    this.config = {
      enableAudio: true,
      ...config
    };
  }

  /**
   * Request system Notification permission
   */
  async requestPermission(): Promise<NotificationPermission> {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'denied';
    }
    return await Notification.requestPermission();
  }

  /**
   * Schedule a single notification
   */
  async schedule(notification: NotificationItem): Promise<void> {
    await this.cancel(notification.id);
    this.pendingList.push(notification);

    const now = Date.now();
    const delay = Math.max(0, notification.triggerTimestamp - now);

    const timerId = (typeof window !== 'undefined' ? window.setTimeout : setTimeout)(() => {
      this.triggerNotification(notification);
      this.cancel(notification.id);
    }, delay) as unknown as number;

    this.timers.set(notification.id, timerId);
  }

  /**
   * Batch schedule notifications
   */
  async batchSchedule(notifications: NotificationItem[]): Promise<void> {
    for (const notif of notifications) {
      await this.schedule(notif);
    }
  }

  /**
   * Cancel a notification
   */
  async cancel(id: string): Promise<void> {
    const timer = this.timers.get(id);
    if (timer) {
      clearTimeout(timer);
      this.timers.delete(id);
    }
    this.pendingList = this.pendingList.filter(n => n.id !== id);
  }

  /**
   * Cancel all notifications
   */
  async cancelAll(): Promise<void> {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.pendingList = [];
  }

  /**
   * Get pending notifications
   */
  async getPending(): Promise<NotificationItem[]> {
    return [...this.pendingList];
  }

  /**
   * Trigger the notification: Prioritizes OS System Notification, with in-app banner as graceful fallback
   */
  private triggerNotification(item: NotificationItem): void {
    let systemNotified = false;

    // 1. Prioritize OS / Browser System Notification API (Windows Action Center / System Toast)
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'granted') {
        try {
          new Notification(item.title, {
            body: item.body,
            icon: '/logo.png',
            tag: item.id
          });
          systemNotified = true;
        } catch (e) {
          console.warn('[WebNotification] System Notification dispatch failed:', e);
        }
      } else if (Notification.permission === 'default') {
        Notification.requestPermission().then((perm) => {
          if (perm === 'granted') {
            try {
              new Notification(item.title, {
                body: item.body,
                icon: '/logo.png',
                tag: item.id
              });
            } catch {}
          }
        });
      }
    }

    // 2. Play gentle Web Audio chime if enabled
    if (this.config.enableAudio) {
      this.playGentleChime();
    }

    // 3. Fallback to in-app banner ONLY if system notification is unavailable or unsupported
    if (!systemNotified && this.config.onInAppBanner) {
      this.config.onInAppBanner(item);
    }
  }

  /**
   * Play a pleasant non-blocking dual-tone chime using Web Audio API
   */
  private playGentleChime(): void {
    if (typeof window === 'undefined') return;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();

      const playTone = (freq: number, startTime: number, duration: number) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, startTime);

        gain.gain.setValueAtTime(0.0001, startTime);
        gain.gain.exponentialRampToValueAtTime(0.2, startTime + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start(startTime);
        osc.stop(startTime + duration);
      };

      const now = ctx.currentTime;
      playTone(587.33, now, 0.4);        // D5
      playTone(880.00, now + 0.15, 0.6); // A5
    } catch {
      // Audio context might be restricted before user gesture
    }
  }
}
