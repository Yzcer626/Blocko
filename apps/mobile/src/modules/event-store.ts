import { CalendarEvent, CalendarEventSchema, generateUUID } from '@blocko/core';
import { localDB } from '../adapters/indexeddb-storage.adapter';
import { syncManager } from './sync-manager';

export const STORAGE_KEY = 'blocko_mobile_events_v1';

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
  saveStoredEvents(seed);
  return seed;
}

export function loadStoredEvents(): CalendarEvent[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultSeedEvents();
    const list = JSON.parse(raw);
    if (Array.isArray(list) && list.length > 0) {
      const validEvents: CalendarEvent[] = [];
      for (const item of list) {
        if (!item.id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.id)) {
          item.id = generateUUID();
        }
        const parseRes = CalendarEventSchema.safeParse(item);
        if (parseRes.success) validEvents.push(parseRes.data);
      }
      if (validEvents.length > 0) {
        saveStoredEvents(validEvents);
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
  localDB.saveEvents(events).catch((err) => {
    console.warn('[EventStore] IndexedDB save warning:', err);
  });

  // 3. Trigger cloud sync if authenticated
  syncManager.triggerSync();
}

/**
 * Initialize IndexedDB and migrate legacy localStorage data
 */
export async function initStorageEngine(onEventsLoaded?: (events: CalendarEvent[]) => void): Promise<void> {
  try {
    await localDB.init();
    const idbEvents = await localDB.getAllEvents();
    if (idbEvents.length > 0) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(idbEvents));
      if (onEventsLoaded) onEventsLoaded(idbEvents);
    } else {
      // Migrate from localStorage to IndexedDB
      const migrated = await localDB.migrateFromLocalStorage(STORAGE_KEY);
      if (migrated.length > 0 && onEventsLoaded) {
        onEventsLoaded(migrated);
      }
    }
  } catch (err) {
    console.warn('[EventStore] Failed to initialize local storage engine:', err);
  }
}