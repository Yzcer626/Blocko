import { Capacitor, registerPlugin } from '@capacitor/core';
import type { NotificationItem } from '@blocko/pal';
import { MobileSlidingWindowScheduler, type MobilePlatformBridge } from '../adapters/mobile-sliding-scheduler';

interface BlockoAlarmPlugin {
  scheduleExactAlarm(options: { id: string; title: string; body: string; triggerTimestamp: number }): Promise<void>;
  cancelAlarm(options: { id: string }): Promise<void>;
  checkNotificationPermission(): Promise<{ granted: boolean }>;
  requestNotificationPermission(): Promise<{ granted: boolean; needsSettings?: boolean }>;
  openNotificationSettings(): Promise<void>;
  requestIgnoreBatteryOptimizations(): Promise<void>;
}

export const BlockoAlarm = registerPlugin<BlockoAlarmPlugin>('BlockoAlarm');

export async function ensureNotificationPermission(interactive = false): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const res = await BlockoAlarm.requestNotificationPermission();
    if (res.granted) {
      return true;
    }
    if (interactive || res.needsSettings) {
      const confirmOpen = confirm(
        '【日程提醒提示】\n检测到系统未开启时块的通知权限，到期将无法弹出系统通知。\n\n是否立即前往系统设置开启通知？'
      );
      if (confirmOpen) {
        await BlockoAlarm.openNotificationSettings();
      }
    }
    return false;
  } catch (err) {
    console.warn('[BlockoAlarm] ensureNotificationPermission failed:', err);
    return false;
  }
}

export async function initNotificationSystem(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await BlockoAlarm.checkNotificationPermission();
    await BlockoAlarm.requestIgnoreBatteryOptimizations().catch(() => {});
  } catch (err) {
    console.warn('[BlockoAlarm] init failed:', err);
  }
}

const nativeBridge: MobilePlatformBridge = {
  async scheduleNative(item: NotificationItem): Promise<void> {
    console.log('[services.ts] scheduleNative called:', item.id, item.title, new Date(item.triggerTimestamp).toLocaleString());
    if (Capacitor.isNativePlatform()) {
      try {
        await BlockoAlarm.scheduleExactAlarm({
          id: item.id,
          title: item.title,
          body: item.body,
          triggerTimestamp: item.triggerTimestamp
        });
        console.log('[services.ts] BlockoAlarm.scheduleExactAlarm resolved for:', item.id);
      } catch (err) {
        console.warn('[BlockoAlarm] schedule failed:', err);
      }
    }
  },

  async cancelNative(id: string): Promise<void> {
    if (Capacitor.isNativePlatform()) {
      try {
        await BlockoAlarm.cancelAlarm({ id });
      } catch {
        // Ignore
      }
    }
  },

  async cancelAllNative(): Promise<void> {
    // Cancelled per item
  }
};

export const mobileScheduler = new MobileSlidingWindowScheduler(nativeBridge);

export function syncAllEventsToScheduler(events: { id: string; title: string; start_timestamp: number; is_deleted?: number; reminders?: { minutes_before: number }[] }[]) {
  const now = Date.now();
  for (const evt of events) {
    if (evt.is_deleted) continue;
    if (evt.reminders && evt.reminders.length > 0) {
      for (const r of evt.reminders) {
        let triggerTime = evt.start_timestamp - r.minutes_before * 60 * 1000;
        // 如果提前提醒时刻已落在过去，但事件本身还在未来，自动以事件开始时间触发，确保不错过提醒
        if (triggerTime <= now && evt.start_timestamp > now) {
          triggerTime = evt.start_timestamp;
        }
        if (triggerTime > now) {
          mobileScheduler.schedule({
            id: `remind-${evt.id}-${r.minutes_before}`,
            title: `日程提醒: ${evt.title}`,
            body: triggerTime === evt.start_timestamp
              ? '您的日程时间已到'
              : `即将于 ${new Date(evt.start_timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} 开始`,
            triggerTimestamp: triggerTime
          }).catch(() => {});
        }
      }
    }
  }
}
