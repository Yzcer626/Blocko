import type { CalendarEvent } from '@blocko/core';
import { nextConfiguredReminder } from './reminder-time';
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { NotificationItem } from '@blocko/pal';
import { MobileSlidingWindowScheduler, type NativeAlarmQueue } from '../adapters/mobile-sliding-scheduler';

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
  backgroundRestricted?: boolean;
  canScheduleExactAlarms: boolean;
  pendingAlarmsCount: number;
  manufacturer: string;
  brand: string;
  model: string;
}

interface BlockoAlarmPlugin {
  addListener(name: 'reminderOpened', handler: (target: { reminderId: string; triggerTimestamp: number }) => void): Promise<PluginListenerHandle>;
  syncAlarms(options: {
    alarms: Array<{ id: string; title: string; body: string; triggerTimestamp: number; following?: unknown[] | undefined }>;
    cancelled: string[];
    replace: boolean;
  }): Promise<void>;
  openExactAlarmSettings(): Promise<void>;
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

export function onReminderOpened(handler: (target: { reminderId: string; triggerTimestamp: number }) => void): void {
  if (Capacitor.getPlatform() === 'android') {
    void BlockoAlarm.addListener('reminderOpened', handler).catch(err => console.warn('无法接收提醒点击', err));
  }
}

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
    const diag = await getPermissionDiagnostics();
    if (!diag.notificationsEnabled) return;
    if (!diag.canScheduleExactAlarms) {
      localStorage.setItem(HAS_PROMPTED_EXEMPTION_KEY, '1');
      if (confirm('当前未允许「闹钟和提醒」，系统可能延迟提醒。是否前往设置开启精确提醒？')) {
        await BlockoAlarm.openExactAlarmSettings();
      }
    } else if (!diag.batteryOptimizationsIgnored || diag.backgroundRestricted) {
      localStorage.setItem(HAS_PROMPTED_EXEMPTION_KEY, '1');
      const confirmExemption = confirm(
        '【后台提醒】\n省电策略可能延迟提醒，部分手机还需在系统设置中允许自启动。\n\n是否查看电池优化设置？'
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

const androidQueue: NativeAlarmQueue = {
  syncNative(items, cancelled, replace) {
    return BlockoAlarm.syncAlarms({
      alarms: items.map(({ id, title, body, triggerTimestamp, extra }) => ({
        id, title, body, triggerTimestamp,
        following: Array.isArray(extra?.following) ? extra.following : undefined
      })),
      cancelled,
      replace
    });
  }
};

export const mobileScheduler = new MobileSlidingWindowScheduler(
  Capacitor.getPlatform() === 'android' ? androidQueue : undefined
);

export async function syncAllEventsToScheduler(events: CalendarEvent[], scheduler = mobileScheduler): Promise<boolean> {
  try {
    await restoreReminders(events, scheduler);
    return true;
  } catch (err) {
    console.warn('[MobileScheduler] restore failed:', err);
    return false;
  }
}

function restoreReminders(events: CalendarEvent[], scheduler: MobileSlidingWindowScheduler): Promise<void> {
  const notifications: NotificationItem[] = [];
  const inactiveIds: string[] = [];
  // Keep recent candidates in Android snapshots only. AlarmQueue checks the durable
  // timeline before recovering anything elapsed, including a tick racing this refresh.
  const now = Date.now() - (scheduler.hasNativeQueue ? 60 * 60 * 1000 : 0);
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  for (const evt of events) {
    if (evt.is_deleted || evt.status === 'CANCELLED' || evt.status === 'COMPLETED') {
      inactiveIds.push('remind-' + evt.id, ...evt.reminders.map(r => 'remind-' + evt.id + '-' + r.minutes_before));
      continue;
    }
    for (const reminder of evt.reminders) {
      const next = nextConfiguredReminder(evt, reminder.minutes_before, now, timezone);
      if (next) notifications.push(next);
      else if (evt.rrule || evt.start_timestamp > now) inactiveIds.push(`remind-${evt.id}-${reminder.minutes_before}`);
    }
  }
  return scheduler.restore(notifications, inactiveIds);
}
