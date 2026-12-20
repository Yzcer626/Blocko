import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CalendarOperationService,
  generateUUID,
  type CalendarEvent
} from '@blocko/core';
import {
  IndexedDBStorageAdapter,
  createClientOperationStore,
  createSyncManager,
  type ReconcileRequestPayload,
  type ReconcileResponseData,
  type SyncAuthSnapshot,
  type SyncAuthState
} from '@blocko/ui';
import { initDatabase, closeDatabase, getDatabase } from '../../server/src/db/database';
import { signJwt } from '../../server/src/auth/crypto';
import { app } from '../../server/src/index';

interface MockStore {
  keyPath: string;
  records: Map<string, Record<string, unknown>>;
}

function createInMemoryIdbFactory() {
  const databases = new Map<string, { version: number; stores: Map<string, MockStore> }>();
  const deletedDatabases: string[] = [];

  function makeHandle(store: MockStore) {
    return {
      createIndex: () => ({}),
      get: (key: string) => {
        const req: { result: unknown; error: unknown; onsuccess: ((ev: unknown) => void) | null; onerror: ((ev: unknown) => void) | null } = {
          result: undefined,
          error: null,
          onsuccess: null,
          onerror: null
        };
        queueMicrotask(() => {
          const v = store.records.get(key);
          req.result = v !== undefined ? structuredClone(v) : undefined;
          req.onsuccess?.({ target: req });
        });
        return req;
      },
      getAll: () => {
        const req: { result: unknown[]; error: unknown; onsuccess: ((ev: unknown) => void) | null; onerror: ((ev: unknown) => void) | null } = {
          result: [],
          error: null,
          onsuccess: null,
          onerror: null
        };
        queueMicrotask(() => {
          req.result = Array.from(store.records.values()).map(v => structuredClone(v));
          req.onsuccess?.({ target: req });
        });
        return req;
      },
      put: (val: Record<string, unknown>) => {
        const req: { result: unknown; error: unknown; onsuccess: ((ev: unknown) => void) | null; onerror: ((ev: unknown) => void) | null } = {
          result: undefined,
          error: null,
          onsuccess: null,
          onerror: null
        };
        store.records.set(String(val[store.keyPath]), structuredClone(val));
        queueMicrotask(() => req.onsuccess?.({ target: req }));
        return req;
      },
      delete: (key: string) => {
        const req: { result: unknown; error: unknown; onsuccess: ((ev: unknown) => void) | null; onerror: ((ev: unknown) => void) | null } = {
          result: undefined,
          error: null,
          onsuccess: null,
          onerror: null
        };
        store.records.delete(key);
        queueMicrotask(() => req.onsuccess?.({ target: req }));
        return req;
      },
      clear: () => {
        const req: { result: unknown; error: unknown; onsuccess: ((ev: unknown) => void) | null; onerror: ((ev: unknown) => void) | null } = {
          result: undefined,
          error: null,
          onsuccess: null,
          onerror: null
        };
        store.records.clear();
        queueMicrotask(() => req.onsuccess?.({ target: req }));
        return req;
      }
    };
  }

  return {
    databases,
    deletedDatabases,
    factory: {
      open(name: string, version = 1) {
        const req: {
          result: unknown;
          error: unknown;
          onsuccess: ((ev: unknown) => void) | null;
          onerror: ((ev: unknown) => void) | null;
          onupgradeneeded: ((ev: unknown) => void) | null;
        } = { result: null, error: null, onsuccess: null, onerror: null, onupgradeneeded: null };
        queueMicrotask(() => {
          let state = databases.get(name);
          const isNew = !state;
          if (!state) {
            state = { version: 0, stores: new Map() };
            databases.set(name, state);
          }
          const conn = {
            objectStoreNames: {
              contains: (s: string) => state!.stores.has(s),
              [Symbol.iterator]: function* () {
                for (const k of state!.stores.keys()) yield k;
              }
            },
            onversionchange: null,
            createObjectStore: (storeName: string, opts: { keyPath: string }) => {
              const s: MockStore = { keyPath: opts.keyPath, records: new Map() };
              state!.stores.set(storeName, s);
              return makeHandle(s);
            },
            transaction: (storeNames: string | string[]) => {
              const names = Array.isArray(storeNames) ? storeNames : [storeNames];
              let aborted = false;
              const snapshotBefore = new Map<string, Map<string, Record<string, unknown>>>();
              for (const n of names) {
                const st = state!.stores.get(n);
                if (st) snapshotBefore.set(n, structuredClone(st.records));
              }
              const tx: {
                error: unknown;
                oncomplete: (() => void) | null;
                onabort: (() => void) | null;
                onerror: (() => void) | null;
                abort: () => void;
                objectStore: (sName: string) => ReturnType<typeof makeHandle>;
              } = {
                error: null,
                oncomplete: null,
                onabort: null,
                onerror: null,
                abort: () => {
                  aborted = true;
                  for (const [n, prev] of snapshotBefore.entries()) {
                    const st = state!.stores.get(n);
                    if (st) st.records = prev;
                  }
                },
                objectStore: (sName: string) => {
                  const st = state!.stores.get(sName);
                  if (!st || !names.includes(sName)) throw new Error(`Missing store ${sName}`);
                  return makeHandle(st);
                }
              };
              queueMicrotask(() =>
                queueMicrotask(() => {
                  if (aborted) tx.onabort?.();
                  else tx.oncomplete?.();
                })
              );
              return tx;
            },
            close: () => {}
          };
          req.result = conn;
          if (isNew || version > state.version) {
            state.version = version;
            req.onupgradeneeded?.({ target: req });
          }
          req.onsuccess?.({ target: req });
        });
        return req;
      },
      deleteDatabase(name: string) {
        const req: { result: unknown; error: unknown; onsuccess: ((ev: unknown) => void) | null; onerror: ((ev: unknown) => void) | null; onblocked: ((ev: unknown) => void) | null } = {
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
    }
  };
}

function makeFakeAuth(userId: string, token: string): SyncAuthState {
  const snapshot: SyncAuthSnapshot = {
    isAuthenticated: true,
    user: { id: userId },
    token,
    syncStatus: 'idle'
  };
  return {
    getState: () => snapshot,
    subscribe: () => () => {},
    setSyncStatus: status => {
      snapshot.syncStatus = status;
    },
    setLastSyncedAt: () => {}
  };
}

async function serverReconcile(
  path: '/api/sync/reconcile' | '/api/sync/reconcile-series',
  token: string,
  payload: ReconcileRequestPayload
): Promise<ReconcileResponseData> {
  const res = await app.request(path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error(`Sync failed: ${res.status}`);
  return (await res.json()) as ReconcileResponseData;
}

describe('Cross-client sync convergence and transactional operation receipts', () => {
  let mockIdb: ReturnType<typeof createInMemoryIdbFactory>;

  beforeEach(() => {
    closeDatabase();
    initDatabase(':memory:');
    mockIdb = createInMemoryIdbFactory();
    vi.stubGlobal('indexedDB', mockIdb.factory);
    vi.stubGlobal('navigator', { onLine: true });
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
      clear: () => {}
    });
  });

  afterEach(() => {
    closeDatabase();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('converges to 0 active events on both A and B after A creates+uploads -> B pulls -> A offline undoes -> both reconnect and sync twice', async () => {
    const db = getDatabase();
    const userId = 'user-convergence-1';
    db.prepare(
      'INSERT INTO users (id, phone, nickname, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
    ).run(userId, '13800001111', '双端测试', 1000, 1000);
    const token = signJwt({ userId, phone: '13800001111', nickname: '双端测试' }, 3600);

    const dbA = new IndexedDBStorageAdapter('ClientADB');
    const dbB = new IndexedDBStorageAdapter('ClientBDB');
    await dbA.init();
    await dbB.init();

    const ctxA: { events: CalendarEvent[] } = { events: [] };
    const ctxB: { events: CalendarEvent[] } = { events: [] };

    const authA = makeFakeAuth(userId, token);
    const authB = makeFakeAuth(userId, token);

    const syncA = createSyncManager({
      storageKey: 'client_a_events',
      getLocalDB: () => dbA,
      getAuthState: () => authA,
      requestReconcile: serverReconcile
    });
    const syncB = createSyncManager({
      storageKey: 'client_b_events',
      getLocalDB: () => dbB,
      getAuthState: () => authB,
      requestReconcile: serverReconcile
    });

    const serviceA = new CalendarOperationService({
      store: createClientOperationStore({
        storageKey: 'client_a_events',
        db: dbA,
        ctx: ctxA
      })
    });

    const now = 1_796_200_000_000;
    const evt: CalendarEvent = {
      id: generateUUID(),
      title: '需要跨端撤销的日程',
      start_timestamp: now,
      end_timestamp: now + 3_600_000,
      is_all_day: false,
      reminders: [{ minutes_before: 10 }],
      category_id: 'work',
      status: 'CONFIRMED',
      created_at: now,
      updated_at: now,
      is_deleted: 0
    };

    // 1. A creates locally and uploads
    const createRes = await serviceA.createEvent({
      operationId: 'create-on-a',
      ownerId: userId,
      event: evt
    });
    expect(createRes.status).toBe('committed');
    expect((await syncA.sync()).success).toBe(true);

    // 2. B pulls the uploaded event
    expect((await syncB.sync()).success).toBe(true);
    const bEventsAfterPull = (await dbB.getAllEvents()).filter(e => e.is_deleted === 0);
    expect(bEventsAfterPull.map(e => e.id)).toEqual([evt.id]);

    // 3. A goes offline and undoes the creation
    vi.stubGlobal('navigator', { onLine: false });
    const undoRes = await serviceA.undoOperation({
      operationId: 'undo:create-on-a',
      ownerId: userId,
      targetId: evt.id,
      expectedAfter: evt,
      restoreBefore: null
    });
    expect(undoRes.status).toBe('committed');
    expect((await syncA.sync()).success).toBe(false);

    // 4. Both reconnect and sync two rounds each -> both must converge to 0 active events
    vi.stubGlobal('navigator', { onLine: true });
    expect((await syncA.sync()).success).toBe(true);
    expect((await syncB.sync()).success).toBe(true);
    expect((await syncA.sync()).success).toBe(true);
    expect((await syncB.sync()).success).toBe(true);

    const activeA = (await dbA.getAllEvents()).filter(e => e.is_deleted === 0);
    const activeB = (await dbB.getAllEvents()).filter(e => e.is_deleted === 0);
    expect(activeA).toHaveLength(0);
    expect(activeB).toHaveLength(0);

    await dbA.close();
    await dbB.close();
  });

  it('rolls back both events and receipt atomically on transaction failure and shreds receipts on wipe', async () => {
    const adapter = new IndexedDBStorageAdapter('AtomicTxDB');
    await adapter.init();
    const ctx: { events: CalendarEvent[] } = { events: [] };
    const opStore = createClientOperationStore({
      storageKey: 'atomic_events',
      db: adapter,
      ctx
    });
    const service = new CalendarOperationService({ store: opStore });

    const now = 1_796_200_000_000;
    const evt: CalendarEvent = {
      id: generateUUID(),
      title: '原子性日程',
      start_timestamp: now,
      end_timestamp: now + 1_800_000,
      is_all_day: false,
      reminders: [],
      category_id: 'work',
      status: 'CONFIRMED',
      created_at: now,
      updated_at: now,
      is_deleted: 0
    };

    // Abort mid-transaction after mutating events and receipt
    await expect(
      adapter.runOperationTransaction('op_receipt:guest:boom', tx => {
        tx.setEvents([evt]);
        tx.putReceipt('op_receipt:guest:boom', {
          operationId: 'boom',
          ownerId: 'guest',
          action: 'create_event',
          argsDigest: 'd',
          targetId: evt.id,
          before: null,
          after: evt,
          committedAt: now
        });
        throw new Error('simulated crash');
      })
    ).rejects.toThrow('simulated crash');

    expect(await adapter.getAllEvents()).toHaveLength(0);
    expect(await adapter.getOperationReceipt('op_receipt:guest:boom')).toBeNull();

    // Commit valid operation and verify shredAll wipes both events and receipt
    const okRes = await service.createEvent({
      operationId: 'ok-1',
      ownerId: 'guest',
      event: evt
    });
    expect(okRes.status).toBe('committed');
    expect(await service.getReceipt('guest', 'ok-1')).not.toBeNull();

    await adapter.shredAll();
    expect(mockIdb.deletedDatabases).toContain('AtomicTxDB');
    expect(await adapter.getAllEvents()).toHaveLength(0);
    expect(await adapter.getOperationReceipt('op_receipt:guest:ok-1')).toBeNull();
  });
});
