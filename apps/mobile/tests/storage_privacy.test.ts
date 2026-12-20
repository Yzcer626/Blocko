import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { CalendarEvent, CanvasBlock } from '@blocko/core';
import { localDB, INDEXEDDB_VERSION } from '../src/adapters/indexeddb-storage.adapter';
import { STORAGE_KEY, initStorageEngine, loadStoredEvents } from '../src/modules/event-store';
import type { CalendarAppContext } from '../src/modules/calendar-state';

interface MockStore {
  keyPath: string;
  records: Map<string, Record<string, unknown>>;
}

interface MockReq<T = unknown> {
  result: T;
  onsuccess: ((ev: { target: MockReq<T> }) => void) | null;
  onerror: ((ev: { target: MockReq<T> }) => void) | null;
  onblocked?: ((ev: { target: MockReq<T> }) => void) | null;
  onupgradeneeded?: ((ev: { target: MockReq<T> }) => void) | null;
}

interface MockConn {
  objectStoreNames: {
    contains: (s: string) => boolean;
    [Symbol.iterator]: () => Generator<string>;
  };
  onversionchange: (() => void) | null;
  createObjectStore: (storeName: string, opts: { keyPath: string }) => ReturnType<typeof makeStoreHandle>;
  transaction: (storeNames: string | string[]) => {
    oncomplete: (() => void) | null;
    onerror: (() => void) | null;
    objectStore: (sName: string) => ReturnType<typeof makeStoreHandle>;
  };
  close: () => void;
}

function makeStoreHandle(store: MockStore) {
  return {
    createIndex: () => ({}),
    get: (key: string) => {
      const req: MockReq<unknown> = { result: undefined, onsuccess: null, onerror: null };
      queueMicrotask(() => {
        req.result = store.records.get(key);
        req.onsuccess?.({ target: req });
      });
      return req;
    },
    getAll: () => {
      const req: MockReq<unknown[]> = { result: [], onsuccess: null, onerror: null };
      queueMicrotask(() => {
        req.result = Array.from(store.records.values());
        req.onsuccess?.({ target: req });
      });
      return req;
    },
    put: (val: Record<string, unknown>) => {
      const req: MockReq<undefined> = { result: undefined, onsuccess: null, onerror: null };
      store.records.set(String(val[store.keyPath]), structuredClone(val));
      queueMicrotask(() => req.onsuccess?.({ target: req }));
      return req;
    },
    delete: (key: string) => {
      const req: MockReq<undefined> = { result: undefined, onsuccess: null, onerror: null };
      store.records.delete(key);
      queueMicrotask(() => req.onsuccess?.({ target: req }));
      return req;
    },
    clear: () => {
      const req: MockReq<undefined> = { result: undefined, onsuccess: null, onerror: null };
      store.records.clear();
      queueMicrotask(() => req.onsuccess?.({ target: req }));
      return req;
    }
  };
}

function createMinimalMockIndexedDB() {
  const databases = new Map<string, { version: number; stores: Map<string, MockStore> }>();
  const deletedDatabases: string[] = [];

  return {
    databases,
    deletedDatabases,
    factory: {
      open(name: string, version = 1) {
        const req: MockReq<MockConn | null> = { result: null, onupgradeneeded: null, onsuccess: null, onerror: null };
        queueMicrotask(() => {
          let dbState = databases.get(name);
          const isNew = !dbState;
          if (!dbState) {
            dbState = { version: 0, stores: new Map() };
            databases.set(name, dbState);
          }
          const conn: MockConn = {
            objectStoreNames: {
              contains: (s: string) => dbState!.stores.has(s),
              [Symbol.iterator]: function* () {
                for (const k of dbState!.stores.keys()) yield k;
              }
            },
            onversionchange: null,
            createObjectStore: (storeName: string, opts: { keyPath: string }) => {
              const s: MockStore = { keyPath: opts.keyPath, records: new Map() };
              dbState!.stores.set(storeName, s);
              return makeStoreHandle(s);
            },
            transaction: (storeNames: string | string[]) => {
              const names = Array.isArray(storeNames) ? storeNames : [storeNames];
              const tx: {
                oncomplete: (() => void) | null;
                onerror: (() => void) | null;
                objectStore: (sName: string) => ReturnType<typeof makeStoreHandle>;
              } = {
                oncomplete: null,
                onerror: null,
                objectStore: (sName: string) => {
                  const s = dbState!.stores.get(sName);
                  if (!s || !names.includes(sName)) throw new Error(`Missing store ${sName}`);
                  return makeStoreHandle(s);
                }
              };
              queueMicrotask(() => queueMicrotask(() => tx.oncomplete?.()));
              return tx;
            },
            close: () => {}
          };
          req.result = conn;
          if (isNew || version > dbState.version) {
            dbState.version = version;
            req.onupgradeneeded?.({ target: req });
          }
          req.onsuccess?.({ target: req });
        });
        return req;
      },
      deleteDatabase(name: string) {
        const req: MockReq<undefined> = { result: undefined, onsuccess: null, onerror: null, onblocked: null };
        queueMicrotask(() => {
          databases.delete(name);
          deletedDatabases.push(name);
          req.onsuccess?.({ target: req });
        });
        return req;
      }
    }
  };
}

interface MockSimpleEl {
  id: string;
  style: { display: string };
  textContent: string;
  addEventListener: (ev: string, fn: () => unknown) => void;
}

describe('Mobile IndexedDB canvas_blocks & GDPR Physical Wipe', () => {
  let mockIdb: ReturnType<typeof createMinimalMockIndexedDB>;
  let localMap: Map<string, string>;

  beforeEach(async () => {
    await localDB.close();
    mockIdb = createMinimalMockIndexedDB();
    localMap = new Map<string, string>();
    vi.stubGlobal('indexedDB', mockIdb.factory);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => localMap.get(k) ?? null,
      setItem: (k: string, v: string) => localMap.set(k, v),
      removeItem: (k: string) => localMap.delete(k),
      clear: () => localMap.clear()
    });
    vi.stubGlobal('sessionStorage', { clear: vi.fn() });
  });

  afterEach(async () => {
    await localDB.close();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('opens an existing calendar without rewriting its event cache or database', async () => {
    const events = loadStoredEvents();
    await localDB.init();
    await localDB.replaceEvents(events.map(event => ({ ...event, rrule: undefined })));
    localMap.set(STORAGE_KEY, JSON.stringify([...events].reverse()));
    const cacheWrite = vi.spyOn(localStorage, 'setItem');
    const dbWrite = vi.spyOn(localDB, 'replaceEvents');

    expect(loadStoredEvents()).toEqual([...events].reverse());
    await initStorageEngine();
    expect(cacheWrite).not.toHaveBeenCalled();
    expect(dbWrite).not.toHaveBeenCalled();

    const stale = events.map(event => ({ ...event, title: '旧缓存' }));
    localMap.set(STORAGE_KEY, JSON.stringify(stale));
    await initStorageEngine();
    expect(loadStoredEvents()).toEqual(await localDB.getAllEvents());
    expect(cacheWrite).toHaveBeenCalledTimes(1);
    expect(dbWrite).not.toHaveBeenCalled();
  });

  it('persists canvas_blocks in BlockoMobileDB v2 and shreds IndexedDB + localStorage via #btn-wipe-data', async () => {
    expect(INDEXEDDB_VERSION).toBe(2);

    const evt: CalendarEvent = {
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      title: '移动端私密日程',
      start_timestamp: Date.now() + 30000,
      end_timestamp: Date.now() + 60000,
      is_all_day: false,
      category_id: 'work',
      status: 'CONFIRMED',
      reminders: [{ minutes_before: 10 }],
      created_at: Date.now(),
      updated_at: Date.now(),
      is_deleted: 0
    };
    const block: CanvasBlock = {
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      type: 'habit_tracker',
      x: 16,
      y: 24,
      width: 180,
      height: 100,
      z_index: 2,
      flow_col_span: 6,
      content: { habit: '早睡' },
      created_at: Date.now(),
      updated_at: Date.now(),
      is_deleted: 0
    };

    await localDB.init();
    await localDB.saveEvent(evt);
    await localDB.saveCanvasBlock(block);
    localMap.set(STORAGE_KEY, JSON.stringify([evt]));
    localMap.set('blocko_mobile_active_skin_id', 'parchment-scrapbook');

    expect(await localDB.getAllCanvasBlocks()).toHaveLength(1);

    const listeners: Record<string, Array<() => unknown>> = {};
    const makeEl = (id: string): MockSimpleEl => ({
      id,
      style: { display: 'flex' },
      textContent: '',
      addEventListener: (ev: string, fn: () => unknown) => {
        listeners[`${id}:${ev}`] = listeners[`${id}:${ev}`] || [];
        listeners[`${id}:${ev}`]!.push(fn);
      }
    });

    const settingsModal = makeEl('settings-modal');
    const wipeBtn = makeEl('btn-wipe-data');
    const elements = new Map<string, MockSimpleEl>([
      ['settings-modal', settingsModal],
      ['btn-wipe-data', wipeBtn]
    ]);

    vi.stubGlobal('document', {
      getElementById: (id: string) => elements.get(id) ?? null
    });
    vi.stubGlobal('window', {
      addEventListener: vi.fn()
    });
    vi.stubGlobal('confirm', vi.fn(() => true));
    vi.stubGlobal('alert', vi.fn());

    const { bindSettingsModalAndDiagnostics } = await import('../src/modules/skin-settings/storeUI');
    const ctx: CalendarAppContext = {
      currentYear: 2026,
      currentMonth: 9,
      currentDay: 24,
      currentView: 'month',
      selectedDateKey: '2026-09-24',
      expandedWeekDayKey: null,
      events: [evt],
      editingEventId: null,
      activePreview: null,
      activeSkinId: 'default-light'
    };
    const onChanged = vi.fn();
    bindSettingsModalAndDiagnostics(ctx, settingsModal as unknown as HTMLElement, onChanged);

    await Promise.all((listeners['btn-wipe-data:click'] || []).map((fn) => fn()));

    expect(ctx.events).toEqual([]);
    expect(localMap.size).toBe(0);
    expect(mockIdb.deletedDatabases).toContain('BlockoMobileDB');
    expect(settingsModal.style.display).toBe('none');
    expect(onChanged).toHaveBeenCalledTimes(1);

    // Simulate reload: zero deleted events or blocks resurrect
    const reloaded = vi.fn();
    await initStorageEngine(reloaded);
    expect(reloaded).not.toHaveBeenCalled();
    expect(await localDB.getAllEvents()).toHaveLength(0);
    expect(await localDB.getAllCanvasBlocks()).toHaveLength(0);
  });
});
