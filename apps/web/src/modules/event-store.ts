import {
  CalendarEvent,
  CalendarEventSchema,
  DataPrivacyManager,
  generateUUID,
  type PrivacyStorageDriver
} from '@blocko/core';
import { localDB } from '../adapters/indexeddb-storage.adapter';
import { syncManager } from './sync-manager';

export const STORAGE_KEY = 'blocko_events_v1';

export const WEB_LOCAL_STORAGE_KEYS = [
  STORAGE_KEY,
  'blocko_active_skin_id',
  'blocko_downloaded_skin_ids',
  'blocko_custom_skins',
  'blocko_freeboard_positions',
  'blocko_auth_token_v1',
  'blocko_auth_user_v1',
  'blocko_last_sync_v1'
] as const;

export function getDefaultSeedEvents(): CalendarEvent[] {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();

  const seed: CalendarEvent[] = [
    {
      id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
      title: '团队周会 · 架构对齐',
      notes: '对齐各模块接口协议与发布计划',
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
      id: 'b1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      title: '产品设计评审',
      notes: '双模画布与视图切换交互细节走查',
      start_timestamp: new Date(y, m, d, 11, 0).getTime(),
      end_timestamp: new Date(y, m, d, 12, 0).getTime(),
      is_all_day: false,
      category_id: 'work',
      status: 'CONFIRMED',
      created_at: Date.now(),
      updated_at: Date.now(),
      is_deleted: 0,
      reminders: [{ minutes_before: 10 }]
    },
    {
      id: 'c2eebc99-9c0b-4ef8-bb6d-6bb9bd380a33',
      title: '代码重构与质量测试',
      notes: '运行自动化质量检查点与单元测试套件',
      start_timestamp: new Date(y, m, d, 14, 30).getTime(),
      end_timestamp: new Date(y, m, d, 16, 0).getTime(),
      is_all_day: false,
      category_id: 'dev',
      status: 'CONFIRMED',
      created_at: Date.now(),
      updated_at: Date.now(),
      is_deleted: 0,
      reminders: []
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
    if (Array.isArray(list)) {
      if (list.length === 0) return [];
      const validEvents: CalendarEvent[] = [];
      for (const item of list) {
        if (!item.id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.id)) {
          item.id = generateUUID();
        }
        const parseRes = CalendarEventSchema.safeParse(item);
        if (parseRes.success) {
          validEvents.push(parseRes.data);
        }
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
  localDB.replaceEvents(events).catch((err) => {
    console.warn('[EventStore] IndexedDB save warning:', err);
  });

  // 3. Trigger cloud sync if authenticated
  syncManager.triggerSync();
}

/**
 * GDPR Article 17 complete local physical wipe:
 * Shreds IndexedDB (`BlockoLocalDB` events, canvas_blocks, meta), clears web storage,
 * and shreds any additional storage drivers (e.g. SQLite) if provided.
 */
export async function wipeAllLocalData(options?: {
  additionalDrivers?: PrivacyStorageDriver[];
}): Promise<void> {
  const privacyManager = new DataPrivacyManager(localDB);
  await privacyManager.shredAllLocalData({
    ...(options?.additionalDrivers ? { additionalDrivers: options.additionalDrivers } : {}),
    clearLocalStorage: true,
    fallbackLocalStorageKeys: [...WEB_LOCAL_STORAGE_KEYS],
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
