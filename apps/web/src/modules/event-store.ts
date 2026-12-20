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
import { COURSE_SETTINGS_KEY } from '@blocko/ui/courses';

export const STORAGE_KEY = 'blocko_events_v1';

export const WEB_LOCAL_STORAGE_KEYS = [
  STORAGE_KEY,
  COURSE_SETTINGS_KEY,
  'blocko_active_skin_id',
  'blocko_downloaded_skin_ids',
  'blocko_custom_skins',
  'blocko_freeboard_positions',
  'blocko_auth_token_v1',
  'blocko_auth_user_v1',
  'blocko_last_sync_v1',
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
        if (parseRes.success) {
          validEvents.push(parseRes.data);
        }
      }
      if (validEvents.length > 0) {
        // Do not write a tab's startup snapshot back over later commits.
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

export function subscribeToCalendarChanges(onChange: (events: CalendarEvent[]) => void) {
  window.addEventListener('storage', async event => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    if (typeof indexedDB !== 'undefined' && event.newValue !== null) {
      onChange(await localDB.getAllEvents());
    } else {
      onChange(localStorage.getItem(STORAGE_KEY) ? loadStoredEvents() : []);
    }
  });
}

export async function commitEventChanges(
  ctx: { events: CalendarEvent[] }, before: CalendarEvent[], after: CalendarEvent[],
  validateCurrent?: (events: CalendarEvent[]) => boolean
): Promise<void> {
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
  if (typeof indexedDB === 'undefined') return;
  try {
    await localDB.init();
    const idbEvents = await localDB.getAllEvents();
    if (idbEvents.length > 0) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(idbEvents));
      if (onEventsLoaded) onEventsLoaded(idbEvents);
    } else {
      // Migrate from localStorage to IndexedDB
      const migrated = await localDB.migrateFromLocalStorage(STORAGE_KEY);
      if (localStorage.getItem(STORAGE_KEY) !== null) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
        onEventsLoaded?.(migrated);
      }
    }
  } catch (err) {
    console.warn('[EventStore] Failed to initialize local storage engine:', err);
  }
}
