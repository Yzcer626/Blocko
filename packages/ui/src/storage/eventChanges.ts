import {
  CalendarEventSchema,
  seriesRangeEdits,
  seriesRangeState,
  type CalendarEvent,
  type CalendarOperationReceipt,
  type CalendarTransactionContext,
  type ICalendarOperationStore,
  type SeriesRangePreview
} from '@blocko/core';

export class CalendarEditConflict extends Error {
  constructor(readonly current: CalendarEvent[]) {
    super('日程已变更，此操作未保存。请重新打开最新日程。');
  }
}

type EditEvents = (current: CalendarEvent[]) => CalendarEvent[];

export function editIndexedEvents(db: IDBDatabase, edit: EditEvents, migrating: boolean): Promise<CalendarEvent[]> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['events', 'meta'], 'readwrite');
    const store = tx.objectStore('events');
    const meta = tx.objectStore('meta');
    const initialized = migrating ? meta.get('events_initialized') : undefined;
    const read = store.getAll();
    let result: CalendarEvent[];
    read.onsuccess = () => {
      try {
        const current: CalendarEvent[] = [];
        for (const row of read.result) {
          const parsed = CalendarEventSchema.safeParse(row);
          if (parsed.success) current.push(parsed.data);
        }
        result = initialized?.result ? current : edit(current);
        const next = new Map(result.map(row => [row.id, row]));
        for (const row of current) {
          if (!next.has(row.id)) store.delete(row.id);
          else if (next.get(row.id) === row) next.delete(row.id);
        }
        for (const row of next.values()) store.put(row);
        if (!current.length || !result.length) meta.put({ key: 'events_initialized', value: true });
      } catch (error) {
        tx.abort?.();
        reject(error);
      }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error ?? new Error('日程写入事务已中止'));
    tx.onerror = () => reject(tx.error);
  });
}

/**
 * Execute an operation's read-receipt, validate, write-events and write-receipt
 * inside a single IndexedDB readwrite transaction over `events` and `meta`.
 */
export function runIndexedOperationTransaction<T>(
  db: IDBDatabase,
  receiptKey: string | undefined,
  action: (tx: CalendarTransactionContext) => T
): Promise<T> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (err: unknown) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    try {
      const tx = db.transaction(['events', 'meta'], 'readwrite');
      const store = tx.objectStore('events');
      const meta = tx.objectStore('meta');
      const eventsReq = store.getAll();
      const receiptReq = receiptKey ? meta.get(receiptKey) : undefined;

      let pendingReads = receiptReq ? 2 : 1;
      let outcome!: T;

      const onReadDone = () => {
        pendingReads -= 1;
        if (pendingReads > 0 || settled) return;

        try {
          const current: CalendarEvent[] = [];
          for (const row of eventsReq.result || []) {
            const parsed = CalendarEventSchema.safeParse(row);
            if (parsed.success) current.push(parsed.data);
          }

          const existingReceipt =
            (receiptReq?.result as { value?: CalendarOperationReceipt } | undefined)?.value ?? null;
          let eventsDirty = false;
          let nextEvents = current;
          const pendingReceipt: { entry: { key: string; value: CalendarOperationReceipt } | null } = {
            entry: null
          };

          const opTx: CalendarTransactionContext = {
            getEvents: () => structuredClone(nextEvents),
            setEvents: events => {
              nextEvents = structuredClone(events);
              eventsDirty = true;
            },
            getReceipt: key => {
              if (pendingReceipt.entry && pendingReceipt.entry.key === key) {
                return structuredClone(pendingReceipt.entry.value);
              }
              if (key === receiptKey && existingReceipt) {
                return structuredClone(existingReceipt);
              }
              return null;
            },
            putReceipt: (key, receipt) => {
              pendingReceipt.entry = { key, value: structuredClone(receipt) };
            }
          };

          outcome = action(opTx);

          if (eventsDirty) {
            const currentById = new Map(current.map(row => [row.id, row]));
            const nextById = new Map(nextEvents.map(row => [row.id, row]));
            for (const row of current) {
              if (!nextById.has(row.id)) {
                store.delete(row.id);
              }
            }
            for (const row of nextById.values()) {
              const prev = currentById.get(row.id);
              if (!prev || !equalRecord(prev, row)) {
                store.put(row);
              }
            }
            if (!current.length || !nextEvents.length) {
              meta.put({ key: 'events_initialized', value: true });
            }
          }

          if (pendingReceipt.entry) {
            meta.put({
              key: pendingReceipt.entry.key,
              value: pendingReceipt.entry.value,
              updated_at: pendingReceipt.entry.value.committedAt
            });
          }
        } catch (error) {
          tx.abort?.();
          fail(error);
        }
      };

      eventsReq.onsuccess = onReadDone;
      eventsReq.onerror = () => fail(eventsReq.error ?? new Error('读取日程失败'));
      if (receiptReq) {
        receiptReq.onsuccess = onReadDone;
        receiptReq.onerror = () => fail(receiptReq.error ?? new Error('读取操作回执失败'));
      }

      tx.oncomplete = () => {
        if (!settled) {
          settled = true;
          resolve(outcome);
        }
      };
      tx.onabort = () => fail(tx.error ?? new Error('日程写入事务已中止'));
      tx.onerror = () => fail(tx.error ?? new Error('日程写入事务失败'));
    } catch (err) {
      fail(err);
    }
  });
}

function equalRecord(a?: CalendarEvent, b?: CalendarEvent): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  // Normalize optional fields, defaults and property order from older clients.
  return JSON.stringify(CalendarEventSchema.parse(a)) === JSON.stringify(CalendarEventSchema.parse(b));
}

export interface ClientOperationStoreDB {
  runOperationTransaction<T>(
    receiptKey: string | undefined,
    action: (tx: CalendarTransactionContext) => T
  ): Promise<T>;
  getOperationReceipt(receiptKey: string): Promise<CalendarOperationReceipt | null>;
}

export interface CreateClientOperationStoreOptions {
  storageKey: string;
  db: ClientOperationStoreDB;
  ctx: { events: CalendarEvent[] };
  onCommitted?: () => void;
}

const fallbackReceiptMemory = new Map<string, CalendarOperationReceipt>();

export function createClientOperationStore(
  options: CreateClientOperationStoreOptions
): ICalendarOperationStore {
  const { storageKey, db, ctx, onCommitted } = options;
  const receiptStorageKey = (receiptKey: string) => `${storageKey}__receipt:${receiptKey}`;

  function readFallbackReceipt(receiptKey: string): CalendarOperationReceipt | null {
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem(receiptStorageKey(receiptKey));
        if (raw) return JSON.parse(raw) as CalendarOperationReceipt;
      }
    } catch {
      // ignore localStorage read errors
    }
    return fallbackReceiptMemory.get(receiptKey) ?? null;
  }

  function writeFallbackReceipt(receiptKey: string, receipt: CalendarOperationReceipt): void {
    fallbackReceiptMemory.set(receiptKey, structuredClone(receipt));
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(receiptStorageKey(receiptKey), JSON.stringify(receipt));
      }
    } catch {
      // ignore QuotaExceededError on fallback cache
    }
  }

  return {
    async getReceipt(receiptKey: string): Promise<CalendarOperationReceipt | null> {
      if (typeof indexedDB !== 'undefined') {
        return db.getOperationReceipt(receiptKey);
      }
      return readFallbackReceipt(receiptKey);
    },

    async commitTransaction<T>(
      receiptKey: string | undefined,
      action: (tx: CalendarTransactionContext) => T
    ): Promise<T> {
      if (typeof indexedDB !== 'undefined') {
        let dirtyEvents: CalendarEvent[] | null = null;
        const result = await db.runOperationTransaction(receiptKey, tx => {
          const wrappedTx: CalendarTransactionContext = {
            getEvents: () => tx.getEvents(),
            setEvents: events => {
              dirtyEvents = structuredClone(events);
              tx.setEvents(events);
            },
            getReceipt: key => tx.getReceipt(key),
            putReceipt: (key, receipt) => tx.putReceipt(key, receipt)
          };
          return action(wrappedTx);
        });
        if (dirtyEvents) {
          ctx.events = dirtyEvents;
          try {
            if (typeof localStorage !== 'undefined') {
              localStorage.setItem(storageKey, JSON.stringify(dirtyEvents));
            }
          } catch (error) {
            console.warn('[EventStore] Cannot cache committed events', error);
          }
          onCommitted?.();
        }
        return result;
      }

      const runFallback = () => {
        let nextEvents: CalendarEvent[];
        try {
          const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(storageKey) : null;
          nextEvents = raw ? (JSON.parse(raw) as CalendarEvent[]) : structuredClone(ctx.events);
        } catch {
          nextEvents = structuredClone(ctx.events);
        }

        let dirty = false;
        const pendingReceipt: { entry: { key: string; value: CalendarOperationReceipt } | null } = {
          entry: null
        };
        const existingReceipt = receiptKey ? readFallbackReceipt(receiptKey) : null;

        const tx: CalendarTransactionContext = {
          getEvents: () => structuredClone(nextEvents),
          setEvents: events => {
            nextEvents = structuredClone(events);
            dirty = true;
          },
          getReceipt: key => {
            if (pendingReceipt.entry && pendingReceipt.entry.key === key) {
              return structuredClone(pendingReceipt.entry.value);
            }
            if (key === receiptKey && existingReceipt) {
              return structuredClone(existingReceipt);
            }
            return readFallbackReceipt(key);
          },
          putReceipt: (key, receipt) => {
            pendingReceipt.entry = { key, value: structuredClone(receipt) };
          }
        };

        const outcome = action(tx);
        if (dirty) {
          if (typeof localStorage !== 'undefined') {
            localStorage.setItem(storageKey, JSON.stringify(nextEvents));
          }
          ctx.events = nextEvents;
        }
        if (pendingReceipt.entry) {
          writeFallbackReceipt(pendingReceipt.entry.key, pendingReceipt.entry.value);
        }
        if (dirty) {
          onCommitted?.();
        }
        return outcome;
      };

      if (typeof navigator !== 'undefined' && navigator.locks) {
        return navigator.locks.request(storageKey, runFallback);
      }
      return runFallback();
    }
  };
}

function applyEventChangesSnapshot(
  before: CalendarEvent[],
  after: CalendarEvent[],
  current: CalendarEvent[],
  validateCurrent?: (events: CalendarEvent[]) => boolean
): CalendarEvent[] {
  const old = new Map(before.map(row => [row.id, row]));
  const next = new Map(after.map(row => [row.id, row]));
  const touched = [...new Set([...old.keys(), ...next.keys()])].filter(
    id => !equalRecord(old.get(id), next.get(id))
  );
  if (validateCurrent && !validateCurrent(current)) throw new CalendarEditConflict(current);
  const merged = new Map(current.map(row => [row.id, row]));
  for (const id of touched) {
    if (!equalRecord(merged.get(id), old.get(id))) throw new CalendarEditConflict(current);
    const row = next.get(id);
    if (row) merged.set(id, row);
    else merged.delete(id);
  }
  return [...merged.values()];
}

export function commitLocalStorageEventChanges(
  storageKey: string,
  ctx: { events: CalendarEvent[] },
  before: CalendarEvent[],
  after: CalendarEvent[],
  validateCurrent?: (events: CalendarEvent[]) => boolean
): void {
  try {
    const raw = localStorage.getItem(storageKey);
    const rows = applyEventChangesSnapshot(
      before,
      after,
      raw ? JSON.parse(raw) : ctx.events,
      validateCurrent
    );
    localStorage.setItem(storageKey, JSON.stringify(rows));
    ctx.events = rows;
  } catch (error) {
    if (error instanceof CalendarEditConflict) ctx.events = error.current;
    throw error;
  }
}

/** Only IDs changed between the supplied snapshots participate in this edit. */
export async function commitStoredEventChanges(
  storageKey: string, editEvents: (edit: EditEvents) => Promise<CalendarEvent[]>,
  ctx: { events: CalendarEvent[] }, before: CalendarEvent[], after: CalendarEvent[],
  validateCurrent?: (events: CalendarEvent[]) => boolean
): Promise<void> {
  const apply = (current: CalendarEvent[]) =>
    applyEventChangesSnapshot(before, after, current, validateCurrent);
  try {
    if (typeof indexedDB !== 'undefined') {
      const committed = await editEvents(apply);
      ctx.events = committed;
      // IndexedDB is already durable. A full localStorage cache must not report a failed edit.
      try { localStorage.setItem(storageKey, JSON.stringify(committed)); }
      catch (error) { console.warn('[EventStore] Cannot cache committed events', error); }
    } else {
      const save = () => commitLocalStorageEventChanges(storageKey, ctx, before, after, validateCurrent);
      if (typeof navigator !== 'undefined' && navigator.locks) await navigator.locks.request(storageKey, save);
      else save();
    }
  } catch (error) {
    if (error instanceof CalendarEditConflict) ctx.events = error.current;
    throw error;
  }
}

type CalendarContext = { events: CalendarEvent[] };
type CommitChanges = (ctx: CalendarContext, before: CalendarEvent[], after: CalendarEvent[],
  validateCurrent: (rows: CalendarEvent[]) => boolean) => Promise<void>;

export function createSeriesRangeHandler(ctx: CalendarContext, timezone: string, commit: CommitChanges,
  syncReminders: (event: CalendarEvent) => void, refresh: () => void) {
  return async (preview: SeriesRangePreview, undoFrom?: string): Promise<string> => {
    if (undoFrom === undefined && preview.shift && preview.shift.timezone !== timezone) {
      throw new Error('日历时区已变化，请在当前时区重新预览。');
    }
    const rows = ctx.events;
    const guard = (current: CalendarEvent[]) => seriesRangeState(current, preview) === (undoFrom ?? preview.before) &&
      (undoFrom !== undefined || current.find(e => e.id === preview.parentId)?.title === preview.title);
    if (!guard(rows)) throw new Error('系列或改期场次已变更，本次操作未执行。');
    const changed = seriesRangeEdits(rows, preview, undoFrom !== undefined);
    const ids = new Set(changed.map(e => e.id));
    await commit(ctx, rows.filter(e => ids.has(e.id)), changed, guard);
    for (const event of changed) syncReminders(event);
    refresh();
    return seriesRangeState(ctx.events, preview);
  };
}
