/**
 * Platform Abstraction Layer (PAL) Interface Definitions
 */

export interface QueryOptions {
  limit?: number;
  offset?: number;
  orderBy?: string;
  orderDirection?: 'ASC' | 'DESC';
}

export interface IStorageDriver {
  init(): Promise<void>;
  close(): Promise<void>;
  execute(sql: string, params?: unknown[]): Promise<void>;
  query<T = unknown>(sql: string, params?: unknown[]): Promise<T[]>;
  transaction<T>(action: () => Promise<T>): Promise<T>;
}

export interface NotificationItem {
  id: string;
  title: string;
  body: string;
  triggerTimestamp: number;
  sound?: string;
  extra?: Record<string, unknown>;
}

export interface INotificationScheduler {
  schedule(notification: NotificationItem): Promise<void>;
  batchSchedule(notifications: NotificationItem[]): Promise<void>;
  cancel(id: string): Promise<void>;
  cancelAll(): Promise<void>;
  getPending(): Promise<NotificationItem[]>;
}

export interface SkinManifest {
  id: string;
  name: string;
  version: string;
  author: string;
  minAppVersion: string;
  tokens: Record<string, string>;
  signature?: string;
}

export interface IThemeSandbox {
  verifyAndLoad(packageData: Uint8Array): Promise<SkinManifest>;
  applyTheme(manifest: SkinManifest): Promise<void>;
  rollbackToDefault(): Promise<void>;
}

export type WindowMode = 'standard' | 'mini-widget' | 'tray-flyout';

export interface IWindowService {
  setMode(mode: WindowMode): Promise<void>;
  setAlwaysOnTop(alwaysOnTop: boolean): Promise<void>;
  minimize(): Promise<void>;
  close(): Promise<void>;
  isVisible(): Promise<boolean>;
}
