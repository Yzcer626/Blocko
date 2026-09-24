import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MobileSlidingWindowScheduler } from '../src/adapters/mobile-sliding-scheduler';

describe('Mobile Notification Engine (CP 5.3)', () => {
  let mockBridge: {
    scheduleNative: ReturnType<typeof vi.fn>;
    cancelNative: ReturnType<typeof vi.fn>;
    cancelAllNative: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    mockBridge = {
      scheduleNative: vi.fn().mockResolvedValue(undefined),
      cancelNative: vi.fn().mockResolvedValue(undefined),
      cancelAllNative: vi.fn().mockResolvedValue(undefined)
    };
  });

  describe('iOS 64-Slot Sliding Window Scheduling', () => {
    it('strictly schedules maximum 60 upcoming items when 100 items are added', async () => {
      const scheduler = new MobileSlidingWindowScheduler(mockBridge);
      const now = Date.now();

      // Generate 100 future notifications spaced by 1 hour
      const notifications = [];
      for (let i = 1; i <= 100; i++) {
        notifications.push({
          id: `item-${i}`,
          title: `Event ${i}`,
          body: `Details ${i}`,
          triggerTimestamp: now + i * 3600000
        });
      }

      await scheduler.batchSchedule(notifications);

      // Verify total registered is 100, but active window is strictly 60
      expect(scheduler.getAllRegistered()).toHaveLength(100);
      const pending = await scheduler.getPending();
      expect(pending).toHaveLength(MobileSlidingWindowScheduler.MAX_SLOTS);
      expect(pending).toHaveLength(60);

      // Verify scheduleNative was called 60 times for top 60 most urgent
      expect(mockBridge.scheduleNative).toHaveBeenCalledTimes(60);
      expect(mockBridge.scheduleNative).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'item-1' })
      );
      expect(mockBridge.scheduleNative).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'item-60' })
      );
      // Item 61 should NOT be in active window
      expect(mockBridge.scheduleNative).not.toHaveBeenCalledWith(
        expect.objectContaining({ id: 'item-61' })
      );
    });

    it('re-balances and slides the window forward when earlier events expire or are deleted', async () => {
      const scheduler = new MobileSlidingWindowScheduler(mockBridge);
      const now = Date.now();

      const notifications = [];
      for (let i = 1; i <= 70; i++) {
        notifications.push({
          id: `notif-${i}`,
          title: `Title ${i}`,
          body: '',
          triggerTimestamp: now + i * 1000
        });
      }

      await scheduler.batchSchedule(notifications);
      expect(await scheduler.getPending()).toHaveLength(60);

      // Remove the 1st event
      await scheduler.cancel('notif-1');

      // Now notif-61 should have slid into the window
      const pendingAfterCancel = await scheduler.getPending();
      expect(pendingAfterCancel).toHaveLength(60);
      expect(mockBridge.cancelNative).toHaveBeenCalledWith('notif-1');
      expect(mockBridge.scheduleNative).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'notif-61' })
      );
    });

    it('clears all events and native registrations upon cancelAll', async () => {
      const scheduler = new MobileSlidingWindowScheduler(mockBridge);
      await scheduler.batchSchedule([
        { id: 'm1', title: '1', body: '', triggerTimestamp: Date.now() + 10000 },
        { id: 'm2', title: '2', body: '', triggerTimestamp: Date.now() + 20000 }
      ]);

      expect(await scheduler.getPending()).toHaveLength(2);
      await scheduler.cancelAll();
      expect(await scheduler.getPending()).toHaveLength(0);
      expect(mockBridge.cancelAllNative).toHaveBeenCalledTimes(1);
    });
  });

  describe('Mobile Shared Skins (@blocko/skins integration)', () => {
    it('shares all 4 builtin skins from @blocko/skins with mobile', async () => {
      const { BUILTIN_SKINS } = await import('@blocko/skins');
      expect(BUILTIN_SKINS).toHaveLength(4);
      expect(BUILTIN_SKINS.map(s => s.id)).toEqual([
        'default-light',
        'cyber-dark',
        'morandi-nature',
        'parchment-scrapbook'
      ]);
    });
  });
});

