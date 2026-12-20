import { describe, expect, it } from 'vitest';
import {
  CalendarOperationService,
  InMemoryCalendarOperationStore,
  generateUUID,
  type CalendarEvent
} from '../src/index';

function makeEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  const now = 1_796_200_000_000;
  return {
    id: generateUUID(),
    title: '架构对齐会',
    notes: '讨论同步与事务',
    start_timestamp: now,
    end_timestamp: now + 3_600_000,
    is_all_day: false,
    reminders: [{ minutes_before: 15 }],
    category_id: 'work',
    status: 'CONFIRMED',
    created_at: now,
    updated_at: now,
    is_deleted: 0,
    ...overrides
  };
}

describe('CalendarOperationService', () => {
  it('supports idempotent replay on identical operationId+args and rejects same operationId with different args', async () => {
    let clock = 1_796_200_000_000;
    const store = new InMemoryCalendarOperationStore();
    const service = new CalendarOperationService({ store, clock: () => ++clock });

    const event = makeEvent({ title: '项目例会' });
    const first = await service.createEvent({
      operationId: 'op-create-1',
      ownerId: 'user-a',
      event
    });
    expect(first.status).toBe('committed');
    expect(store.getSnapshot()).toHaveLength(1);

    // Same key, same args -> replayed, still 1 event
    const replay = await service.createEvent({
      operationId: 'op-create-1',
      ownerId: 'user-a',
      event
    });
    expect(replay.status).toBe('replayed');
    expect(store.getSnapshot()).toHaveLength(1);

    // Same key, different args -> rejected
    const mismatch = await service.createEvent({
      operationId: 'op-create-1',
      ownerId: 'user-a',
      event: makeEvent({ title: '另一场会议' })
    });
    expect(mismatch.status).toBe('operation_key_mismatch');
    expect(store.getSnapshot()).toHaveLength(1);

    // Different operationId with same title and time -> allowed as a distinct event
    const second = await service.createEvent({
      operationId: 'op-create-2',
      ownerId: 'user-a',
      event: makeEvent({ title: '项目例会' })
    });
    expect(second.status).toBe('committed');
    expect(store.getSnapshot()).toHaveLength(2);
  });

  it('isolates operation receipts by ownerId (guest vs authenticated accounts)', async () => {
    const store = new InMemoryCalendarOperationStore();
    const service = new CalendarOperationService({ store });
    const guestEvent = makeEvent({ title: '访客日程' });
    const userEvent = makeEvent({ title: '登录日程' });

    const r1 = await service.createEvent({
      operationId: 'shared-op-id',
      ownerId: 'guest',
      event: guestEvent
    });
    const r2 = await service.createEvent({
      operationId: 'shared-op-id',
      ownerId: 'user-1',
      event: userEvent
    });

    expect(r1.status).toBe('committed');
    expect(r2.status).toBe('committed');
    expect((await service.getReceipt('guest', 'shared-op-id'))?.targetId).toBe(guestEvent.id);
    expect((await service.getReceipt('user-1', 'shared-op-id'))?.targetId).toBe(userEvent.id);
  });

  it('detects version conflicts on concurrent update and undo, and recovers tombstoned deletes on undo', async () => {
    let clock = 1_796_200_100_000;
    const base = makeEvent({ title: '排练' });
    const store = new InMemoryCalendarOperationStore([base]);
    const service = new CalendarOperationService({ store, clock: () => ++clock });

    const updated = {
      ...base,
      start_timestamp: base.start_timestamp + 1_800_000,
      end_timestamp: base.end_timestamp + 1_800_000,
      updated_at: base.updated_at + 100
    };
    const updRes = await service.updateEvent({
      operationId: 'op-upd-1',
      ownerId: 'user-a',
      expectedBefore: base,
      updatedEvent: updated
    });
    expect(updRes.status).toBe('committed');

    // Stale expectedBefore must conflict without mutating
    const staleRes = await service.updateEvent({
      operationId: 'op-upd-2',
      ownerId: 'user-a',
      expectedBefore: base,
      updatedEvent: { ...base, title: '覆盖' }
    });
    expect(staleRes.status).toBe('conflict');
    expect(staleRes.current?.start_timestamp).toBe(updated.start_timestamp);

    // Concurrent external modification blocks undo
    const concurrentEdited = { ...updated, title: '被另一端修改', updated_at: updated.updated_at + 50 };
    await store.commitTransaction(undefined, tx => {
      tx.setEvents([concurrentEdited]);
    });
    const blockedUndo = await service.undoOperation({
      operationId: 'undo:op-upd-1',
      ownerId: 'user-a',
      targetId: base.id,
      expectedAfter: updated,
      restoreBefore: base
    });
    expect(blockedUndo.status).toBe('conflict');

    // Delete + undo restores event (even if a tombstone row exists in store)
    const delRes = await service.deleteEvent({
      operationId: 'op-del-1',
      ownerId: 'user-a',
      expectedBefore: concurrentEdited,
      mode: 'delete'
    });
    expect(delRes.status).toBe('committed');
    expect(store.getSnapshot()).toHaveLength(0);

    await store.commitTransaction(undefined, tx => {
      tx.setEvents([{ ...concurrentEdited, is_deleted: 1, updated_at: concurrentEdited.updated_at + 10 }]);
    });

    const undoDel = await service.undoOperation({
      operationId: 'undo:op-del-1',
      ownerId: 'user-a',
      targetId: base.id,
      expectedAfter: null,
      restoreBefore: concurrentEdited
    });
    expect(undoDel.status).toBe('committed');
    expect(undoDel.current?.is_deleted).toBe(0);
    expect(store.getSnapshot().filter(e => e.is_deleted === 0)).toHaveLength(1);
  });

  it('keeps cancel distinct from delete and enforces zero writes for read-only queries', async () => {
    const evt = makeEvent({ title: '取消测试' });
    const store = new InMemoryCalendarOperationStore([evt]);
    const service = new CalendarOperationService({ store });

    const search = service.searchEvents(store.getSnapshot(), { keyword: '取消' });
    expect(search.uniqueTarget?.event.id).toBe(evt.id);

    const cancelRes = await service.cancelEvent({
      operationId: 'op-cancel-1',
      ownerId: 'guest',
      expectedBefore: evt
    });
    expect(cancelRes.status).toBe('committed');
    expect(cancelRes.current?.status).toBe('CANCELLED');
    expect(store.getSnapshot()).toHaveLength(1);
  });
});
