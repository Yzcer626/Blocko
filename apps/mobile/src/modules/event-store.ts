import { COURSE_SETTINGS_KEY } from '@blocko/ui/courses';
import { createClientOperationStore, commitStoredEventChanges } from '@blocko/ui';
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

export const STORAGE_KEY = 'blocko_mobile_events_v1';

export const MOBILE_LOCAL_STORAGE_KEYS = [
  STORAGE_KEY,
  COURSE_SETTINGS_KEY,
  'blocko_mobile_active_skin_id',
  'blocko_mobile_downloaded_skin_ids',
  'blocko_mobile_custom_skins',
  'blocko_freeboard_positions',
  'blocko_auth_token_v1',
  'blocko_auth_user_v1',
  'blocko_last_sync_v1',
  'blocko_prompted_battery_exemption',
  'blocko_custom_api_base',
] as const;

export function getDefaultSeedEvents(): CalendarEvent[] {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();

  const seed: CalendarEvent[] = [
    {
      id: 'f0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      title: '移动端滑动窗口排期联调',
      notes: 'iOS 64 槽位限制与 Android RTC 闹钟精确测试',
      start_timestamp: new Date(y, m, d, 10, 0).getTime(),
      end_timestamp: new Date(y, m, d, 11, 30).getTime(),
      is_all_day: false,
      category_id: 'work',
      status: 'CONFIRMED',
      created_at: Date.now(),
      updated_at: Date.now(),
      is_deleted: 0,
      reminders: [{ minutes_before: 15 }]
    },
    {
      id: 'f1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      title: '手势滑动与触觉反馈走查',
      notes: '原生振动反馈与 safe-area-inset 避让',
      start_timestamp: new Date(y, m, d, 15, 0).getTime(),
      end_timestamp: new Date(y, m, d, 16, 0).getTime(),
      is_all_day: false,
      category_id: 'dev',
      status: 'CONFIRMED',
      created_at: Date.now(),
      updated_at: Date.now(),
      is_deleted: 0,
      reminders: [{ minutes_before: 10 }]
    }
  ];
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(seed)); }
  catch (error) { console.warn('[EventStore] Cannot cache sample events', error); }
  return seed;
}

function sameStoredEvent(a: CalendarEvent | undefined, b: CalendarEvent): boolean {
  if (!a) return false;
  // IndexedDB keeps undefined optional fields that the JSON cache omits.
  const keys = Object.keys({ ...a, ...b }) as (keyof CalendarEvent)[];
  return keys.every(key => JSON.stringify(a[key]) === JSON.stringify(b[key]));
}

export function loadStoredEvents(): CalendarEvent[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultSeedEvents();
    const list = JSON.parse(raw);
    if (Array.isArray(list)) {
      if (list.length === 0) return [];
      const validEvents: CalendarEvent[] = [];
      let needsMigration = false;
      for (const item of list) {
        if (!item.id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.id)) {
          item.id = generateUUID();
          needsMigration = true;
        }
        const parseRes = CalendarEventSchema.safeParse(item);
        if (parseRes.success) {
          validEvents.push(parseRes.data);
          if (!sameStoredEvent(item, parseRes.data)) needsMigration = true;
        }
      }
      if (validEvents.length > 0) {
        if (needsMigration || validEvents.length !== list.length) {
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(validEvents)); }
          catch (error) { console.warn('[EventStore] Cannot cache migrated events', error); }
        }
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

export async function commitEventChanges(ctx: { events: CalendarEvent[] }, before: CalendarEvent[], after: CalendarEvent[],
  validateCurrent?: (events: CalendarEvent[]) => boolean): Promise<void> {
  await commitStoredEventChanges(STORAGE_KEY, edit => localDB.editEvents(edit), ctx, before, after, validateCurrent);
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
 * GDPR Article 17 complete local physical wipe for Mobile:
 * Shreds IndexedDB (`BlockoMobileDB`), clears web storage, and shreds any additional storage drivers.
 */
export async function wipeAllLocalData(options?: {
  additionalDrivers?: PrivacyStorageDriver[];
}): Promise<void> {
  const privacyManager = new DataPrivacyManager(localDB);
  await privacyManager.shredAllLocalData({
    ...(options?.additionalDrivers ? { additionalDrivers: options.additionalDrivers } : {}),
    clearLocalStorage: true,
    fallbackLocalStorageKeys: [...MOBILE_LOCAL_STORAGE_KEYS],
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
      let cached: CalendarEvent[] = [];
      try { cached = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); } catch { /* Replace unreadable cache. */ }
      const cachedById = new Map(Array.isArray(cached) ? cached.map(event => [event?.id, event]) : []);
      if (cachedById.size !== idbEvents.length || cached.length !== idbEvents.length ||
          idbEvents.some(event => !sameStoredEvent(cachedById.get(event.id), event))) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(idbEvents));
      }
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
