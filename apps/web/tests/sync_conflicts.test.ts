import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CalendarEventSchema } from '@blocko/core';

const fakes = vi.hoisted(() => ({
  getSyncCheckpoint: vi.fn(), getAllEvents: vi.fn(), acceptSync: vi.fn(),
  setSyncStatus: vi.fn(), setLastSyncedAt: vi.fn(), subscribe: vi.fn()
}));
vi.mock('../src/adapters/indexeddb-storage.adapter', () => ({ localDB: fakes }));
vi.mock('../src/modules/auth-state', () => ({ authState: {
  ...fakes, getState: () => ({ user: { id: 'owner' }, token: 'temporary-test-token' })
} }));
import { syncManager } from '../src/modules/sync-manager';

const initial = CalendarEventSchema.parse({
  id: '24d9ab67-ab45-4c53-8d30-280fb7ac4c73', title: '起点', category_id: 'work',
  start_timestamp: 1000, end_timestamp: 2000, created_at: 1000, updated_at: 1000
});
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('localStorage', { setItem: vi.fn() });
});
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('preserves a newer edit made while the sync request was in flight and queues the next exchange', async () => {
  const sent = { ...initial, notes: '已提交' };
  const newest = { ...sent, notes: '刚刚输入' };
  fakes.getSyncCheckpoint.mockResolvedValue({ base: [initial], round: 'round-1' });
  fakes.getAllEvents.mockResolvedValue([sent]);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ syncedEvents: [sent], conflicts: [], serverTimestamp: 123 })));
  fakes.acceptSync.mockImplementation(async (_key, apply) => {
    const result = apply(new Map([[initial.id, newest]]), 'round-1');
    expect(result.put).toEqual([]);
    expect(result.base).toEqual([sent]);
    return [newest];
  });
  expect(await syncManager.sync()).toEqual({ success: false, events: [newest] });
  expect(fakes.setSyncStatus).not.toHaveBeenCalledWith('synced');
  expect(vi.getTimerCount()).toBe(1);
});

it('keeps both conflict choices and the original ancestor until the user chooses a version', async () => {
  const local = { ...initial, notes: '我的备注' };
  const remote = CalendarEventSchema.parse({ ...initial, notes: '另一设备' });
  fakes.getSyncCheckpoint.mockResolvedValue({ base: [initial], round: 'round-1' });
  fakes.getAllEvents.mockResolvedValue([local]);
  const request = vi.fn()
    .mockResolvedValueOnce(Response.json({ syncedEvents: [remote], conflicts: [initial.id], serverTimestamp: 123 }))
    .mockResolvedValueOnce(Response.json({ syncedEvents: [remote], conflicts: [], serverTimestamp: 124 }));
  vi.stubGlobal('fetch', request);
  fakes.acceptSync.mockImplementationOnce(async (_key, apply) => {
    expect(apply(new Map([[initial.id, local]]), 'round-1')).toEqual({ put: [], base: [initial] });
    return [local];
  });
  expect((await syncManager.sync()).success).toBe(false);
  expect(fakes.setSyncStatus).toHaveBeenLastCalledWith('conflict');
  const conflict = syncManager.getConflicts()[0]!;
  expect(conflict).toEqual({ id: initial.id, local, remote });
  fakes.acceptSync.mockImplementationOnce(async (_key, apply) => {
    expect(apply(new Map([[initial.id, local]]), 'round-1')).toEqual({ put: [remote], base: [remote] });
    return [remote];
  });
  expect((await syncManager.sync({ conflict, useLocal: false })).success).toBe(true);
  expect(JSON.parse(request.mock.calls[1]![1].body).changes).toEqual([]);
  expect(syncManager.getConflicts()).toEqual([]);
});
