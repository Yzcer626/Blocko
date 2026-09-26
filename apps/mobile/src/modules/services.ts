import { Capacitor, registerPlugin } from '@capacitor/core';
import type { NotificationItem } from '@blocko/pal';
import { MobileSlidingWindowScheduler, type MobilePlatformBridge } from '../adapters/mobile-sliding-scheduler';

export interface DeviceBrandInfo {
  manufacturer: string;
  brand: string;
  model: string;
  sdkVersion: number;
  displayName: string;
  guideText: string;
  hasSpecificSetting: boolean;
}

export interface PermissionDiagnostics {
  notificationsEnabled: boolean;
  batteryOptimizationsIgnored: boolean;
  canScheduleExactAlarms: boolean;
  pendingAlarmsCount: number;
  manufacturer: string;
  brand: string;
  model: string;
}

interface BlockoAlarmPlugin {
  scheduleExactAlarm(options: { id: string; title: string; body: string; triggerTimestamp: number }): Promise<void>;
  cancelAlarm(options: { id: string }): Promise<void>;
  checkNotificationPermission(): Promise<{ granted: boolean }>;
  requestNotificationPermission(): Promise<{ granted: boolean; needsSettings?: boolean }>;
  openNotificationSettings(): Promise<void>;
  checkBatteryOptimization(): Promise<{ isIgnored: boolean }>;
  requestIgnoreBatteryOptimizations(): Promise<void>;
  getDeviceBrandInfo(): Promise<DeviceBrandInfo>;
  openAutoStartSetting(): Promise<{ success: boolean }>;
  getPermissionDiagnostics(): Promise<PermissionDiagnostics>;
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

export async function checkBatteryOptimizationStatus(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const res = await BlockoAlarm.checkBatteryOptimization();
    return res.isIgnored;
  } catch {
    return true;
  }
}

export async function requestBatteryOptimizationExemption(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await BlockoAlarm.requestIgnoreBatteryOptimizations();
  } catch (err) {
    console.warn('[BlockoAlarm] requestIgnoreBatteryOptimizations failed:', err);
  }
}

export async function getDeviceBrandInfo(): Promise<DeviceBrandInfo> {
  if (!Capacitor.isNativePlatform()) {
    return {
      manufacturer: 'Web',
      brand: 'Browser',
      model: 'Standard',
      sdkVersion: 0,
      displayName: '桌面或网页端',
      guideText: '当前为浏览器或桌面环境，无需配置安卓专属后台白名单。',
      hasSpecificSetting: false
    };
  }
  try {
    return await BlockoAlarm.getDeviceBrandInfo();
  } catch (err) {
    return {
      manufacturer: 'Android',
      brand: 'Android',
      model: 'Device',
      sdkVersion: 0,
      displayName: '通用安卓设备',
      guideText: '请在系统设置中允许【时块】自启动并开启通知权限。',
      hasSpecificSetting: false
    };
  }
}

export async function openAutoStartSetting(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const res = await BlockoAlarm.openAutoStartSetting();
    return res.success;
  } catch {
    return false;
  }
}

export async function getPermissionDiagnostics(): Promise<PermissionDiagnostics> {
  if (!Capacitor.isNativePlatform()) {
    return {
      notificationsEnabled: 'Notification' in window && Notification.permission === 'granted',
      batteryOptimizationsIgnored: true,
      canScheduleExactAlarms: true,
      pendingAlarmsCount: 0,
      manufacturer: 'Web',
      brand: 'Browser',
      model: 'Desktop/Web'
    };
  }
  try {
    return await BlockoAlarm.getPermissionDiagnostics();
  } catch (err) {
    return {
      notificationsEnabled: false,
      batteryOptimizationsIgnored: false,
      canScheduleExactAlarms: false,
      pendingAlarmsCount: 0,
      manufacturer: 'Android',
      brand: 'Android',
      model: 'Unknown'
    };
  }
}

/**
 * 场景化按需触发（Just-in-Time）：
 * 不在初次启动时强行索权，仅在用户首次创建日程或设置提醒时检测电池白名单与自启动保护
 */
export async function checkAndPromptRemindersExemptionIfNeeded(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  const HAS_PROMPTED_EXEMPTION_KEY = 'blocko_prompted_battery_exemption';
  if (localStorage.getItem(HAS_PROMPTED_EXEMPTION_KEY) === '1') {
    return;
  }

  try {
    const isIgnored = await checkBatteryOptimizationStatus();
    if (!isIgnored) {
      localStorage.setItem(HAS_PROMPTED_EXEMPTION_KEY, '1');
      const confirmExemption = confirm(
        '【日程到期必达保障】\n为了确保在应用划掉关闭、锁屏待机或极度省电状态下依然能够准时唤醒硬件响铃提醒，建议允许忽略系统电池优化。\n\n是否立即一键开启？'
      );
      if (confirmExemption) {
        await requestBatteryOptimizationExemption();
      }
    }
  } catch (err) {
    console.warn('[BlockoAlarm] checkAndPromptRemindersExemptionIfNeeded failed:', err);
  }
}

export async function initNotificationSystem(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await BlockoAlarm.checkNotificationPermission();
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
