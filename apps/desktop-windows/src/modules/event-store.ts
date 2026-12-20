import {
  commitLocalStorageEventChanges,
  commitStoredEventChanges,
  createClientOperationStore
} from '@blocko/ui';
export { CalendarEditConflict } from '@blocko/ui';
import {
  CalendarEvent,
  CalendarEventSchema,
  DataPrivacyManager,
  generateUUID,
  type PrivacyStorageDriver
} from '@blocko/core';
import { localDB } from '../adapters/indexeddb-storage.adapter';
import { syncManager } from './sync-manager';
import { notificationAdapter } from './services';

export const STORAGE_KEY = 'blocko_desktop_events_v1';

export const DESKTOP_LOCAL_STORAGE_KEYS = [
  STORAGE_KEY,
  'blocko_desktop_active_skin_id',
  'blocko_desktop_downloaded_skin_ids',
  'blocko_desktop_custom_skins',
  'blocko_freeboard_positions',
  'blocko_auth_token_v1',
  'blocko_auth_user_v1',
  'blocko_last_sync_v1',
  'blocko_custom_api_base',
] as const;

export function getDefaultSeedEvents(): CalendarEvent[] {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();

  const seed: CalendarEvent[] = [
    {
      id: 'd0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      title: 'Windows 桌面端技术评审',
      notes: '验证 Mica/Acrylic 磨砂材质与 Rust rusqlite 数据落盘',
      start_timestamp: new Date(y, m, d, 9, 30).getTime(),
      end_timestamp: new Date(y, m, d, 11, 0).getTime(),
      is_all_day: false,
      category_id: 'work',
      status: 'CONFIRMED',
      created_at: Date.now(),
      updated_at: Date.now(),
      is_deleted: 0,
      reminders: [{ minutes_before: 15 }]
    },
    {
      id: 'e1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      title: '系统托盘与零后台任务联调',
      notes: 'Windows Task Scheduler 0进程唤醒机制测试',
      start_timestamp: new Date(y, m, d, 14, 0).getTime(),
      end_timestamp: new Date(y, m, d, 15, 30).getTime(),
      is_all_day: false,
      category_id: 'dev',
      status: 'CONFIRMED',
      created_at: Date.now(),
      updated_at: Date.now(),
      is_deleted: 0,
      reminders: [{ minutes_before: 10 }]
    }
  ];
  // Startup reads IndexedDB before migrating this cache on a new profile.
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(seed)); }
  catch (error) { console.warn('[EventStore] Cannot cache sample events', error); }
  return seed;
}

export function loadStoredEvents(): CalendarEvent[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultSeedEvents();
    const list = JSON.parse(raw);
    if (Array.isArray(list)) {
      if (list.length === 0) return [];
      const validEvents: CalendarEvent[] = [];
      let repairedIds = false;
      for (const item of list) {
        if (!item.id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.id)) {
          item.id = generateUUID();
          repairedIds = true;
        }
        const parseRes = CalendarEventSchema.safeParse(item);
        if (parseRes.success) validEvents.push(parseRes.data);
      }
      if (validEvents.length > 0) {
        if (repairedIds) localStorage.setItem(STORAGE_KEY, JSON.stringify(validEvents));
        return validEvents;
      }
    }
    return getDefaultSeedEvents();
  } catch {
    return getDefaultSeedEvents();
  }
}

export function saveStoredEvents(events: CalendarEvent[]) {
  // 1. Fast synchronous save to localStorage as cache
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
  } catch (e) {
    console.warn('[EventStore] localStorage save warning:', e);
  }

  // 2. Asynchronous persistent save to IndexedDB local-first database
  localDB.replaceEvents(events).catch((err) => {
    console.warn('[EventStore] IndexedDB save warning:', err);
  });

  // 3. Trigger cloud sync if authenticated
  syncManager.triggerSync();
}

export async function commitEventChanges(
  ctx: { events: CalendarEvent[] }, before: CalendarEvent[], after: CalendarEvent[],
  validateCurrent?: (events: CalendarEvent[]) => boolean
): Promise<void> {
  await commitStoredEventChanges(STORAGE_KEY, edit => localDB.editEvents(edit), ctx, before, after, validateCurrent);
  syncManager.triggerSync();
}

export function commitEventChangesSync(
  ctx: { events: CalendarEvent[] }, before: CalendarEvent[], after: CalendarEvent[],
  validateCurrent?: (events: CalendarEvent[]) => boolean
): void {
  commitLocalStorageEventChanges(STORAGE_KEY, ctx, before, after, validateCurrent);
  syncManager.triggerSync();
}

export function createOperationStore(ctx: { events: CalendarEvent[] }) {
  return createClientOperationStore({
    storageKey: STORAGE_KEY,
    db: localDB,
    ctx,
    onCommitted: () => syncManager.triggerSync()
  });
}

/**
 * GDPR Article 17 complete local physical wipe for Windows Desktop:
 * Shreds IndexedDB (`BlockoDesktopDB`), clears web storage, and shreds any additional storage drivers.
 */
export async function wipeAllLocalData(options?: {
  additionalDrivers?: PrivacyStorageDriver[];
}): Promise<void> {
  await notificationAdapter.cancelAll();
  const privacyManager = new DataPrivacyManager(localDB);
  await privacyManager.shredAllLocalData({
    ...(options?.additionalDrivers ? { additionalDrivers: options.additionalDrivers } : {}),
    clearLocalStorage: true,
    fallbackLocalStorageKeys: [...DESKTOP_LOCAL_STORAGE_KEYS],
    clearSessionStorage: true,
    indexedDbNames: [localDB.getDbName()]
  });
}

/**
 * Initialize IndexedDB and migrate legacy localStorage data
 */
export async function initStorageEngine(onEventsLoaded?: (events: CalendarEvent[]) => void): Promise<void> {
  try {
    await localDB.init();
    const idbEvents = await localDB.getAllEvents();
    if (idbEvents.length > 0) {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(idbEvents)); }
      catch (error) { console.warn('[EventStore] Cannot cache loaded events', error); }
      if (onEventsLoaded) onEventsLoaded(idbEvents);
    } else {
      // Migrate from localStorage to IndexedDB
      const migrated = await localDB.migrateFromLocalStorage(STORAGE_KEY);
      if (typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE_KEY) !== null) {
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated)); }
        catch (error) { console.warn('[EventStore] Cannot cache migrated events', error); }
        onEventsLoaded?.(migrated);
      }
    }
  } catch (err) {
    console.warn('[EventStore] Failed to initialize local storage engine:', err);
  }
}
