import { CalendarEventSchema, type CalendarEvent } from '../models/event';
import { DEFAULT_TIMEZONE } from './timezone';
import {
  detectConflicts,
  findFreeIntervalsAcrossDays,
  searchEvents,
  type ConflictDetail,
  type ExpandedEventOccurrence,
  type SearchEventsOptions,
  type TimeInterval
} from '../scheduling/index';

export type CalendarOperationAction =
  | 'create_event'
  | 'update_event'
  | 'cancel_event'
  | 'delete_event'
  | 'undo_operation'
  | 'event_plan'
  | 'occurrence_change'
  | 'occurrence_undo';

export interface CalendarOperationReceipt {
  operationId: string;
  ownerId: string;
  action: CalendarOperationAction;
  argsDigest: string;
  targetId: string;
  occurrenceStart?: number;
  before: CalendarEvent | null;
  after: CalendarEvent | null;
  committedAt: number;
  /** Preserve the selected result of a group when replaying a composed request. */
  plan?: CalendarPlanOutcome;
}

interface CalendarPlanOutcome {
  changes: CalendarOperationReceipt[];
  stepResults: unknown[];
}

export interface CalendarTransactionContext {
  getEvents(): CalendarEvent[];
  setEvents(events: CalendarEvent[]): void;
  getReceipt(receiptKey: string): CalendarOperationReceipt | null;
  putReceipt(receiptKey: string, receipt: CalendarOperationReceipt): void;
}

export interface ICalendarOperationStore {
  commitTransaction<T>(
    receiptKey: string | undefined,
    action: (tx: CalendarTransactionContext) => T
  ): Promise<T>;
  getReceipt(receiptKey: string): Promise<CalendarOperationReceipt | null>;
}

export type CalendarOperationStatus =
  | 'committed'
  | 'replayed'
  | 'conflict'
  | 'not_found'
  | 'invalid_arguments'
  | 'operation_key_mismatch'
  | 'unsupported';

export interface CalendarOperationResult {
  status: CalendarOperationStatus;
  receipt?: CalendarOperationReceipt;
  current?: CalendarEvent | null;
  events?: CalendarEvent[];
  message?: string;
}

export interface SearchEventsQueryResult {
  items: ExpandedEventOccurrence[];
  truncated: boolean;
  uniqueTarget: ExpandedEventOccurrence | null;
}

export interface FindFreeSlotsQueryOptions {
  startDate: string;
  endDate: string;
  dailyStartTime: string;
  dailyEndTime: string;
  minDurationMs?: number;
  timezone?: string;
}

export function makeReceiptKey(ownerId: string, operationId: string): string {
  const normalizedOwner = ownerId.trim() || 'guest';
  return `op_receipt:${normalizedOwner}:${operationId.trim()}`;
}

function canonicalizeValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value && typeof value === 'object') {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const child = (value as Record<string, unknown>)[key];
      if (child !== undefined) {
        sorted[key] = canonicalizeValue(child);
      }
    }
    return sorted;
  }
  return value;
}

export function isSameCalendarEvent(
  a: CalendarEvent | null | undefined,
  b: CalendarEvent | null | undefined
): boolean {
  if (!a || !b) return (a ?? null) === (b ?? null);
  const parsedA = CalendarEventSchema.safeParse(a);
  const parsedB = CalendarEventSchema.safeParse(b);
  if (!parsedA.success || !parsedB.success) {
    return JSON.stringify(canonicalizeValue(a)) === JSON.stringify(canonicalizeValue(b));
  }
  return (
    JSON.stringify(canonicalizeValue(parsedA.data)) ===
    JSON.stringify(canonicalizeValue(parsedB.data))
  );
}

export function computeOperationArgsDigest(action: CalendarOperationAction, payload: unknown): string {
  const raw = JSON.stringify(canonicalizeValue({ action, payload }));
  // FNV-1a 32-bit hash for synchronous cross-platform deterministic digest
  let hash = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    hash ^= raw.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${action}:${(hash >>> 0).toString(16).padStart(8, '0')}:${raw.length}`;
}

function normalizeOwnerId(ownerId?: string): string {
  const trimmed = ownerId?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : 'guest';
}

function findActiveById(events: CalendarEvent[], id: string): CalendarEvent | null {
  return events.find(event => event.id === id && event.is_deleted !== 1) ?? null;
}

export class InMemoryCalendarOperationStore implements ICalendarOperationStore {
  private events: CalendarEvent[];
  private receipts = new Map<string, CalendarOperationReceipt>();

  constructor(initialEvents: CalendarEvent[] = []) {
    this.events = structuredClone(initialEvents);
  }

  getSnapshot(): CalendarEvent[] {
    return structuredClone(this.events);
  }

  async getReceipt(receiptKey: string): Promise<CalendarOperationReceipt | null> {
    const found = this.receipts.get(receiptKey);
    return found ? structuredClone(found) : null;
  }

  async commitTransaction<T>(
    receiptKey: string | undefined,
    action: (tx: CalendarTransactionContext) => T
  ): Promise<T> {
    let nextEvents = structuredClone(this.events);
    const pendingReceipt: { entry: { key: string; value: CalendarOperationReceipt } | null } = {
      entry: null
    };
    const existingReceipt = receiptKey ? this.receipts.get(receiptKey) ?? null : null;

    const tx: CalendarTransactionContext = {
      getEvents: () => structuredClone(nextEvents),
      setEvents: events => {
        nextEvents = structuredClone(events);
      },
      getReceipt: key => {
        if (pendingReceipt.entry && pendingReceipt.entry.key === key) {
          return structuredClone(pendingReceipt.entry.value);
        }
        const found = key === receiptKey ? existingReceipt : this.receipts.get(key) ?? null;
        return found ? structuredClone(found) : null;
      },
      putReceipt: (key, receipt) => {
        pendingReceipt.entry = { key, value: structuredClone(receipt) };
      }
    };

    const result = action(tx);
    this.events = nextEvents;
    if (pendingReceipt.entry) {
      this.receipts.set(pendingReceipt.entry.key, pendingReceipt.entry.value);
    }
    return result;
  }
}

export interface CalendarOperationServiceOptions {
  store: ICalendarOperationStore;
  clock?: () => number;
}

export class CalendarOperationService {
  private readonly store: ICalendarOperationStore;
  private readonly clock: () => number;

  constructor(options: CalendarOperationServiceOptions) {
    this.store = options.store;
    this.clock = options.clock ?? (() => Date.now());
  }

  searchEvents(events: CalendarEvent[], query: SearchEventsOptions): SearchEventsQueryResult {
    const requestedLimit = query.limit;
    const probeLimit =
      requestedLimit !== undefined && requestedLimit >= 0 ? requestedLimit + 1 : undefined;
    const raw = searchEvents(events, {
      ...query,
      ...(probeLimit !== undefined ? { limit: probeLimit } : {})
    });
    const truncated =
      requestedLimit !== undefined && requestedLimit >= 0 && raw.length > requestedLimit;
    const items = truncated ? raw.slice(0, requestedLimit) : raw;
    const uniqueEventIds = new Set(items.map(item => item.event.id));
    const uniqueTarget = items.length === 1 || uniqueEventIds.size === 1 ? items[0] ?? null : null;
    return { items, truncated, uniqueTarget };
  }

  findFreeSlots(events: CalendarEvent[], options: FindFreeSlotsQueryOptions): TimeInterval[] {
    return findFreeIntervalsAcrossDays(
      events,
      options.startDate,
      options.endDate,
      options.dailyStartTime,
      options.dailyEndTime,
      options.minDurationMs ?? 0,
      options.timezone ?? DEFAULT_TIMEZONE
    );
  }

  checkConflicts(
    events: CalendarEvent[],
    startTimestamp: number,
    endTimestamp: number,
    excludeEventId?: string,
    timezone: string = DEFAULT_TIMEZONE
  ): ConflictDetail[] {
    return detectConflicts(events, startTimestamp, endTimestamp, excludeEventId, timezone);
  }

  async getReceipt(ownerId: string, operationId: string): Promise<CalendarOperationReceipt | null> {
    if (!operationId.trim()) return null;
    return this.store.getReceipt(makeReceiptKey(normalizeOwnerId(ownerId), operationId));
  }

  /** Stage local actions through the usual event methods, then commit their
   * before/after images and one receipt in a single storage transaction. */
  async commitEventPlan(input: {
    ownerId: string;
    operationId: string;
    request: unknown;
    conflictCheckZone?: string;
    /** Recheck lookups whose result also depends on an event being absent. */
    verifySnapshot?: (current: CalendarEvent[]) => boolean;
    events: CalendarEvent[];
    prepare: (staged: CalendarOperationService) => Promise<CalendarPlanOutcome & {
      readIds: ReadonlySet<string>;
    }>;
  }): Promise<CalendarOperationResult> {
    const ownerId = normalizeOwnerId(input.ownerId);
    const operationId = input.operationId.trim();
    if (!operationId) return { status: 'invalid_arguments', message: '缺少操作标识。' };
    const key = makeReceiptKey(ownerId, operationId);
    const argsDigest = computeOperationArgsDigest('event_plan', input.request);
    // A retry may refer to a clock time that no longer matches the moved event.
    // Check before binding targets, and again under the write lock for concurrent requests.
    const previous = await this.store.getReceipt(key);
    const prepared = previous
      ? null
      : await input.prepare(
          new CalendarOperationService({
            store: new InMemoryCalendarOperationStore(input.events),
            clock: this.clock
          })
        );

    return this.store.commitTransaction(key, tx => {
      const events = tx.getEvents();
      const existing = tx.getReceipt(key);
      if (existing) {
        if (existing.action !== 'event_plan' || existing.argsDigest !== argsDigest) {
          return {
            status: 'operation_key_mismatch',
            events,
            message: '同一操作标识的计划已改变。'
          };
        }
        return { status: 'replayed', receipt: existing, events };
      }
      if (!prepared) return { status: 'conflict', events, message: '原操作回执已失效。' };

      if (input.verifySnapshot && !input.verifySnapshot(events)) {
        return { status: 'conflict', events, message: '导入目标已变更，请重新核对。' };
      }
      const { changes, stepResults, readIds } = prepared;
      const next = new Map(events.map(event => [event.id, event]));
      // A copy or an anchored start can depend on a record that is never written.
      for (const source of input.events) {
        if (readIds.has(source.id) && !isSameCalendarEvent(next.get(source.id), source)) {
          return { status: 'conflict', events, message: '引用的日程已变更，请重新核对。' };
        }
      }
      for (const change of changes) {
        const live = next.get(change.targetId);
        if (!isSameCalendarEvent(live, change.before)) {
          return { status: 'conflict', events, message: '目标日程已变更，请重新核对。' };
        }
        if (change.after) next.set(change.targetId, change.after);
        else next.delete(change.targetId);
      }
      const committed = [...next.values()];
      // Another client may have booked the slot while the model was deciding.
      // Check the final staged calendar under the same lock as the write.
      if (input.conflictCheckZone) {
        for (const { targetId, before } of changes) {
          const event = next.get(targetId);
          if (!event || event.is_deleted || event.status === 'CANCELLED') continue;
          const { start_timestamp: start, end_timestamp: end } = event;
          if (before?.start_timestamp === start && before.end_timestamp === end) continue;
          if (detectConflicts(committed, start, end, targetId, input.conflictCheckZone).length) {
            return { status: 'conflict', events, message: '提交时发现时段冲突，请重新核对。' };
          }
        }
      }
      const receipt: CalendarOperationReceipt = {
        ownerId,
        operationId,
        action: 'event_plan',
        argsDigest,
        targetId: changes[0]?.targetId ?? operationId,
        before: null,
        after: null,
        plan: { changes, stepResults },
        committedAt: this.clock()
      };
      if (changes.length) tx.setEvents(committed);
      tx.putReceipt(key, receipt);
      return { status: 'committed', receipt, events: committed };
    });
  }

  async createEvent(input: {
    operationId: string;
    ownerId?: string;
    event: CalendarEvent;
  }): Promise<CalendarOperationResult> {
    const operationId = input.operationId.trim();
    if (!operationId) {
      return { status: 'invalid_arguments', message: '缺少操作标识（operationId）。' };
    }
    const parsed = CalendarEventSchema.safeParse(input.event);
    if (!parsed.success) {
      return {
        status: 'invalid_arguments',
        message: parsed.error.errors[0]?.message ?? '日程参数无效。'
      };
    }

    const ownerId = normalizeOwnerId(input.ownerId);
    const receiptKey = makeReceiptKey(ownerId, operationId);
    const eventToCreate = parsed.data;
    const argsDigest = computeOperationArgsDigest('create_event', {
      id: eventToCreate.id,
      title: eventToCreate.title,
      notes: eventToCreate.notes ?? null,
      start_timestamp: eventToCreate.start_timestamp,
      end_timestamp: eventToCreate.end_timestamp,
      is_all_day: eventToCreate.is_all_day,
      rrule: eventToCreate.rrule ?? null,
      recurrence: eventToCreate.recurrence ?? null,
      reminders: eventToCreate.reminders,
      category_id: eventToCreate.category_id,
      status: eventToCreate.status
    });

    return this.store.commitTransaction(receiptKey, tx => {
      const currentEvents = tx.getEvents();
      const existingReceipt = tx.getReceipt(receiptKey);
      if (existingReceipt) {
        if (existingReceipt.argsDigest !== argsDigest) {
          return {
            status: 'operation_key_mismatch',
            receipt: existingReceipt,
            events: currentEvents,
            message: '操作标识与上次请求参数不一致，请重新核对后提交。'
          };
        }
        return {
          status: 'replayed',
          receipt: existingReceipt,
          current: findActiveById(currentEvents, existingReceipt.targetId),
          events: currentEvents
        };
      }

      const existingEvent = findActiveById(currentEvents, eventToCreate.id);
      if (existingEvent) {
        return {
          status: 'conflict',
          current: existingEvent,
          events: currentEvents,
          message: '同名或同标识日程已存在，请刷新后重试。'
        };
      }

      const nextEvents = [
        ...currentEvents.filter(item => item.id !== eventToCreate.id),
        eventToCreate
      ];
      const receipt: CalendarOperationReceipt = {
        operationId,
        ownerId,
        action: 'create_event',
        argsDigest,
        targetId: eventToCreate.id,
        before: null,
        after: eventToCreate,
        committedAt: this.clock()
      };
      tx.setEvents(nextEvents);
      tx.putReceipt(receiptKey, receipt);
      return {
        status: 'committed',
        receipt,
        current: eventToCreate,
        events: nextEvents
      };
    });
  }

  async updateEvent(input: {
    operationId: string;
    ownerId?: string;
    expectedBefore: CalendarEvent;
    updatedEvent: CalendarEvent;
  }): Promise<CalendarOperationResult> {
    const operationId = input.operationId.trim();
    if (!operationId) {
      return { status: 'invalid_arguments', message: '缺少操作标识（operationId）。' };
    }
    const parsedBefore = CalendarEventSchema.safeParse(input.expectedBefore);
    const parsedAfter = CalendarEventSchema.safeParse(input.updatedEvent);
    if (!parsedBefore.success || !parsedAfter.success || parsedBefore.data.id !== parsedAfter.data.id) {
      return {
        status: 'invalid_arguments',
        message: '日程更新参数无效或目标标识不匹配。'
      };
    }

    const ownerId = normalizeOwnerId(input.ownerId);
    const receiptKey = makeReceiptKey(ownerId, operationId);
    const expectedBefore = parsedBefore.data;
    const updatedEvent = parsedAfter.data;
    const argsDigest = computeOperationArgsDigest('update_event', {
      targetId: expectedBefore.id,
      expectedUpdatedAt: expectedBefore.updated_at,
      title: updatedEvent.title,
      notes: updatedEvent.notes ?? null,
      start_timestamp: updatedEvent.start_timestamp,
      end_timestamp: updatedEvent.end_timestamp,
      is_all_day: updatedEvent.is_all_day,
      rrule: updatedEvent.rrule ?? null,
      recurrence: updatedEvent.recurrence ?? null,
      reminders: updatedEvent.reminders,
      category_id: updatedEvent.category_id,
      status: updatedEvent.status
    });

    return this.store.commitTransaction(receiptKey, tx => {
      const currentEvents = tx.getEvents();
      const existingReceipt = tx.getReceipt(receiptKey);
      if (existingReceipt) {
        if (existingReceipt.argsDigest !== argsDigest) {
          return {
            status: 'operation_key_mismatch',
            receipt: existingReceipt,
            events: currentEvents,
            message: '操作标识与上次修改参数不一致，请重新核对。'
          };
        }
        return {
          status: 'replayed',
          receipt: existingReceipt,
          current: findActiveById(currentEvents, existingReceipt.targetId),
          events: currentEvents
        };
      }

      const live = findActiveById(currentEvents, expectedBefore.id);
      if (!live) {
        return {
          status: 'not_found',
          current: null,
          events: currentEvents,
          message: '日程已变更或已删除，请重新指定。'
        };
      }
      if (!isSameCalendarEvent(live, expectedBefore)) {
        return {
          status: 'conflict',
          current: live,
          events: currentEvents,
          message: '日程已变更，请重新指定。'
        };
      }

      const nextEvents = currentEvents.map(item =>
        item.id === updatedEvent.id ? updatedEvent : item
      );
      const receipt: CalendarOperationReceipt = {
        operationId,
        ownerId,
        action: 'update_event',
        argsDigest,
        targetId: updatedEvent.id,
        before: live,
        after: updatedEvent,
        committedAt: this.clock()
      };
      tx.setEvents(nextEvents);
      tx.putReceipt(receiptKey, receipt);
      return {
        status: 'committed',
        receipt,
        current: updatedEvent,
        events: nextEvents
      };
    });
  }

  async cancelEvent(input: {
    operationId: string;
    ownerId?: string;
    expectedBefore: CalendarEvent;
  }): Promise<CalendarOperationResult> {
    return this.deleteEvent({ ...input, mode: 'cancel' });
  }

  async deleteEvent(input: {
    operationId: string;
    ownerId?: string;
    expectedBefore: CalendarEvent;
    mode: 'cancel' | 'delete';
  }): Promise<CalendarOperationResult> {
    const operationId = input.operationId.trim();
    if (!operationId) {
      return { status: 'invalid_arguments', message: '缺少操作标识（operationId）。' };
    }
    const parsedBefore = CalendarEventSchema.safeParse(input.expectedBefore);
    if (!parsedBefore.success) {
      return { status: 'invalid_arguments', message: '待操作日程无效。' };
    }

    const ownerId = normalizeOwnerId(input.ownerId);
    const receiptKey = makeReceiptKey(ownerId, operationId);
    const expectedBefore = parsedBefore.data;
    const action: CalendarOperationAction = input.mode === 'cancel' ? 'cancel_event' : 'delete_event';
    const argsDigest = computeOperationArgsDigest(action, {
      targetId: expectedBefore.id,
      mode: input.mode,
      expectedUpdatedAt: expectedBefore.updated_at
    });

    return this.store.commitTransaction(receiptKey, tx => {
      const currentEvents = tx.getEvents();
      const existingReceipt = tx.getReceipt(receiptKey);
      if (existingReceipt) {
        if (existingReceipt.argsDigest !== argsDigest) {
          return {
            status: 'operation_key_mismatch',
            receipt: existingReceipt,
            events: currentEvents,
            message: '操作标识与上次请求不一致，请重新确认。'
          };
        }
        return {
          status: 'replayed',
          receipt: existingReceipt,
          current: findActiveById(currentEvents, existingReceipt.targetId),
          events: currentEvents
        };
      }

      const live = findActiveById(currentEvents, expectedBefore.id);
      if (!live) {
        return {
          status: 'not_found',
          current: null,
          events: currentEvents,
          message: '日程已变更或已删除，请重新指定。'
        };
      }
      if (!isSameCalendarEvent(live, expectedBefore)) {
        return {
          status: 'conflict',
          current: live,
          events: currentEvents,
          message: '日程已变更，请重新指定。'
        };
      }

      let after: CalendarEvent | null = null;
      let nextEvents: CalendarEvent[];
      if (input.mode === 'cancel') {
        const now = Math.max(this.clock(), live.updated_at);
        after = {
          ...live,
          status: 'CANCELLED',
          updated_at: now
        };
        nextEvents = currentEvents.map(item => (item.id === live.id ? after! : item));
      } else {
        // Removing from local store lets 3-way reconcile emit a server tombstone while keeping local queries clean.
        nextEvents = currentEvents.filter(item => item.id !== live.id);
      }

      const receipt: CalendarOperationReceipt = {
        operationId,
        ownerId,
        action,
        argsDigest,
        targetId: live.id,
        before: live,
        after,
        committedAt: this.clock()
      };
      tx.setEvents(nextEvents);
      tx.putReceipt(receiptKey, receipt);
      return {
        status: 'committed',
        receipt,
        current: after,
        events: nextEvents
      };
    });
  }

  async undoOperation(input: {
    operationId: string;
    ownerId?: string;
    targetId: string;
    expectedAfter: CalendarEvent | null;
    restoreBefore: CalendarEvent | null;
  }): Promise<CalendarOperationResult> {
    const operationId = input.operationId.trim();
    if (!operationId || !input.targetId.trim()) {
      return { status: 'invalid_arguments', message: '缺少撤销操作标识或目标日程 ID。' };
    }

    const parsedExpectedAfter =
      input.expectedAfter === null ? null : CalendarEventSchema.safeParse(input.expectedAfter);
    const parsedRestoreBefore =
      input.restoreBefore === null ? null : CalendarEventSchema.safeParse(input.restoreBefore);

    if (
      (parsedExpectedAfter !== null && !parsedExpectedAfter.success) ||
      (parsedRestoreBefore !== null && !parsedRestoreBefore.success)
    ) {
      return { status: 'invalid_arguments', message: '撤销快照数据无效。' };
    }

    const expectedAfter = parsedExpectedAfter?.data ?? null;
    const restoreBefore = parsedRestoreBefore?.data ?? null;
    const ownerId = normalizeOwnerId(input.ownerId);
    const receiptKey = makeReceiptKey(ownerId, operationId);
    const argsDigest = computeOperationArgsDigest('undo_operation', {
      targetId: input.targetId,
      expectedAfterId: expectedAfter?.id ?? null,
      expectedAfterUpdatedAt: expectedAfter?.updated_at ?? null,
      restoreBeforeId: restoreBefore?.id ?? null,
      restoreBeforeUpdatedAt: restoreBefore?.updated_at ?? null
    });

    return this.store.commitTransaction(receiptKey, tx => {
      const currentEvents = tx.getEvents();
      const existingReceipt = tx.getReceipt(receiptKey);
      if (existingReceipt) {
        if (existingReceipt.argsDigest !== argsDigest) {
          return {
            status: 'operation_key_mismatch',
            receipt: existingReceipt,
            events: currentEvents,
            message: '撤销操作标识冲突，请刷新后核对。'
          };
        }
        return {
          status: 'replayed',
          receipt: existingReceipt,
          current: findActiveById(currentEvents, existingReceipt.targetId),
          events: currentEvents
        };
      }

      const live = findActiveById(currentEvents, input.targetId);
      if (expectedAfter === null) {
        if (live !== null) {
          return {
            status: 'conflict',
            current: live,
            events: currentEvents,
            message: '日程已变更，请重新指定。'
          };
        }
      } else if (!live) {
        return {
          status: 'not_found',
          current: null,
          events: currentEvents,
          message: '日程已变更，请重新指定。'
        };
      } else if (!isSameCalendarEvent(live, expectedAfter)) {
        return {
          status: 'conflict',
          current: live,
          events: currentEvents,
          message: '日程已变更，请重新指定。'
        };
      }

      let nextEvents: CalendarEvent[];
      let restoredRow: CalendarEvent | null = null;
      if (restoreBefore === null) {
        nextEvents = currentEvents.filter(item => item.id !== input.targetId);
      } else {
        const existingAny = currentEvents.find(item => item.id === input.targetId);
        restoredRow = {
          ...restoreBefore,
          is_deleted: 0,
          updated_at:
            existingAny && existingAny.is_deleted === 1
              ? Math.max(this.clock(), existingAny.updated_at + 1, restoreBefore.updated_at)
              : restoreBefore.updated_at
        };
        const hasExisting = currentEvents.some(item => item.id === input.targetId);
        nextEvents = hasExisting
          ? currentEvents.map(item => (item.id === input.targetId ? restoredRow! : item))
          : [...currentEvents, restoredRow];
      }

      const receipt: CalendarOperationReceipt = {
        operationId,
        ownerId,
        action: 'undo_operation',
        argsDigest,
        targetId: input.targetId,
        before: live,
        after: restoredRow,
        committedAt: this.clock()
      };
      tx.setEvents(nextEvents);
      tx.putReceipt(receiptKey, receipt);
      return {
        status: 'committed',
        receipt,
        current: restoredRow,
        events: nextEvents
      };
    });
  }
}
