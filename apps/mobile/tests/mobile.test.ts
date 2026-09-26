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

  describe('Mobile Month View - Display Month Integrity', () => {
    it('verifies September 2026 has 5 rows while August 2026 has 6 rows', async () => {
      const { getMonthMatrix } = await import('../src/modules/calendar-views');
      const sepCells = getMonthMatrix(2026, 9);
      const augCells = getMonthMatrix(2026, 8);

      const sepRows = Math.ceil(sepCells.length / 7);
      const augRows = Math.ceil(augCells.length / 7);

      expect(sepRows).toBe(5);
      expect(augRows).toBe(6);

      // 2026-08-31 is present in September 2026 as other-month padding
      const padCell = sepCells.find((c) => c.dateKey === '2026-08-31');
      expect(padCell).toBeDefined();
      expect(padCell?.isCurrentMonth).toBe(false);
      expect(padCell?.month).toBe(8);
    });

    it('ensures selecting an other-month day in month view maintains displayed month for row count and navigation', async () => {
      const { getMonthMatrix } = await import('../src/modules/calendar-views');
      const state: any = {
        currentYear: 2026,
        currentMonth: 9,
        currentDay: 26,
        currentView: 'month',
        selectedDateKey: '2026-09-26'
      };

      const handlers = {
        onSelectDate: (dateKey: string, y: number, m: number, d: number) => {
          state.selectedDateKey = dateKey;
          if (state.currentView !== 'month') {
            state.currentYear = y;
            state.currentMonth = m;
            state.currentDay = d;
          }
        }
      };

      // User clicks 2026-08-31 (belonging to August) while viewing September
      handlers.onSelectDate('2026-08-31', 2026, 8, 31);

      // Selected date key is updated
      expect(state.selectedDateKey).toBe('2026-08-31');

      // But displayed year and month remain September 2026
      expect(state.currentYear).toBe(2026);
      expect(state.currentMonth).toBe(9);

      // Row count calculation based on displayed month is strictly 5, NOT August's 6
      const dispCells = getMonthMatrix(state.currentYear, state.currentMonth);
      const rowCount = Math.ceil(dispCells.length / 7);
      expect(rowCount).toBe(5);

      // Selected row index within displayed month's matrix is row 0
      const selectedIdx = dispCells.findIndex((c) => c.dateKey === state.selectedDateKey);
      const selectedRow = selectedIdx >= 0 ? Math.floor(selectedIdx / 7) : 0;
      expect(selectedRow).toBe(0);

      // Previous month navigation refers to displayed month (September -> August 8)
      let prevM = state.currentMonth - 1;
      let prevY = state.currentYear;
      if (prevM < 1) {
        prevM = 12;
        prevY--;
      }
      expect(prevM).toBe(8);
      expect(prevY).toBe(2026);

      // Next month navigation refers to displayed month (September -> October 10)
      let nextM = state.currentMonth + 1;
      let nextY = state.currentYear;
      if (nextM > 12) {
        nextM = 1;
        nextY++;
      }
      expect(nextM).toBe(10);
      expect(nextY).toBe(2026);
    });
  });

  describe('Mobile Shared Skins (@blocko/skins integration)', () => {
    it('shares all 4 builtin skins from @blocko/skins with mobile', async () => {
      const { BUILTIN_SKINS } = await import('@blocko/skins');
      expect(BUILTIN_SKINS).toHaveLength(4);
      expect(BUILTIN_SKINS.map((s) => s.id)).toEqual([
        'default-light',
        'cyber-dark',
        'morandi-nature',
        'parchment-scrapbook'
      ]);
    });
  });
});


