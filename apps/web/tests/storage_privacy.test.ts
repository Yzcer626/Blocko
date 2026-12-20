import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  DataPrivacyManager,
  previewSeriesEnd, seriesEndEdits, seriesEndState,
  type CalendarEvent,
  type CanvasBlock
} from '@blocko/core';
import {
  IndexedDBStorageAdapter,
  INDEXEDDB_VERSION,
  localDB
} from '../src/adapters/indexeddb-storage.adapter';
import {
  STORAGE_KEY,
  commitEventChanges,
  initStorageEngine,
  loadStoredEvents,
  saveStoredEvents,
  wipeAllLocalData
} from '../src/modules/event-store';
import type { CalendarAppContext } from '../src/modules/calendar-state';
import { bindBackupRestore } from '../src/modules/backup-restore';
import { CalendarExporter } from '@blocko/core';

// Faithful in-memory IndexedDB mock with version upgrades, indexes, and deleteDatabase
interface MockStoreData {
  keyPath: string;
  indexes: Map<string, { keyPath: string; unique: boolean }>;
  records: Map<string, Record<string, unknown>>;
}

interface MockDatabaseState {
  name: string;
  version: number;
  stores: Map<string, MockStoreData>;
}

interface MockRequest<T = unknown> {
  result: T;
  error: unknown;
  onsuccess: ((ev: { target: MockRequest<T> }) => void) | null;
  onerror: ((ev: { target: MockRequest<T> }) => void) | null;
  onblocked?: ((ev: { target: MockRequest<T> }) => void) | null;
  onupgradeneeded?: ((ev: { target: MockRequest<T>; oldVersion: number; newVersion: number }) => void) | null;
}

interface MockDOMStringList {
  contains: (name: string) => boolean;
  readonly length: number;
  [Symbol.iterator]: () => Generator<string>;
}

interface MockTransaction {
  abort(): void;
  error: unknown;
  oncomplete: (() => void) | null;
  onerror: (() => void) | null;
  objectStore: (name: string) => ReturnType<typeof makeMockStoreHandle>;
}

interface MockDbConnection {
  name: string;
  readonly version: number;
  readonly objectStoreNames: MockDOMStringList;
  onversionchange: (() => void) | null;
  createObjectStore: (name: string, opts: { keyPath: string }) => ReturnType<typeof makeMockStoreHandle>;
  transaction: (storeNames: string | string[], mode: string) => MockTransaction;
  close: () => void;
}

function makeMockStoreHandle(storeData: MockStoreData) {
  return {
    createIndex(name: string, keyPath: string, options?: { unique?: boolean }) {
      storeData.indexes.set(name, { keyPath, unique: Boolean(options?.unique) });
      return { name, keyPath };
    },
    get(key: string) {
      const req: MockRequest<unknown> = { result: undefined, error: null, onsuccess: null, onerror: null };
      queueMicrotask(() => {
        const val = storeData.records.get(key);
        req.result = val !== undefined ? structuredClone(val) : undefined;
        req.onsuccess?.({ target: req });
      });
      return req;
    },
    getAll() {
      const req: MockRequest<unknown[]> = { result: [], error: null, onsuccess: null, onerror: null };
      queueMicrotask(() => {
        req.result = Array.from(storeData.records.values()).map((v) => structuredClone(v));
        req.onsuccess?.({ target: req });
      });
      return req;
    },
    put(value: Record<string, unknown>) {
      const req: MockRequest<unknown> = { result: undefined, error: null, onsuccess: null, onerror: null };
      const key = String(value[storeData.keyPath]);
      storeData.records.set(key, structuredClone(value));
      queueMicrotask(() => {
        req.result = key;
        req.onsuccess?.({ target: req });
      });
      return req;
    },
    delete(key: string) {
      const req: MockRequest<undefined> = { result: undefined, error: null, onsuccess: null, onerror: null };
      storeData.records.delete(key);
      queueMicrotask(() => {
        req.onsuccess?.({ target: req });
      });
      return req;
    },
    clear() {
      const req: MockRequest<undefined> = { result: undefined, error: null, onsuccess: null, onerror: null };
      storeData.records.clear();
      queueMicrotask(() => {
        req.onsuccess?.({ target: req });
      });
      return req;
    }
  };
}

function createMockIndexedDB() {
  const databases = new Map<string, MockDatabaseState>();
  const deletedDatabases: string[] = [];

  function makeDOMStringList(stores: Map<string, MockStoreData>): MockDOMStringList {
    return {
      contains: (name: string) => stores.has(name),
      get length() {
        return stores.size;
      },
      [Symbol.iterator]: function* () {
        for (const key of stores.keys()) {
          yield key;
        }
      }
    };
  }

  function makeDbConnection(dbState: MockDatabaseState): MockDbConnection {
    let closed = false;
    return {
      name: dbState.name,
      get version() {
        return dbState.version;
      },
      get objectStoreNames() {
        return makeDOMStringList(dbState.stores);
      },
      onversionchange: null,
      createObjectStore(name: string, opts: { keyPath: string }) {
        const storeData: MockStoreData = {
          keyPath: opts.keyPath,
          indexes: new Map(),
          records: new Map()
        };
        dbState.stores.set(name, storeData);
        return makeMockStoreHandle(storeData);
      },
      transaction(storeNames: string | string[], _mode: string) {
        if (closed) {
          throw new Error('InvalidStateError: database connection is closing');
        }
        const names = Array.isArray(storeNames) ? storeNames : [storeNames];
        for (const n of names) {
          if (!dbState.stores.has(n)) {
            throw new Error(`NotFoundError: Object store "${n}" does not exist`);
          }
        }
        const tx: MockTransaction = {
          abort() { tx.oncomplete = null; },
          error: null,
          oncomplete: null,
          onerror: null,
          objectStore(name: string) {
            const storeData = dbState.stores.get(name);
            if (!storeData) {
              throw new Error(`NotFoundError: Object store "${name}" does not exist`);
            }
            return makeMockStoreHandle(storeData);
          }
        };
        queueMicrotask(() => {
          queueMicrotask(() => {
            tx.oncomplete?.();
          });
        });
        return tx;
      },
      close() {
        closed = true;
      }
    };
  }

  const factory = {
    open(name: string, version = 1) {
      const req: MockRequest<MockDbConnection | null> = {
        result: null,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null
      };

      queueMicrotask(() => {
        let dbState = databases.get(name);
        const isNew = !dbState;
        if (!dbState) {
          dbState = { name, version: 0, stores: new Map() };
          databases.set(name, dbState);
        }

        const conn = makeDbConnection(dbState);
        req.result = conn;

        if (isNew || version > dbState.version) {
          const oldVersion = dbState.version;
          dbState.version = version;
          req.onupgradeneeded?.({ target: req, oldVersion, newVersion: version });
        }

        req.onsuccess?.({ target: req });
      });

      return req;
    },
    deleteDatabase(name: string) {
      const req: MockRequest<undefined> = {
        result: undefined,
        error: null,
        onsuccess: null,
        onerror: null,
        onblocked: null
      };
      queueMicrotask(() => {
        databases.delete(name);
        deletedDatabases.push(name);
        req.onsuccess?.({ target: req });
      });
      return req;
    }
  };

  return { factory, databases, deletedDatabases };
}

function createSampleEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  const now = Date.now();
  return {
    id: '11111111-1111-4111-8111-111111111111',
    title: '绝密项目评审',
    notes: '包含隐私备注',
    start_timestamp: now + 3600000,
    end_timestamp: now + 7200000,
    is_all_day: false,
    category_id: 'work',
    status: 'CONFIRMED',
    reminders: [{ minutes_before: 15 }],
    created_at: now,
    updated_at: now,
    is_deleted: 0,
    ...overrides
  };
}

function createSampleCanvasBlock(overrides: Partial<CanvasBlock> = {}): CanvasBlock {
  const now = Date.now();
  return {
    id: '22222222-2222-4222-8222-222222222222',
    type: 'note_card',
    x: 120,
    y: 80,
    width: 240,
    height: 160,
    z_index: 3,
    flow_col_span: 12,
    content: { title: '季度目标', body: '完成本地优先持久化' },
    created_at: now,
    updated_at: now,
    is_deleted: 0,
    ...overrides
  };
}

function createStorageMock() {
  const map = new Map<string, string>();
  return {
    map,
    storage: {
      get length() {
        return map.size;
      },
      key: (idx: number) => Array.from(map.keys())[idx] ?? null,
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => {
        map.set(k, String(v));
      },
      removeItem: (k: string) => {
        map.delete(k);
      },
      clear: () => {
        map.clear();
      }
    }
  };
}

interface MockDomElement {
  id: string;
  style: { display: string; setProperty: ReturnType<typeof vi.fn>; removeProperty: ReturnType<typeof vi.fn> };
  textContent: string;
  children: MockDomElement[];
  setAttribute: (k: string, v: string) => void;
  getAttribute: (k: string) => string | null;
  removeAttribute: (k: string) => void;
  appendChild: (c: MockDomElement) => MockDomElement;
  replaceChildren: (...c: MockDomElement[]) => void;
  addEventListener: (ev: string, fn: () => unknown) => void;
}

describe('Web IndexedDB canvas_blocks Persistence & GDPR Physical Wipe (BUG-01 / BUG-03)', () => {
  let mockIdb: ReturnType<typeof createMockIndexedDB>;
  let mockLocal: ReturnType<typeof createStorageMock>;
  let mockSession: ReturnType<typeof createStorageMock>;

  beforeEach(async () => {
    await localDB.close();
    mockIdb = createMockIndexedDB();
    mockLocal = createStorageMock();
    mockSession = createStorageMock();
    vi.stubGlobal('indexedDB', mockIdb.factory);
    vi.stubGlobal('localStorage', mockLocal.storage);
    vi.stubGlobal('sessionStorage', mockSession.storage);
  });

  afterEach(async () => {
    await localDB.close();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('previews a JSON merge, rejects damaged files without writing, and rolls back a failed import', async () => {
    const select = vi.fn();
    const submit = vi.fn();
    const input = { files: [] as File[], value: '', addEventListener: select };
    const button = { hidden: true, disabled: false, addEventListener: submit };
    const status = { textContent: '' };
    const elements = new Map<string, unknown>([
      ['restore-backup-file', input], ['btn-confirm-restore', button], ['restore-backup-status', status]
    ]);
    vi.stubGlobal('document', { getElementById: (id: string) => elements.get(id) });
    const original = createSampleEvent({ title: '原始日程' });
    await localDB.saveEvents([original]);
    const oldCache = JSON.stringify([original]);
    localStorage.setItem(STORAGE_KEY, oldCache);
    const ctx = { events: [original] } as CalendarAppContext;
    const refresh = vi.fn();
    bindBackupRestore(ctx, refresh);
    const choose = async (items: CalendarEvent[]) => {
      input.files = [new File([CalendarExporter.exportToJson({ events: items })], 'backup.json')];
      await select.mock.calls[0]![1]();
    };
    const updated = { ...original, title: '备份中的日程', rrule: 'RRULE:FREQ=WEEKLY' };
    await choose([updated]);
    expect(status.textContent).toContain('覆盖同编号 1 条');
    expect(button.hidden).toBe(false);
    expect(localStorage.getItem(STORAGE_KEY)).toBe(oldCache);
    for (const invalid of [{ rrule: 'not-a-rule' }, { rrule: 'FREQ=SECONDLY' },
      { rrule: 'FREQ=DAILY;UNTIL=20260230' }, { end_timestamp: 1e20 }]) {
      await choose([{ ...updated, ...invalid }]);
      expect(button.hidden).toBe(true);
      await submit.mock.calls[0]![1]();
      expect(localStorage.getItem(STORAGE_KEY)).toBe(oldCache);
      expect((await localDB.getAllEvents())[0]?.title).toBe(original.title);
    }
    await choose([updated]);
    vi.spyOn(localDB, 'editEvents').mockRejectedValueOnce(new Error('quota'));
    await submit.mock.calls[0]![1]();
    expect(localStorage.getItem(STORAGE_KEY)).toBe(oldCache);
    expect(ctx.events).toEqual([original]);
    expect(refresh).not.toHaveBeenCalled();
    await submit.mock.calls[0]![1]();
    expect(ctx.events[0]?.title).toBe(updated.title);
    expect((await localDB.getAllEvents())[0]?.title).toBe(updated.title);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it.each([false, true])('rejects a new exception inside the series-end transaction (undo=%s)', async undo => {
    const start = Date.parse('2026-11-26T06:00Z');
    const next = start + 7 * 86400000;
    const parent = createSampleEvent({ start_timestamp: start, end_timestamp: start + 3600000,
      rrule: 'FREQ=WEEKLY', recurrence: { excluded_starts: [next] } });
    const preview = previewSeriesEnd([parent], parent, next, 'Asia/Shanghai')!;
    const before = undo ? seriesEndEdits([parent], preview) : [parent];
    const expectedState = seriesEndState(before, parent.id);
    const staleTab = { events: structuredClone(before) };
    await localDB.saveEvents(before);
    const child = createSampleEvent({ id: 'cee07a1a-7001-4011-a012-000000009999',
      start_timestamp: next + 3600000, end_timestamp: next + 7200000,
      recurrence: { parent_id: parent.id, original_start: next } });
    await commitEventChanges({ events: [...before] }, [], [child]);
    const cache = localStorage.getItem(STORAGE_KEY);
    await expect(commitEventChanges(staleTab, before, seriesEndEdits(before, preview, undo),
      rows => seriesEndState(rows, parent.id) === expectedState)).rejects.toThrow('日程已变更');
    expect(await localDB.getAllEvents()).toEqual(expect.arrayContaining([...before, child]));
    expect(staleTab.events).toEqual(expect.arrayContaining([...before, child]));
    expect(localStorage.getItem(STORAGE_KEY)).toBe(cache);
  });

  it('checks the saved fields inside the write and preserves IDs outside that edit', async () => {
    const first = createSampleEvent();
    const second = createSampleEvent({ id: 'cee07a1a-7001-4011-a012-000000009999' });
    const a = { events: [first, second] };
    const b = structuredClone(a);
    await localDB.saveEvents(a.events);
    const newer = { ...first, notes: '另一页保存的备注' }; // Same timestamp also has to conflict.
    await commitEventChanges(b, [first], [newer]);
    for (const stale of [[], [{ ...first, title: '旧表单' }]]) {
      await expect(commitEventChanges(a, [first], stale)).rejects.toThrow('日程已变更');
    }
    const renamed = { ...second, title: '独立修改' };
    await commitEventChanges(a, [second], [renamed]);
    expect(await localDB.getAllEvents()).toEqual(expect.arrayContaining([newer, renamed]));
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual(expect.arrayContaining([newer, renamed]));
  });

  it('migrates a legacy cached event once and keeps the last event deleted across a stale cache reload', async () => {
    const original = createSampleEvent();
    const { reminders: _reminders, is_deleted: _deleted, ...legacy } = original;
    const legacyCache = JSON.stringify([legacy]);
    localStorage.setItem(STORAGE_KEY, legacyCache);
    const ctx = { events: loadStoredEvents() };
    await initStorageEngine(rows => { ctx.events = rows; });
    expect(ctx.events[0]).toMatchObject({ id: original.id, reminders: [], is_deleted: 0 });
    await commitEventChanges(ctx, ctx.events, []);
    localStorage.setItem(STORAGE_KEY, legacyCache);
    await initStorageEngine(rows => { ctx.events = rows; });
    expect(ctx.events).toEqual([]);
    expect(await localDB.getAllEvents()).toEqual([]);
    expect(localStorage.getItem(STORAGE_KEY)).toBe('[]');
  });

  describe('BUG-03: canvas_blocks IndexedDB store, v1->v2 upgrade & CRUD', () => {
    it('creates events, meta, and canvas_blocks object stores with indexes on fresh v2 init', async () => {
      const adapter = new IndexedDBStorageAdapter('BlockoTestFreshDB');
      expect(adapter.getVersion()).toBe(INDEXEDDB_VERSION);
      expect(INDEXEDDB_VERSION).toBe(2);

      await adapter.init();
      const dbState = mockIdb.databases.get('BlockoTestFreshDB');
      expect(dbState).toBeDefined();
      expect(dbState?.version).toBe(2);
      expect(dbState?.stores.has('events')).toBe(true);
      expect(dbState?.stores.has('meta')).toBe(true);
      expect(dbState?.stores.has('canvas_blocks')).toBe(true);

      const blockStore = dbState?.stores.get('canvas_blocks');
      expect(blockStore?.keyPath).toBe('id');
      expect(blockStore?.indexes.has('idx_type')).toBe(true);
      expect(blockStore?.indexes.has('idx_updated_at')).toBe(true);
      expect(blockStore?.indexes.has('idx_is_deleted')).toBe(true);

      await adapter.close();
    });

    it('upgrades existing v1 database to v2 cleanly without losing events or meta data', async () => {
      // Simulate existing v1 database (only events + meta, no canvas_blocks)
      const v1Adapter = new IndexedDBStorageAdapter('BlockoUpgradeDB', 1);
      await new Promise<void>((resolve) => {
        const req = mockIdb.factory.open('BlockoUpgradeDB', 1);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          db?.createObjectStore('events', { keyPath: 'id' });
          db?.createObjectStore('meta', { keyPath: 'key' });
        };
        req.onsuccess = (e) => {
          e.target.result?.close();
          resolve();
        };
      });

      const existingEvent = createSampleEvent({ title: 'v1 存量日程' });
      await v1Adapter.init();
      await v1Adapter.saveEvent(existingEvent);
      await v1Adapter.setMeta('last_cursor', 'cursor-v1');
      await v1Adapter.close();

      expect(mockIdb.databases.get('BlockoUpgradeDB')?.stores.has('canvas_blocks')).toBe(false);

      // Upgrade to v2
      const v2Adapter = new IndexedDBStorageAdapter('BlockoUpgradeDB');
      await v2Adapter.init();

      expect(mockIdb.databases.get('BlockoUpgradeDB')?.version).toBe(2);
      expect(mockIdb.databases.get('BlockoUpgradeDB')?.stores.has('canvas_blocks')).toBe(true);

      // Verify v1 data is intact
      const eventsAfterUpgrade = await v2Adapter.getAllEvents();
      expect(eventsAfterUpgrade).toHaveLength(1);
      expect(eventsAfterUpgrade[0]?.title).toBe('v1 存量日程');
      expect(await v2Adapter.getMeta('last_cursor')).toBe('cursor-v1');

      // Verify new canvas_blocks store works after upgrade
      const block = createSampleCanvasBlock();
      await v2Adapter.saveCanvasBlock(block);
      expect(await v2Adapter.getAllCanvasBlocks()).toHaveLength(1);

      await v2Adapter.close();
    });

    it('persists canvas_blocks across reconnects and supports full CRUD + soft-delete filtering', async () => {
      const adapter1 = new IndexedDBStorageAdapter('BlockoCanvasPersistDB');
      await adapter1.init();

      const noteBlock = createSampleCanvasBlock({
        id: '33333333-3333-4333-8333-333333333333',
        type: 'note_card',
        content: { text: '手账便签' }
      });
      const habitBlock = createSampleCanvasBlock({
        id: '44444444-4444-4444-8444-444444444444',
        type: 'habit_tracker',
        x: 360,
        y: 200,
        content: { habit: '每日晨跑', streak: 14 }
      });
      const deletedBlock = createSampleCanvasBlock({
        id: '55555555-5555-4555-8555-555555555555',
        type: 'countdown',
        is_deleted: 1,
        content: { target: '2027-01-01' }
      });

      await adapter1.saveCanvasBlocks([noteBlock, habitBlock, deletedBlock]);
      await adapter1.close();

      // Reopen adapter (simulating page reload)
      const adapter2 = new IndexedDBStorageAdapter('BlockoCanvasPersistDB');
      await adapter2.init();

      const activeBlocks = await adapter2.getAllCanvasBlocks();
      expect(activeBlocks).toHaveLength(2);
      expect(activeBlocks.map((b) => b.type).sort()).toEqual(['habit_tracker', 'note_card']);

      const allBlocks = await adapter2.getAllCanvasBlocks({ includeDeleted: true });
      expect(allBlocks).toHaveLength(3);

      const single = await adapter2.getCanvasBlock(habitBlock.id);
      expect(single?.content).toEqual({ habit: '每日晨跑', streak: 14 });

      // Update block position
      await adapter2.saveCanvasBlock({ ...habitBlock, x: 500, y: 260, updated_at: Date.now() + 1000 });
      expect((await adapter2.getCanvasBlock(habitBlock.id))?.x).toBe(500);

      // Delete single block
      await adapter2.deleteCanvasBlock(noteBlock.id);
      expect(await adapter2.getCanvasBlock(noteBlock.id)).toBeNull();
      expect(await adapter2.getAllCanvasBlocks()).toHaveLength(1);

      // Clear all canvas blocks
      await adapter2.clearCanvasBlocks();
      expect(await adapter2.getAllCanvasBlocks({ includeDeleted: true })).toHaveLength(0);

      await adapter2.close();
    });

    it('supports IStorageDriver execute/query/transaction contract for cross-driver compatibility', async () => {
      const adapter = new IndexedDBStorageAdapter('BlockoDriverContractDB');
      await adapter.init();
      await adapter.saveEvent(createSampleEvent());
      await adapter.saveCanvasBlock(createSampleCanvasBlock());

      expect(await adapter.query('SELECT * FROM events;')).toHaveLength(1);
      expect(await adapter.query('SELECT * FROM canvas_blocks;')).toHaveLength(1);

      await adapter.transaction(async () => {
        await adapter.execute('DELETE FROM reminders;'); // SQLite-only table: safe no-op
        await adapter.execute('DELETE FROM events;');
        await adapter.execute('DELETE FROM canvas_blocks;');
        await adapter.execute('DELETE FROM categories;'); // SQLite-only table: safe no-op
        await adapter.execute('PRAGMA user_version = 0;');
      });
      await adapter.execute('VACUUM;');

      expect(await adapter.query('SELECT * FROM events;')).toHaveLength(0);
      expect(await adapter.query('SELECT * FROM canvas_blocks;')).toHaveLength(0);

      await adapter.close();
    });
  });

  describe('BUG-01: Complete GDPR physical wipe & zero resurrection after refresh', () => {
    it('shreds IndexedDB stores, deletes BlockoLocalDB, and prevents event/block resurrection on refresh', async () => {
      const secretEvent = createSampleEvent({ title: '绝密并购会议' });
      const secretBlock = createSampleCanvasBlock({ content: { text: '机密目标卡片' } });

      // 1. Seed data across localStorage, sessionStorage, and IndexedDB (events + canvas_blocks + meta)
      await localDB.init();
      await localDB.saveEvent(secretEvent);
      await localDB.saveCanvasBlock(secretBlock);
      await localDB.setMeta('sync_token', 'secret-token-xyz');
      mockLocal.storage.setItem(STORAGE_KEY, JSON.stringify([secretEvent]));
      mockLocal.storage.setItem('blocko_freeboard_positions', JSON.stringify({ c1: { x: 42, y: 88 } }));
      mockLocal.storage.setItem('blocko_custom_skins', JSON.stringify([{ id: 'my-skin' }]));
      mockLocal.storage.setItem('blocko_auth_token_v1', 'jwt-secret');
      mockSession.storage.setItem('draft_note', 'secret-draft');

      // 2. Execute GDPR physical wipe
      await wipeAllLocalData();

      // 3. Assert immediate wipe state
      expect(mockLocal.map.size).toBe(0);
      expect(mockSession.map.size).toBe(0);
      expect(mockIdb.deletedDatabases).toContain('BlockoLocalDB');
      expect(mockIdb.databases.has('BlockoLocalDB')).toBe(false);

      // 4. Simulate page refresh: re-initialize storage engine from scratch
      const onLoadedSpy = vi.fn();
      await initStorageEngine(onLoadedSpy);

      // Zero deleted events or canvas blocks resurrected!
      expect(onLoadedSpy).not.toHaveBeenCalled();
      expect(await localDB.getAllEvents()).toHaveLength(0);
      expect(await localDB.getAllCanvasBlocks({ includeDeleted: true })).toHaveLength(0);
      expect(await localDB.getMeta('sync_token')).toBeNull();
    });

    it('wires Web #btn-wipe-data click handler to shred IndexedDB + localStorage and never resurrect on reload', async () => {
      const listeners: Record<string, Array<() => unknown>> = {};
      const makeEl = (id: string): MockDomElement => {
        const attrs: Record<string, string> = {};
        const el: MockDomElement = {
          id,
          style: { display: 'flex', setProperty: vi.fn(), removeProperty: vi.fn() },
          textContent: '',
          children: [],
          setAttribute: (k: string, v: string) => {
            attrs[k] = v;
          },
          getAttribute: (k: string) => attrs[k] ?? null,
          removeAttribute: (k: string) => {
            delete attrs[k];
          },
          appendChild: (c: MockDomElement) => {
            el.children.push(c);
            return c;
          },
          replaceChildren: (...c: MockDomElement[]) => {
            el.children = [...c];
          },
          addEventListener: (ev: string, fn: () => unknown) => {
            listeners[`${id}:${ev}`] = listeners[`${id}:${ev}`] || [];
            listeners[`${id}:${ev}`]!.push(fn);
          }
        };
        return el;
      };

      const settingsModal = makeEl('settings-modal');
      const wipeBtn = makeEl('btn-wipe-data');
      const viewport = makeEl('blocko-canvas-viewport');
      const elements = new Map<string, MockDomElement>([
        ['settings-modal', settingsModal],
        ['btn-wipe-data', wipeBtn],
        ['blocko-canvas-viewport', viewport]
      ]);

      vi.stubGlobal('document', {
        documentElement: makeEl('html'),
        head: makeEl('head'),
        createElement: (tag: string) => makeEl(tag),
        getElementById: (id: string) => elements.get(id) ?? null,
        querySelectorAll: () => []
      });
      const confirmMock = vi.fn(() => true);
      const alertMock = vi.fn();
      vi.stubGlobal('confirm', confirmMock);
      vi.stubGlobal('alert', alertMock);

      // Seed data in IndexedDB and localStorage
      const userEvent = createSampleEvent({ title: '用户私有日程' });
      await localDB.init();
      await localDB.saveEvent(userEvent);
      await localDB.saveCanvasBlock(createSampleCanvasBlock());
      mockLocal.storage.setItem(STORAGE_KEY, JSON.stringify([userEvent]));
      mockLocal.storage.setItem('blocko_freeboard_positions', '{"a":{"x":10,"y":20}}');

      const { initSkinStoreAndSettings } = await import('../src/modules/skin-settings');
      const ctx: CalendarAppContext = {
        currentYear: 2026,
        currentMonth: 9,
        currentDay: 24,
        currentView: 'month',
        selectedDateKey: '2026-09-24',
        expandedWeekDayKey: null,
        events: [userEvent],
        editingEventId: null,
        activePreview: null,
        activeSkinId: 'default-light'
      };
      const onChanged = vi.fn();
      initSkinStoreAndSettings(ctx, onChanged);

      // Trigger #btn-wipe-data click
      const clickHandlers = listeners['btn-wipe-data:click'] || [];
      expect(clickHandlers.length).toBeGreaterThan(0);
      await Promise.all(clickHandlers.map((fn) => fn()));

      expect(confirmMock).toHaveBeenCalledTimes(1);
      expect(ctx.events).toEqual([]);
      expect(settingsModal.style.display).toBe('none');
      expect(onChanged).toHaveBeenCalledTimes(1);
      expect(alertMock).toHaveBeenCalledWith('本地数据已物理粉碎擦除，应用已恢复初始状态。');

      // Verify both localStorage and IndexedDB are completely empty
      expect(mockLocal.map.size).toBe(0);
      expect(mockIdb.databases.has('BlockoLocalDB')).toBe(false);

      // Simulate page refresh
      const refreshedEvents: CalendarEvent[] = [];
      await initStorageEngine((loaded) => refreshedEvents.push(...loaded));
      expect(refreshedEvents).toHaveLength(0);
      expect(await localDB.getAllEvents()).toHaveLength(0);
      expect(await localDB.getAllCanvasBlocks({ includeDeleted: true })).toHaveLength(0);
    });

    it('supports DataPrivacyManager directly with IndexedDBStorageAdapter', async () => {
      const adapter = new IndexedDBStorageAdapter('BlockoPrivacyDirectDB');
      await adapter.init();
      await adapter.saveEvent(createSampleEvent());
      await adapter.saveCanvasBlock(createSampleCanvasBlock());
      await adapter.setMeta('k', 'v');

      const manager = new DataPrivacyManager(adapter);
      await manager.shredAllLocalData();

      expect(mockIdb.deletedDatabases).toContain('BlockoPrivacyDirectDB');
      expect(mockIdb.databases.has('BlockoPrivacyDirectDB')).toBe(false);

      // Re-opening yields empty stores
      await adapter.init();
      expect(await adapter.getAllEvents()).toHaveLength(0);
      expect(await adapter.getAllCanvasBlocks({ includeDeleted: true })).toHaveLength(0);
      expect(await adapter.getMeta('k')).toBeNull();
      await adapter.close();
    });

    it('clears IndexedDB events when saveStoredEvents([]) is called and allows saving new events post-wipe', async () => {
      const evt = createSampleEvent({ title: '临时日程' });
      await localDB.init();
      saveStoredEvents([evt]);
      await new Promise((r) => setTimeout(r, 10));
      expect(await localDB.getAllEvents()).toHaveLength(1);

      // Clear all events manually -> IndexedDB cleared & loadStoredEvents stays empty
      saveStoredEvents([]);
      await new Promise((r) => setTimeout(r, 10));
      expect(await localDB.getAllEvents()).toHaveLength(0);
      expect(loadStoredEvents()).toEqual([]);

      // Full physical wipe, then create a brand new event without refreshing
      await wipeAllLocalData();
      const postWipeEvent = createSampleEvent({
        id: '99999999-9999-4999-8999-999999999999',
        title: '擦除后新建日程'
      });
      saveStoredEvents([postWipeEvent]);
      await new Promise((r) => setTimeout(r, 10));

      const storedAfter = await localDB.getAllEvents();
      expect(storedAfter).toHaveLength(1);
      expect(storedAfter[0]?.title).toBe('擦除后新建日程');
    });
  });
});
