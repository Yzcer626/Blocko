import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { CalendarEvent, CanvasBlock } from '@blocko/core';
import { localDB, INDEXEDDB_VERSION } from '../src/adapters/indexeddb-storage.adapter';
import { STORAGE_KEY, commitEventChanges, initStorageEngine, loadStoredEvents, wipeAllLocalData } from '../src/modules/event-store';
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

interface MockDomEl {
  id: string;
  style: { display: string; setProperty: ReturnType<typeof vi.fn>; removeProperty: ReturnType<typeof vi.fn> };
  textContent: string;
  children: MockDomEl[];
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  removeAttribute: (k: string) => void;
  appendChild: (c: MockDomEl) => MockDomEl;
  replaceChildren: () => void;
  addEventListener: (ev: string, fn: () => unknown) => void;
}

describe('Desktop Windows IndexedDB canvas_blocks & GDPR Physical Wipe', () => {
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

  it('loads the committed restore on restart when the desktop cache was full', async () => {
    const ctx = { events: loadStoredEvents() };
    await localDB.saveEvents(ctx.events);
    const [before, unrelated] = ctx.events;
    const restored = { ...before!, title: '恢复的日程' };
    vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    await commitEventChanges(ctx, [before!], [restored]);

    expect(loadStoredEvents()).toContainEqual(before);
    const reload = vi.fn();
    await initStorageEngine(reload);
    expect(reload).toHaveBeenCalledWith(expect.arrayContaining([restored, unrelated]));
    expect(loadStoredEvents()).toEqual(ctx.events);
  });

  it('persists canvas_blocks in BlockoDesktopDB v2 and completely shreds on #btn-wipe-data click', async () => {
    expect(INDEXEDDB_VERSION).toBe(2);

    const evt: CalendarEvent = {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      title: '桌面端隐私日程',
      start_timestamp: Date.now() + 10000,
      end_timestamp: Date.now() + 20000,
      is_all_day: false,
      category_id: 'work',
      status: 'CONFIRMED',
      reminders: [],
      created_at: Date.now(),
      updated_at: Date.now(),
      is_deleted: 0
    };
    const block: CanvasBlock = {
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      type: 'note_card',
      x: 10,
      y: 20,
      width: 200,
      height: 120,
      z_index: 1,
      flow_col_span: 12,
      content: { note: '桌面便签' },
      created_at: Date.now(),
      updated_at: Date.now(),
      is_deleted: 0
    };

    await localDB.init();
    await localDB.saveEvent(evt);
    await localDB.saveCanvasBlock(block);
    localMap.set(STORAGE_KEY, JSON.stringify([evt]));
    localMap.set('blocko_desktop_active_skin_id', 'cyber-dark');

    expect(await localDB.getAllCanvasBlocks()).toHaveLength(1);

    const listeners: Record<string, Array<() => unknown>> = {};
    const makeEl = (id: string): MockDomEl => {
      const attrs: Record<string, string> = {};
      return {
        id,
        style: { display: 'flex', setProperty: vi.fn(), removeProperty: vi.fn() },
        textContent: '',
        children: [],
        setAttribute: (k: string, v: string) => { attrs[k] = v; },
        getAttribute: (k: string) => attrs[k] ?? null,
        removeAttribute: (k: string) => { delete attrs[k]; },
        appendChild: (c: MockDomEl) => c,
        replaceChildren: () => {},
        addEventListener: (ev: string, fn: () => unknown) => {
          listeners[`${id}:${ev}`] = listeners[`${id}:${ev}`] || [];
          listeners[`${id}:${ev}`]!.push(fn);
        }
      };
    };

    const settingsModal = makeEl('settings-modal');
    const wipeBtn = makeEl('btn-wipe-data');
    const elements = new Map<string, MockDomEl>([
      ['settings-modal', settingsModal],
      ['btn-wipe-data', wipeBtn],
      ['blocko-canvas-viewport', makeEl('blocko-canvas-viewport')]
    ]);

    vi.stubGlobal('document', {
      documentElement: makeEl('html'),
      head: makeEl('head'),
      createElement: (tag: string) => makeEl(tag),
      getElementById: (id: string) => elements.get(id) ?? null,
      querySelectorAll: () => []
    });
    vi.stubGlobal('confirm', vi.fn(() => true));
    vi.stubGlobal('alert', vi.fn());

    const { initDesktopSkinStore } = await import('../src/modules/skin-settings');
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
    initDesktopSkinStore(ctx, onChanged);

    await Promise.all((listeners['btn-wipe-data:click'] || []).map((fn) => fn()));

    expect(ctx.events).toEqual([]);
    expect(localMap.size).toBe(0);
    expect(mockIdb.deletedDatabases).toContain('BlockoDesktopDB');
    expect(onChanged).toHaveBeenCalledTimes(1);

    // Simulate reload: nothing resurrects
    const reloaded = vi.fn();
    await initStorageEngine(reloaded);
    expect(reloaded).not.toHaveBeenCalled();
    expect(await localDB.getAllEvents()).toHaveLength(0);
    expect(await localDB.getAllCanvasBlocks()).toHaveLength(0);

    // Also verify direct wipeAllLocalData() with an additional SQLite-like driver
    const extraDriver = { shredAll: vi.fn().mockResolvedValue(undefined) };
    await wipeAllLocalData({ additionalDrivers: [extraDriver] });
    expect(extraDriver.shredAll).toHaveBeenCalledTimes(1);
  });
});
