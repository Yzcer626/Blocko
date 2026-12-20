import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MobileSlidingWindowScheduler } from '../src/adapters/mobile-sliding-scheduler';

function reminderFixture() {
  return {
    id: '11111111-1111-4111-8111-111111111101', title: 'Weekly review',
    start_timestamp: 1800000000000, end_timestamp: 1800001800000,
    is_all_day: false, reminders: [{ minutes_before: 10 }], category_id: 'work',
    status: 'CONFIRMED' as const, created_at: 1700000000000, updated_at: 1700000000000, is_deleted: 0 as const
  };
}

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

  describe('Android durable alarm queue', () => {
    it('sends all configured reminders to native, repairs unchanged slots and removes obsolete ones on full sync', async () => {
      const { syncAllEventsToScheduler } = await import('../src/modules/services');
      const syncNative = vi.fn().mockResolvedValue(undefined);
      const scheduler = new MobileSlidingWindowScheduler({ syncNative });
      const start = Date.now() + 3600000;
      const template = reminderFixture();
      const events = Array.from({ length: 75 }, (_, i) => ({
        ...template, id: String(i), rrule: undefined,
        start_timestamp: start + i * 60000, end_timestamp: start + (i + 1) * 60000,
        status: 'CONFIRMED' as const, reminders: [{ minutes_before: 0 }]
      }));
      await syncAllEventsToScheduler(events, scheduler);
      await syncAllEventsToScheduler(events, scheduler);
      expect(syncNative).toHaveBeenCalledTimes(2);
      expect(syncNative.mock.calls[1]![0]).toHaveLength(75);
      expect(syncNative.mock.calls[1]![2]).toBe(true);
      await syncAllEventsToScheduler([{ ...events[0]!, reminders: [] }], scheduler);
      expect(syncNative).toHaveBeenLastCalledWith([], [], true);
      expect(await scheduler.getPending()).toHaveLength(0);
    });

    it('keeps a recent trigger for native deduplication without replacing it by a new start-time alert', async () => {
      const { syncAllEventsToScheduler } = await import('../src/modules/services');
      const syncNative = vi.fn().mockResolvedValue(undefined);
      const scheduler = new MobileSlidingWindowScheduler({ syncNative });
      const start = Date.now() + 2 * 60000;
      const event = { ...reminderFixture(), start_timestamp: start,
        end_timestamp: start + 3600000, status: 'CONFIRMED' as const, rrule: undefined, reminders: [{ minutes_before: 5 }] };
      await syncAllEventsToScheduler([event], scheduler);
      expect(syncNative).toHaveBeenCalledWith([
        expect.objectContaining({ triggerTimestamp: start - 5 * 60000 })
      ], [], true);
      expect(await scheduler.getPending()).toHaveLength(0);
    });

    it('does not acknowledge failed native writes and serializes retries, cancellation and clearing on cold launch', async () => {
      const syncNative = vi.fn().mockRejectedValueOnce(new Error('registration failed')).mockResolvedValue(undefined);
      const scheduler = new MobileSlidingWindowScheduler({ syncNative });
      const item = { id: 'item', title: 'Wake', body: '', triggerTimestamp: Date.now() + 60000 };
      await expect(scheduler.schedule(item)).rejects.toThrow('registration failed');
      expect(await scheduler.getPending()).toHaveLength(0);
      await Promise.all([scheduler.schedule(item), scheduler.cancel(item.id)]);
      expect(syncNative).toHaveBeenNthCalledWith(2, [item], [], false);
      expect(syncNative).toHaveBeenNthCalledWith(3, [], ['item'], false);
      await new MobileSlidingWindowScheduler({ syncNative }).cancelAll();
      expect(syncNative).toHaveBeenLastCalledWith([], [], true);
    });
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

    it('reconciles completed alarms on foreground, cold launch and reactivation', async () => {
      const { syncAllEventsToScheduler } = await import('../src/modules/services');
      const now = Date.parse('2026-12-02T10:00:00+08:00');
      vi.spyOn(Date, 'now').mockReturnValue(now);
      try {
        const template = reminderFixture();
        const live = { ...template, id: 'active', start_timestamp: now + 3600000,
          end_timestamp: now + 7200000, rrule: undefined, reminders: [{ minutes_before: 5 }], status: 'CONFIRMED' as const };
        const completed = { ...live, id: 'done', status: 'COMPLETED' as const };
        const cancelled = { ...live, id: 'cancelled', status: 'CANCELLED' as const };
        const deleted = { ...live, id: 'deleted', is_deleted: 1 as const };
        const past = { ...live, id: 'past', start_timestamp: now - 86400000, end_timestamp: now - 82800000 };
        const series = { ...live, id: 'series', rrule: 'FREQ=WEEKLY;COUNT=3',
          recurrence: { excluded_starts: [live.start_timestamp] } };
        const records = [completed, live, cancelled, deleted, series, past];
        const registered = new Map<string, number>([['remind-done-5', live.start_timestamp - 300000]]);
        mockBridge.scheduleNative.mockImplementation(async item => registered.set(item.id, item.triggerTimestamp));
        mockBridge.cancelNative.mockImplementation(async id => registered.delete(id));
        let scheduler = new MobileSlidingWindowScheduler(mockBridge);
        // Repeated foreground refreshes may arrive while native calls are still in flight.
        await Promise.all([syncAllEventsToScheduler(records, scheduler), syncAllEventsToScheduler(records, scheduler)]);
        expect([...registered.keys()].sort()).toEqual(['remind-active-5', 'remind-series-5']);
        expect(registered.get('remind-series-5')).toBe(live.start_timestamp + 7 * 86400000 - 300000);
        expect(mockBridge.scheduleNative).toHaveBeenCalledTimes(2);
        scheduler = new MobileSlidingWindowScheduler(mockBridge);
        await syncAllEventsToScheduler(records, scheduler);
        expect([...registered.keys()].sort()).toEqual(['remind-active-5', 'remind-series-5']);
        mockBridge.scheduleNative.mockClear();
        const reopened = [{ ...completed, status: 'CONFIRMED' as const }, ...records.slice(1)];
        await Promise.all([syncAllEventsToScheduler(reopened, scheduler), syncAllEventsToScheduler(reopened, scheduler)]);
        expect(mockBridge.scheduleNative).toHaveBeenCalledTimes(1);
        expect(registered.get('remind-done-5')).toBe(live.start_timestamp - 300000);
        await syncAllEventsToScheduler(records, scheduler);
        expect(registered.has('remind-done-5')).toBe(false);
      } finally { vi.restoreAllMocks(); }
    });

    it('never converts an elapsed advance reminder into a start-time notification on resume', async () => {
      const { syncAllEventsToScheduler } = await import('../src/modules/services');
      const start = Date.parse('2026-12-02T12:24:00+08:00');
      const clock = vi.spyOn(Date, 'now').mockReturnValue(start - 6 * 60000);
      try {
        const event = { ...reminderFixture(), id: 'one', rrule: undefined,
          start_timestamp: start, end_timestamp: start + 3600000, status: 'CONFIRMED' as const, reminders: [{ minutes_before: 5 }] };
        const scheduler = new MobileSlidingWindowScheduler(mockBridge);
        const items = [event, { ...event, id: 'zero', reminders: [{ minutes_before: 0 }] },
          { ...event, id: 'multi', reminders: [5, 2, 0].map(minutes_before => ({ minutes_before })) },
          { ...event, id: 'weekly', rrule: 'FREQ=WEEKLY;COUNT=3', recurrence: { excluded_starts: [start + 7 * 86400000] } }];
        await syncAllEventsToScheduler(items, scheduler);
        expect(await scheduler.getPending()).toContainEqual(expect.objectContaining({ id: 'remind-one-5', triggerTimestamp: start - 5 * 60000 }));
        clock.mockReturnValue(start - 5 * 60000);
        mockBridge.scheduleNative.mockClear();
        await syncAllEventsToScheduler(items, scheduler);
        const pending = (await scheduler.getPending()).map(n => [n.id, n.triggerTimestamp]);
        expect(pending).toEqual(expect.arrayContaining([['remind-zero-0', start], ['remind-multi-0', start],
          ['remind-multi-2', start - 2 * 60000], ['remind-weekly-5', start + 14 * 86400000 - 5 * 60000]]));
        expect(pending).toHaveLength(4);
        const cold = new MobileSlidingWindowScheduler(mockBridge);
        await syncAllEventsToScheduler(items, cold);
        expect((await cold.getPending()).map(n => [n.id, n.triggerTimestamp])).toEqual(pending);
        expect(mockBridge.scheduleNative.mock.calls.some(([n]) => n.id === 'remind-one-5')).toBe(false);
      } finally { clock.mockRestore(); }
    });

    it('replaces the native continuation when the first trigger stays the same, and skips exclusions', async () => {
      const { nextConfiguredReminder } = await import('../src/modules/reminder-time');
      const day = 86400000;
      const start = Date.UTC(2036, 0, 1, 12);
      const series = { ...reminderFixture(), start_timestamp: start, end_timestamp: start + 3600000,
        rrule: 'FREQ=DAILY;COUNT=4', recurrence: { excluded_starts: [start + day] } };
      const item = nextConfiguredReminder(series, 5, start - day, 'UTC')!;
      const later = [2, 3].map(days => start + days * day - 300000);
      expect(item.extra?.following).toEqual(later.map(triggerTimestamp => expect.objectContaining({ triggerTimestamp })));
      const scheduler = new MobileSlidingWindowScheduler(mockBridge);
      await scheduler.schedule(item);
      const shortened = nextConfiguredReminder({ ...series, rrule: 'FREQ=DAILY;COUNT=3' }, 5, start - day, 'UTC')!;
      await scheduler.schedule(shortened);
      expect(mockBridge.scheduleNative).toHaveBeenCalledTimes(2);
      await scheduler.rebalance(start);
      expect((await scheduler.getPending()).map(n => n.triggerTimestamp)).toEqual([later[0]]);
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

    it('verifies that in collapsed mode, adjacent weeks are computed correctly with active row alignment', async () => {
      const {
        getMonthMatrix,
        buildMonthMatrixCell
      } = await import('../src/modules/calendar-views');

      const currentYear = 2026;
      const currentMonth = 9;
      const selectedDateKey = '2026-09-30'; // Wednesday in Row 4 of Sep 2026

      const cells = getMonthMatrix(currentYear, currentMonth);
      const rowCount = Math.ceil(cells.length / 7);
      const selectedIdx = cells.findIndex((c) => c.dateKey === selectedDateKey);
      const selectedRow = selectedIdx >= 0 ? Math.floor(selectedIdx / 7) : 0;

      expect(rowCount).toBe(5);
      expect(selectedRow).toBe(4);

      const [selY, selM, selD] = selectedDateKey.split('-').map(Number);
      const selDateObj = new Date(selY!, selM! - 1, selD!);
      const dayOfWeek = selDateObj.getDay(); // 3 = Wed
      const colIdx = dayOfWeek === 0 ? 6 : dayOfWeek - 1; // 2 (Mon=0, Tue=1, Wed=2)
      expect(colIdx).toBe(2);

      const currMonDate = new Date(selDateObj.getFullYear(), selDateObj.getMonth(), selDateObj.getDate() - colIdx);

      const prevWeekDates: Date[] = [];
      const nextWeekDates: Date[] = [];
      for (let i = 0; i < 7; i++) {
        prevWeekDates.push(new Date(currMonDate.getFullYear(), currMonDate.getMonth(), currMonDate.getDate() - 7 + i));
        nextWeekDates.push(new Date(currMonDate.getFullYear(), currMonDate.getMonth(), currMonDate.getDate() + 7 + i));
      }

      // Check previous week dates (Mon 2026-09-21 to Sun 2026-09-27)
      expect(prevWeekDates[0]!.getDate()).toBe(21);
      expect(prevWeekDates[2]!.getDate()).toBe(23); // Wed 23
      expect(prevWeekDates[6]!.getDate()).toBe(27);

      // Check next week dates (Mon 2026-10-05 to Sun 2026-10-11)
      expect(nextWeekDates[0]!.getDate()).toBe(5);
      expect(nextWeekDates[2]!.getDate()).toBe(7); // Wed 7
      expect(nextWeekDates[6]!.getDate()).toBe(11);

      // Build cell data using buildMonthMatrixCell
      const prevWedCell = buildMonthMatrixCell(prevWeekDates[2]!);
      expect(prevWedCell.day).toBe(23);
      expect(prevWedCell.dateKey).toBe('2026-09-23');

      const nextWedCell = buildMonthMatrixCell(nextWeekDates[2]!);
      expect(nextWedCell.day).toBe(7);
      expect(nextWedCell.dateKey).toBe('2026-10-07');
    });

    it('verifies horizontal week navigation calculates adjacent week dates across same-month and cross-month boundaries', () => {
      function getAdjacentWeekDate(dateKey: string, direction: 'next' | 'prev') {
        const [y, m, d] = dateKey.split('-').map(Number);
        const offset = direction === 'next' ? 7 : -7;
        const targetDate = new Date(y!, m! - 1, d! + offset);
        const targetY = targetDate.getFullYear();
        const targetM = targetDate.getMonth() + 1;
        const targetD = targetDate.getDate();
        return {
          year: targetY,
          month: targetM,
          day: targetD,
          dateKey: `${targetY}-${String(targetM).padStart(2, '0')}-${String(targetD).padStart(2, '0')}`
        };
      }

      // 1) From 2026-09-30 to next week -> 2026-10-07 (cross month boundary)
      const next1 = getAdjacentWeekDate('2026-09-30', 'next');
      expect(next1.dateKey).toBe('2026-10-07');
      expect(next1.month).toBe(10);
      expect(next1.day).toBe(7);

      // 2) From 2026-10-07 to next week -> 2026-10-14 (same month)
      const next2 = getAdjacentWeekDate(next1.dateKey, 'next');
      expect(next2.dateKey).toBe('2026-10-14');
      expect(next2.month).toBe(10);

      // 3) From 2026-10-14 to prev week -> 2026-10-07
      const prev1 = getAdjacentWeekDate(next2.dateKey, 'prev');
      expect(prev1.dateKey).toBe('2026-10-07');

      // 4) From 2026-10-07 to prev week -> 2026-09-30 (cross month boundary backwards)
      const prev2 = getAdjacentWeekDate(prev1.dateKey, 'prev');
      expect(prev2.dateKey).toBe('2026-09-30');
      expect(prev2.month).toBe(9);
    });

    it('verifies collapsed single row dimensions guarantee no bottom-row border peeks through', () => {
      const cellH = 48;
      const gap = 3;
      const rowCount = 5;

      // With topPad = 0 and bottomPad = 0:
      const collapsedRowH = cellH; // strictly 48px
      for (let selectedRow = 0; selectedRow < rowCount; selectedRow++) {
        const cellTop = selectedRow * (cellH + gap);
        const maxShiftY = cellTop;

        // In viewport coordinate space (translated by -maxShiftY):
        const selectedRowStartInViewport = cellTop - maxShiftY; // 0px
        const selectedRowEndInViewport = selectedRowStartInViewport + cellH; // 48px
        expect(selectedRowStartInViewport).toBe(0);
        expect(selectedRowEndInViewport).toBe(48);

        // If there is a next row:
        if (selectedRow < rowCount - 1) {
          const nextRowTopInViewport = (selectedRow + 1) * (cellH + gap) - maxShiftY;
          // nextRowTopInViewport is strictly 48 + 3 = 51px
          expect(nextRowTopInViewport).toBe(51);
          // Distance between next row top (51px) and viewport bottom (48px) is 3px buffer
          const distanceBelowViewport = nextRowTopInViewport - collapsedRowH;
          expect(distanceBelowViewport).toBe(3);
          expect(distanceBelowViewport).toBeGreaterThan(0);
        }
      }
    });
  });

  describe('Mobile Shared Skins (@blocko/skins integration)', () => {
    it('shares all 5 skins from @blocko/skins with mobile', async () => {
      const { BUILTIN_SKINS, astrolabeCompassSkin } = await import('@blocko/skins');
      expect(BUILTIN_SKINS).toHaveLength(5);
      expect(BUILTIN_SKINS.map((s) => s.id)).toEqual([
        'default-light',
        'cyber-dark',
        'morandi-nature',
        'parchment-scrapbook',
        'astrolabe-compass'
      ]);
      expect(astrolabeCompassSkin.manifest.views?.month?.topology.type).toBe('radial_ring');
      expect(astrolabeCompassSkin.isDownloaded).toBe(false);
    });
  });


  describe('Mobile Week View - Compressed Cluster & Stacked Depth', () => {
    class MockNode {
      public tagName: string;
      public className: string = '';
      public _innerHTML: string = '';
      private _textContent: string | null = null;
      public id: string = '';
      public attributes: Record<string, string> = {};
      public children: MockNode[] = [];
      public parentNode: MockNode | null = null;
      public classList: {
        add: (...cls: string[]) => void;
        remove: (...cls: string[]) => void;
        contains: (cls: string) => boolean;
      };
      public style: {
        setProperty: (k: string, v: string) => void;
        getPropertyValue: (k: string) => string;
        [key: string]: any;
      };
      public dataset: Record<string, string> = {};
      private listeners: Record<string, Array<(e: any) => void>> = {};

      constructor(tag: string) {
        this.tagName = tag.toUpperCase();
        this.dataset = {};
        const styles: Record<string, string> = {};
        this.style = {
          setProperty: (k: string, v: string) => { styles[k] = v; },
          getPropertyValue: (k: string) => styles[k] || ''
        };
        this.classList = {
          add: (...cls: string[]) => {
            const set = new Set(this.className.split(/\s+/).filter(Boolean));
            cls.forEach((c) => set.add(c));
            this.className = Array.from(set).join(' ');
          },
          remove: (...cls: string[]) => {
            const set = new Set(this.className.split(/\s+/).filter(Boolean));
            cls.forEach((c) => set.delete(c));
            this.className = Array.from(set).join(' ');
          },
          contains: (cls: string) => this.className.split(/\s+/).includes(cls)
        };
      }

      get nodeName(): string {
        return this.tagName;
      }

      get textContent(): string {
        if (this._textContent !== null) return this._textContent;
        if (this.children.length > 0) {
          return this.children.map((c) => c.textContent).join('');
        }
        if (this._innerHTML) {
          return this._innerHTML.replace(/<[^>]*>/g, '');
        }
        return '';
      }

      set textContent(text: string) {
        this._textContent = text;
        this._innerHTML = text;
        this.children = [];
      }

      get outerHTML(): string {
        return `<${this.tagName.toLowerCase()}${this.className ? ` class="${this.className}"` : ''}${this.id ? ` id="${this.id}"` : ''}>${this.innerHTML}</${this.tagName.toLowerCase()}>`;
      }

      get innerHTML(): string {
        if (this._innerHTML) return this._innerHTML;
        return this.children.map((c) => c.innerHTML).join('');
      }

      set innerHTML(html: string) {
        this._innerHTML = html;
        this._textContent = null;
        this.children = [];
        const idMatches = html.match(/id="([^"]+)"/g);
        if (idMatches) {
          for (const m of idMatches) {
            const idVal = m.match(/id="([^"]+)"/)?.[1];
            if (idVal) {
              const child = new MockNode('div');
              child.id = idVal;
              this.appendChild(child);
            }
          }
        }
      }

      setAttribute(k: string, v: string) {
        this.attributes[k] = v;
        if (k === 'id') this.id = v;
        if (k === 'class') this.className = v;
      }
      getAttribute(k: string) { return this.attributes[k] ?? null; }
      removeAttribute(k: string) { delete this.attributes[k]; }

      appendChild(child: MockNode) {
        child.parentNode = this;
        this.children.push(child);
        return child;
      }

      replaceChildren(...newChildren: MockNode[]) {
        this.children = [];
        newChildren.forEach((c) => this.appendChild(c));
      }

      addEventListener(event: string, handler: (e: any) => void) {
        if (!this.listeners[event]) this.listeners[event] = [];
        this.listeners[event].push(handler);
      }

      removeEventListener(event: string, handler: (e: any) => void) {
        if (!this.listeners[event]) return;
        this.listeners[event] = this.listeners[event].filter((h) => h !== handler);
      }

      dispatchEvent(event: any) {
        event.target = event.target || this;
        event.currentTarget = this;
        const handlers = this.listeners[event.type] || [];
        for (const h of handlers) {
          h(event);
          if (event._stopPropagation) break;
        }
        if (event.bubbles && this.parentNode && !event._stopPropagation) {
          this.parentNode.dispatchEvent(event);
        }
        return true;
      }

      closest(selector: string): MockNode | null {
        const walk = (start: MockNode | null): MockNode | null => {
          let curr: MockNode | null = start;
          while (curr) {
            if (curr.matches(selector)) return curr;
            curr = curr.parentNode;
          }
          return null;
        };
        return walk(this);
      }

      contains(node: any): boolean {
        let curr = node;
        while (curr) {
          if (curr === this) return true;
          curr = curr.parentNode;
        }
        return false;
      }

      matches(selector: string): boolean {
        if (selector.startsWith('.')) {
          const cls = selector.slice(1);
          return this.classList.contains(cls);
        }
        if (selector.startsWith('#')) {
          return this.id === selector.slice(1);
        }
        if (selector.startsWith('[')) {
          const attrMatch = selector.match(/\[([a-zA-Z0-9_-]+)="?([^"\]]+)"?\]/);
          if (attrMatch) {
            return this.attributes[attrMatch[1]!] === attrMatch[2]!;
          }
        }
        return this.tagName.toLowerCase() === selector.toLowerCase();
      }

      querySelector(selector: string): MockNode | null {
        const search = (node: MockNode): MockNode | null => {
          for (const child of node.children) {
            if (child.matches(selector)) return child;
            const found = search(child);
            if (found) return found;
          }
          return null;
        };
        return search(this);
      }

      querySelectorAll(selector: string): MockNode[] {
        const results: MockNode[] = [];
        const search = (node: MockNode) => {
          for (const child of node.children) {
            if (child.matches(selector)) results.push(child);
            search(child);
          }
        };
        search(this);
        return results;
      }
    }

    class MockMouseEvent implements Event {
      [key: string]: any;
      public type: string;
      public detail: number;
      public bubbles: boolean;
      public relatedTarget: any = null;
      public target: any = null;
      public currentTarget: any = null;
      public _stopPropagation: boolean = false;
      public cancelBubble: boolean = false;
      public cancelable: boolean = true;
      public composed: boolean = false;
      public defaultPrevented: boolean = false;
      public eventPhase: number = 0;
      public isTrusted: boolean = false;
      public returnValue: boolean = true;
      public srcElement: EventTarget | null = null;
      public timeStamp: number = 0;
      public readonly NONE = 0;
      public readonly CAPTURING_PHASE = 1;
      public readonly AT_TARGET = 2;
      public readonly BUBBLING_PHASE = 3;

      constructor(type: string, init?: any) {
        this.type = type;
        this.detail = init?.detail ?? (type === 'dblclick' ? 2 : 1);
        this.bubbles = init?.bubbles ?? true;
        this.relatedTarget = init?.relatedTarget ?? null;
      }

      stopPropagation() {
        this._stopPropagation = true;
      }
      stopImmediatePropagation() {
        this._stopPropagation = true;
      }
      preventDefault() {}
      composedPath(): EventTarget[] {
        return [];
      }
      initEvent(type: string, bubbles?: boolean, cancelable?: boolean) {
        this.type = type;
        if (bubbles !== undefined) this.bubbles = bubbles;
        if (cancelable !== undefined) this.cancelable = cancelable;
      }
    }

    let rootNode: MockNode;

    it('renders week view compressed cluster with 50% first card, stacked depth grayscale for remaining cards, zero-delay expansion and outside-click retraction', async () => {
      rootNode = new MockNode('BODY');
      (globalThis as any).MouseEvent = MockMouseEvent;
      (globalThis as any).window = {
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      };
      (globalThis as any).document = {
        body: rootNode,
        documentElement: rootNode,
        createElement: (tag: string) => new MockNode(tag),
        createTextNode: (text: string) => {
          const t = new MockNode('#text');
          t.textContent = text;
          return t;
        },
        getElementById: (id: string) => rootNode.querySelector(`#${id}`),
        querySelectorAll: (selector: string) => rootNode.querySelectorAll(selector),
        querySelector: (selector: string) => rootNode.querySelector(selector),
        addEventListener: (event: string, handler: any) => rootNode.addEventListener(event, handler),
        removeEventListener: (event: string, handler: any) => rootNode.removeEventListener(event, handler),
        dispatchEvent: (event: any) => rootNode.dispatchEvent(event)
      };

      const headerBar = new MockNode('div');
      headerBar.id = 'm-week-header';
      rootNode.appendChild(headerBar);

      const timelineScroll = new MockNode('div');
      timelineScroll.id = 'm-week-timeline-scroll';
      rootNode.appendChild(timelineScroll);

      const hoursCol = new MockNode('div');
      hoursCol.id = 'm-week-hours-col';
      timelineScroll.appendChild(hoursCol);

      const cols = new MockNode('div');
      cols.id = 'm-week-columns';
      timelineScroll.appendChild(cols);

      const { renderWeekView } = await import('../src/modules/calendar-views');
      const start9am = new Date(2026, 8, 24, 9, 0).getTime();
      const end10am = new Date(2026, 8, 24, 10, 0).getTime();

      const events: any[] = [
        { id: 'evt-1', title: '移动日程1', start_timestamp: start9am, end_timestamp: end10am, is_all_day: false, category_id: 'work', status: 'CONFIRMED' },
        { id: 'evt-2', title: '移动日程2', start_timestamp: start9am, end_timestamp: end10am, is_all_day: false, category_id: 'dev', status: 'CONFIRMED' },
        { id: 'evt-3', title: '移动日程3', start_timestamp: start9am, end_timestamp: end10am, is_all_day: false, category_id: 'life', status: 'CONFIRMED' },
        { id: 'evt-4', title: '移动日程4', start_timestamp: start9am, end_timestamp: end10am, is_all_day: false, category_id: 'health', status: 'CONFIRMED' },
      ];

      const ctx: any = {
        currentYear: 2026,
        currentMonth: 9,
        currentDay: 24,
        currentView: 'week',
        selectedDateKey: '2026-09-24',
        expandedWeekDayKey: null,
        events,
        activePreview: null
      };

      const handlers: any = {
        onRefreshView: vi.fn(),
        onSelectDate: vi.fn((dKey) => { ctx.selectedDateKey = dKey; }),
        onOpenCreateModal: vi.fn(),
        onOpenEditModal: vi.fn()
      };

      renderWeekView(ctx, handlers);

      const columns = rootNode.querySelectorAll('.m-week-c');
      expect(columns.length).toBe(7);

      columns.forEach((col: any) => {
        expect(col.style.flex).toBe('1 1 0%');
      });
      const headerItems = rootNode.querySelectorAll('.m-week-h-item');
      expect(headerItems.length).toBe(7);
      headerItems.forEach((h: any) => {
        expect(h.style.flex).toBe('1 1 0%');
      });

      // Thursday is index 3 (2026-09-24)
      const thuCol = columns[3] as any;
      expect(thuCol).toBeDefined();

      const blocks = thuCol.querySelectorAll('.m-event-b');
      expect(blocks.length).toBe(4);

      // Verify compressed state for 4 overlapping events (>= 3):
      // Card 0: 50% width, left 0%, shows text, no .is-stacked-behind, z-index 10
      const b0 = blocks[0] as any;
      expect(b0.classList.contains('cluster-compressed')).toBe(true);
      expect(b0.classList.contains('comp')).toBe(true);
      expect(b0.classList.contains('is-stacked-behind')).toBe(false);
      expect(b0.style.width).toBe('calc(50% - 2px)');
      expect(b0.style.left).toBe('0%');
      expect(b0.style.zIndex).toBe('10');
      expect(b0.style.filter).toBe('none');

      // Cards 1..3: staggered behind with increasing depth grayscale and stepped left offset
      const b1 = blocks[1] as any;
      expect(b1.classList.contains('cluster-compressed')).toBe(true);
      expect(b1.classList.contains('comp')).toBe(true);
      expect(b1.classList.contains('is-stacked-behind')).toBe(true);
      expect(b1.style.width).toBe('calc(50% - 2px)');
      expect(b1.style.left).toBe('16.666666666666668%');
      expect(b1.style.zIndex).toBe('9');
      expect(b1.style.filter).toContain('grayscale(');

      const b2 = blocks[2] as any;
      expect(b2.classList.contains('is-stacked-behind')).toBe(true);
      expect(b2.style.width).toBe('calc(50% - 2px)');
      expect(b2.style.left).toBe('33.333333333333336%');
      expect(b2.style.zIndex).toBe('8');

      const b3 = blocks[3] as any;
      expect(b3.classList.contains('is-stacked-behind')).toBe(true);
      expect(b3.style.width).toBe('calc(50% - 2px)');
      expect(b3.style.left).toBe('50%');
      expect(b3.style.zIndex).toBe('7');

      // Verify hover behavior on cards in cluster
      b1.dispatchEvent(new MouseEvent('mouseenter', { bubbles: false }));
      expect(b0.classList.contains('is-cluster-hovered')).toBe(true);
      expect(b1.classList.contains('is-cluster-hovered')).toBe(true);
      expect(b2.classList.contains('is-cluster-hovered')).toBe(true);
      expect(b3.classList.contains('is-cluster-hovered')).toBe(true);

      b0.dispatchEvent(new MouseEvent('mouseleave', { bubbles: false, relatedTarget: thuCol }));
      expect(b0.classList.contains('is-cluster-hovered')).toBe(false);

      // Click card to expand
      b0.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));

      expect(ctx.expandedWeekDayKey).toBe('2026-09-24');
      // Expanded day takes 100% width edge to edge
      expect(thuCol.classList.contains('day-expanded')).toBe(true);
      expect(thuCol.style.width).toBe('100%');
      expect(thuCol.style.flex).toBe('1 1 100%');
      expect(thuCol.style.display).toBe('');

      // Sibling columns collapse with animation properties (is-collapsed-sibling, 0px width/flex)
      const monCol = columns[0] as any;
      const wedCol = columns[2] as any;
      const friCol = columns[4] as any;
      expect(monCol.classList.contains('is-collapsed-sibling')).toBe(true);
      expect(monCol.style.width).toBe('0px');
      expect(monCol.style.flex).toBe('0 0 0%');
      expect(wedCol.classList.contains('is-collapsed-sibling')).toBe(true);
      expect(friCol.classList.contains('is-collapsed-sibling')).toBe(true);

      // Verify header centering spacer and expanded states
      const spacerRight = rootNode.querySelector('.m-week-h-spacer-r') as any;
      expect(spacerRight).toBeDefined();
      expect(spacerRight.classList.contains('expanded')).toBe(true);
      expect(spacerRight.style.width).toBe('33px');
      expect(headerItems[3]!.classList.contains('day-expanded')).toBe(true);
      expect(headerItems[0]!.classList.contains('is-collapsed-sibling')).toBe(true);

      expect(b0.classList.contains('cluster-expanded')).toBe(true);
      expect(b0.style.width).toBe('calc(25% - 2px)');
      expect(b0.style.left).toBe('0%');

      expect(b1.classList.contains('is-stacked-behind')).toBe(false);
      expect(b1.style.width).toBe('calc(25% - 2px)');
      expect(b1.style.left).toBe('25%');

      expect(b2.style.left).toBe('50%');
      expect(b3.style.left).toBe('75%');

      // Simulate timer for outside-click listener attachment
      await new Promise((r) => setTimeout(r, 10));

      // Click outside (e.g. empty timeline slot) to retract
      thuCol.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));

      expect(ctx.expandedWeekDayKey).toBeNull();
      expect(thuCol.classList.contains('day-expanded')).toBe(false);
      expect(thuCol.style.flex).toBe('1 1 0%');
      expect(thuCol.style.display).toBe('');

      // All other columns and header items are restored
      expect(monCol.classList.contains('is-collapsed-sibling')).toBe(false);
      expect(monCol.style.display).toBe('');
      expect(monCol.style.flex).toBe('1 1 0%');
      expect(wedCol.style.display).toBe('');
      expect(friCol.style.display).toBe('');
      expect(spacerRight.classList.contains('expanded')).toBe(false);
      expect(spacerRight.style.width).toBe('0px');
      expect(headerItems[3]!.classList.contains('day-expanded')).toBe(false);
      expect(headerItems[0]!.classList.contains('is-collapsed-sibling')).toBe(false);

      expect(b0.classList.contains('cluster-compressed')).toBe(true);
      expect(b0.style.width).toBe('calc(50% - 2px)');
      expect(b0.style.left).toBe('0%');

      expect(b1.classList.contains('is-stacked-behind')).toBe(true);
      expect(b1.style.width).toBe('calc(50% - 2px)');
      expect(b1.style.left).toBe('16.666666666666668%');

      // Expand again to test retracting by clicking "点击收起" on the header item
      b0.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
      expect(ctx.expandedWeekDayKey).toBe('2026-09-24');
      expect(headerItems[3]!.classList.contains('day-expanded')).toBe(true);

      const refreshCallsBefore = handlers.onRefreshView.mock.calls.length;

      // Click "点击收起" on header item
      headerItems[3]!.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));

      // Retracts smoothly with animation state updated and without destroying DOM via onRefreshView
      expect(ctx.expandedWeekDayKey).toBeNull();
      expect(headerItems[3]!.classList.contains('day-expanded')).toBe(false);
      expect(thuCol.classList.contains('day-expanded')).toBe(false);
      expect(thuCol.style.flex).toBe('1 1 0%');
      expect(monCol.classList.contains('is-collapsed-sibling')).toBe(false);
      expect(handlers.onRefreshView.mock.calls.length).toBe(refreshCallsBefore);
    });
  });

  describe('Mobile Year View - 2 Columns per Row & Scrollable Month Matrix', () => {
    it('verifies all 12 months generate valid non-overflow matrices with 2 months per row structure', async () => {
      const { getMonthMatrix } = await import('../src/modules/calendar-views');
      const year = 2026;

      // 12 months in the year
      const months = Array.from({ length: 12 }, (_, i) => i + 1);
      expect(months).toHaveLength(12);

      // In 2-columns-per-row layout, 12 months form exactly 6 rows of 2 months each
      const rows = Math.ceil(months.length / 2);
      expect(rows).toBe(6);

      // Verify each month matrix has strictly either 5 or 6 rows (35 or 42 cells)
      for (const m of months) {
        const cells = getMonthMatrix(year, m);
        expect([35, 42]).toContain(cells.length);

        // Every cell has valid day and dateKey
        expect(cells.every((c) => c.day >= 1 && c.day <= 31)).toBe(true);

        // Current month cells are correctly identified
        const currentMonthCells = cells.filter((c) => c.isCurrentMonth);
        const daysInMonth = new Date(year, m, 0).getDate();
        expect(currentMonthCells).toHaveLength(daysInMonth);
      }
    });
  });

  describe('Mobile Week View Timeline Viewport & Scrollbar Removal', () => {
    it('verifies week and day timeline scrolls are contained within clipping viewports', async () => {
      const { MOBILE_TEMPLATE_HTML } = await import('../src/modules/template');

      // 1. Week View: m-week-timeline-viewport contains m-week-timeline-scroll
      expect(MOBILE_TEMPLATE_HTML).toContain('class="m-week-timeline-viewport" id="m-week-timeline-viewport"');
      expect(MOBILE_TEMPLATE_HTML).toContain('id="m-week-timeline-scroll" class="m-timeline-scroll"');

      const weekViewportRegex = /<div class="m-week-timeline-viewport" id="m-week-timeline-viewport">\s*<div id="m-week-timeline-scroll"/;
      expect(weekViewportRegex.test(MOBILE_TEMPLATE_HTML)).toBe(true);

      // Verify #m-week-header is placed before the viewport, not inside it
      const headerIndex = MOBILE_TEMPLATE_HTML.indexOf('id="m-week-header"');
      const viewportIndex = MOBILE_TEMPLATE_HTML.indexOf('id="m-week-timeline-viewport"');
      const scrollIndex = MOBILE_TEMPLATE_HTML.indexOf('id="m-week-timeline-scroll"');
      expect(headerIndex).toBeGreaterThan(-1);
      expect(viewportIndex).toBeGreaterThan(headerIndex);
      expect(scrollIndex).toBeGreaterThan(viewportIndex);

      // 2. Day View: m-day-timeline-viewport contains m-day-timeline-scroll
      expect(MOBILE_TEMPLATE_HTML).toContain('class="m-day-timeline-viewport" id="m-day-timeline-viewport"');
      expect(MOBILE_TEMPLATE_HTML).toContain('id="m-day-timeline-scroll" class="m-timeline-scroll"');

      const dayViewportRegex = /<div class="m-day-timeline-viewport" id="m-day-timeline-viewport">\s*<div id="m-day-timeline-scroll"/;
      expect(dayViewportRegex.test(MOBILE_TEMPLATE_HTML)).toBe(true);
      // 3. Month View: m-month-bottom-sheet-viewport contains m-month-bottom-sheet
      expect(MOBILE_TEMPLATE_HTML).toContain('class="m-month-bottom-sheet-viewport" id="m-month-bottom-sheet-viewport"');
      expect(MOBILE_TEMPLATE_HTML).toContain('class="m-month-bottom-sheet" id="m-month-bottom-sheet"');

      const monthViewportRegex = /<div class="m-month-bottom-sheet-viewport" id="m-month-bottom-sheet-viewport">\s*<div class="m-month-bottom-sheet" id="m-month-bottom-sheet"/;
      expect(monthViewportRegex.test(MOBILE_TEMPLATE_HTML)).toBe(true);

      // Verify #m-month-matrix-wrapper is placed before the bottom sheet viewport
      const matrixIndex = MOBILE_TEMPLATE_HTML.indexOf('id="m-month-matrix-wrapper"');
      const monthVpIndex = MOBILE_TEMPLATE_HTML.indexOf('id="m-month-bottom-sheet-viewport"');
      expect(matrixIndex).toBeGreaterThan(-1);
      expect(monthVpIndex).toBeGreaterThan(matrixIndex);
    });

    it('verifies style.css enforces universal scrollbar removal and viewport clipping', async () => {
      const fs = await import('fs');
      const path = await import('path');
      const cssPath = path.resolve(__dirname, '../src/style.css');
      const cssContent = fs.readFileSync(cssPath, 'utf-8');

      // Must hide scrollbars across browsers (Firefox, IE/Edge, WebKit/Blink)
      expect(cssContent).toContain('scrollbar-width: none');
      expect(cssContent).toContain('-ms-overflow-style: none');
      expect(cssContent).toContain('::-webkit-scrollbar');
      expect(cssContent).toContain('display: none !important');

      // Viewports must have overflow: hidden to clip card when exceeding topmost position
      expect(cssContent).toContain('.m-week-timeline-viewport');
      expect(cssContent).toContain('.m-month-bottom-sheet-viewport');
      expect(cssContent).toContain('overflow: hidden');
    });
  });

  describe('Astrolabe Compass - Radial Ring Topology Engine', () => {
    let handlers: any;
    let mockCtx: any;

    beforeEach(() => {
      document.body.innerHTML = `
        <div id="m-period-label"></div>
        <div id="m-month-matrix-wrapper" class="m-month-matrix-wrapper">
          <div class="m-weekdays"></div>
          <div id="m-calendar-grid" class="m-grid m-grid-curr"></div>
          <div id="m-calendar-grid-prev"></div>
          <div id="m-calendar-grid-next"></div>
        </div>
        <div id="m-week-header"></div>
        <div id="m-week-timeline-viewport">
          <div id="m-week-hours-col"></div>
          <div id="m-week-columns"></div>
        </div>
        <div id="m-day-header"></div>
        <div id="m-day-timeline-viewport">
          <div id="m-day-hours-col"></div>
          <div id="m-day-column"></div>
        </div>
        <div id="m-year-grid"></div>
      `;

      handlers = {
        onSelectDate: vi.fn(),
        onOpenCreateModal: vi.fn(),
        onOpenEditModal: vi.fn(),
        onRefreshView: vi.fn()
      };

      mockCtx = {
        currentYear: 2026,
        currentMonth: 10,
        currentDay: 13,
        currentView: 'month',
        selectedDateKey: '2026-10-13',
        expandedWeekDayKey: null,
        events: [
          {
            id: 'evt-astrolabe-1',
            title: '星轨研发评审',
            start_timestamp: new Date('2026-10-13T10:00:00').getTime(),
            end_timestamp: new Date('2026-10-13T12:00:00').getTime(),
            category_id: 'work',
            is_all_day: 0
          }
        ],
        editingEventId: null,
        activeSkinId: 'astrolabe-compass'
      };
    });

    it('correctly detects astrolabe-compass radial skin', async () => {
      const { isRadialRingSkin } = await import('../src/modules/calendar-views');
      expect(isRadialRingSkin(mockCtx)).toBe(true);

      mockCtx.activeSkinId = 'default-light';
      expect(isRadialRingSkin(mockCtx)).toBe(false);
    });

    it('renders radial month astrolabe dial with nodes and center hub', async () => {
      const { renderMonthView } = await import('../src/modules/calendar-views');
      renderMonthView(mockCtx, handlers);

      const grid = document.getElementById('m-calendar-grid');
      const dial = grid?.querySelector('.astrolabe-month-dial');
      expect(dial).toBeTruthy();
      expect(grid?.style.display).toBe('flex');
      expect(grid?.style.gridTemplateColumns).toBe('none');

      const hub = dial?.querySelector('.astrolabe-center-hub');
      expect(hub?.innerHTML).toContain('10月');

      const nodes = dial?.querySelectorAll('.astrolabe-node');
      expect(nodes?.length).toBe(31);

      const day13Node = nodes?.[12] as HTMLElement;
      day13Node?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(handlers.onSelectDate).toHaveBeenCalledWith('2026-10-13', 2026, 10, 13);
    });

    it('renders radial week astrolabe dial with 7 heptagram weekday nodes and mounts interactive agenda card', async () => {
      const { renderWeekView } = await import('../src/modules/calendar-views');
      mockCtx.currentView = 'week';
      renderWeekView(mockCtx, handlers);

      const cols = document.getElementById('m-week-columns');
      const dial = cols?.querySelector('.astrolabe-week-dial');
      expect(dial).toBeTruthy();
      expect(cols?.style.display).toBe('flex');
      expect(cols?.style.flexDirection).toBe('column');

      const nodes = dial?.querySelectorAll('.astrolabe-node');
      expect(nodes?.length).toBe(7);

      const hoursCol = document.getElementById('m-week-hours-col');
      expect(hoursCol?.style.display).toBe('none');

      // Verify that agenda card is mounted below the dial with current day's events
      const agendaCard = cols?.querySelector('.astrolabe-agenda-card');
      expect(agendaCard).toBeTruthy();
      expect(agendaCard?.textContent).toContain('星轨研发评审');

      // Verify add button is rendered inside agenda card
      const addBtn = agendaCard?.querySelector('.astrolabe-agenda-add-btn') as HTMLElement;
      expect(addBtn).toBeTruthy();
      addBtn?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(handlers.onOpenCreateModal).toHaveBeenCalled();

      // Test clicking another weekday node switches date and agenda card
      const mondayNode = nodes?.[0] as HTMLElement;
      mondayNode?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(handlers.onSelectDate).toHaveBeenCalled();
    });

    it('renders radial day astrolabe dial with 24 hour ticks and orbital event arcs and agenda card', async () => {
      const { renderDayView } = await import('../src/modules/calendar-views');
      mockCtx.currentView = 'day';
      renderDayView(mockCtx, handlers);

      const col = document.getElementById('m-day-column');
      const dial = col?.querySelector('.astrolabe-day-dial');
      expect(dial).toBeTruthy();
      expect(col?.style.display).toBe('flex');

      const hoursTicks = dial?.querySelectorAll('.astrolabe-node');
      expect(hoursTicks?.length).toBe(24);

      const eventArcs = dial?.querySelectorAll('.astrolabe-event-arc');
      expect(eventArcs?.length).toBeGreaterThanOrEqual(1);

      const arc = eventArcs?.[0] as SVGElement;
      arc?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(handlers.onOpenEditModal).toHaveBeenCalled();

      const agendaCard = col?.querySelector('.astrolabe-agenda-card');
      expect(agendaCard).toBeTruthy();
      expect(agendaCard?.textContent).toContain('星轨研发评审');

      // Verify hours are in clockwise clock order with 0:00 at the very top (0 degrees)
      const { PolarGeometryEngine } = await import('@blocko/ui');
      expect(PolarGeometryEngine.minuteToDayAngle(0)).toBe(0);
      expect(PolarGeometryEngine.minuteToDayAngle(6 * 60)).toBe(90);
      expect(PolarGeometryEngine.minuteToDayAngle(12 * 60)).toBe(180);
      expect(PolarGeometryEngine.minuteToDayAngle(18 * 60)).toBe(270);

      // Major hour ticks should contain labels 0, 6, 12, 18
      const tick0 = hoursTicks?.[0] as HTMLElement;
      expect(tick0?.textContent).toContain('0');
      const tick6 = hoursTicks?.[6] as HTMLElement;
      expect(tick6?.textContent).toContain('6');
      const tick12 = hoursTicks?.[12] as HTMLElement;
      expect(tick12?.textContent).toContain('12');
      const tick18 = hoursTicks?.[18] as HTMLElement;
      expect(tick18?.textContent).toContain('18');
    });

    it('renders radial year astrolabe dial with 12 zodiac month nodes', async () => {
      const { renderYearView } = await import('../src/modules/calendar-views');
      mockCtx.currentView = 'year';
      renderYearView(mockCtx, handlers);

      const yearGrid = document.getElementById('m-year-grid');
      const dial = yearGrid?.querySelector('.astrolabe-year-dial');
      expect(dial).toBeTruthy();

      const monthNodes = dial?.querySelectorAll('.astrolabe-node');
      expect(monthNodes?.length).toBe(12);
    });

    it('cleanly rolls back to Cartesian layout when switching back to default-light skin', async () => {
      const { renderMonthView, renderWeekView, renderDayView, renderYearView } = await import('../src/modules/calendar-views');

      mockCtx.activeSkinId = 'default-light';

      mockCtx.currentView = 'month';
      renderMonthView(mockCtx, handlers);
      const grid = document.getElementById('m-calendar-grid');
      expect(grid?.style.display).toBe('');
      expect(grid?.style.gridTemplateColumns).toBe('');

      mockCtx.currentView = 'week';
      renderWeekView(mockCtx, handlers);
      const cols = document.getElementById('m-week-columns');
      const hoursCol = document.getElementById('m-week-hours-col');
      expect(cols?.style.display).toBe('');
      expect(hoursCol?.style.display).toBe('');

      mockCtx.currentView = 'day';
      renderDayView(mockCtx, handlers);
      const col = document.getElementById('m-day-column');
      const dayHours = document.getElementById('m-day-hours-col');
      expect(col?.style.display).toBe('');
      expect(dayHours?.style.display).toBe('');

      mockCtx.currentView = 'year';
      renderYearView(mockCtx, handlers);
      const yearGrid = document.getElementById('m-year-grid');
      expect(yearGrid?.style.display).toBe('');
    });
  });

  describe('Mobile Skin Protocol, XSS Safety & Free Board Topology', () => {
    it('resolves manifest topology across all 3 modes and renders free_board month cards cleanly', async () => {
      const { getActiveViewTopology, renderMonthView } = await import('../src/modules/calendar-views');
      const ctx: any = {
        currentYear: 2026,
        currentMonth: 10,
        currentDay: 13,
        currentView: 'month',
        selectedDateKey: '2026-10-13',
        expandedWeekDayKey: null,
        events: [],
        editingEventId: null,
        activeSkinId: 'parchment-scrapbook'
      };
      const handlers: any = {
        onSelectDate: vi.fn(),
        onOpenCreateModal: vi.fn(),
        onOpenEditModal: vi.fn(),
        onRefreshView: vi.fn()
      };

      expect(getActiveViewTopology(ctx, 'month')).toBe('free_board');
      renderMonthView(ctx, handlers);
      const wrapper = document.getElementById('m-month-matrix-wrapper');
      const grid = document.getElementById('m-calendar-grid');
      expect(wrapper?.classList.contains('is-free-board')).toBe(true);
      expect(grid?.querySelectorAll('.m-free-board-card').length).toBeGreaterThan(28);

      // Roll back cleanly to linear_grid
      ctx.activeSkinId = 'default-light';
      expect(getActiveViewTopology(ctx, 'month')).toBe('linear_grid');
      renderMonthView(ctx, handlers);
      expect(wrapper?.classList.contains('is-free-board')).toBe(false);
    });

    it('renders event titles safely without injecting HTML tags in mobile day and sidebar views', async () => {
      const { renderDayView, renderSidebarDetails } = await import('../src/modules/calendar-views');
      const ctx: any = {
        currentYear: 2026,
        currentMonth: 10,
        currentDay: 13,
        currentView: 'day',
        selectedDateKey: '2026-10-13',
        expandedWeekDayKey: null,
        events: [
          {
            id: 'evt-mobile-xss',
            title: '<img src=x onerror=alert(1)>会议',
            start_timestamp: new Date(2026, 9, 13, 10, 0).getTime(),
            end_timestamp: new Date(2026, 9, 13, 11, 0).getTime(),
            is_all_day: false,
            category_id: 'work',
            status: 'CONFIRMED'
          }
        ],
        editingEventId: null,
        activeSkinId: 'default-light'
      };
      const handlers: any = {
        onSelectDate: vi.fn(),
        onOpenCreateModal: vi.fn(),
        onOpenEditModal: vi.fn(),
        onRefreshView: vi.fn()
      };

      renderDayView(ctx, handlers);
      const dayCol = document.getElementById('m-day-column');
      expect(dayCol?.querySelector('img')).toBeNull();
      expect(dayCol?.textContent).toContain('<img src=x onerror=alert(1)>会议');

      const eventsHost = document.createElement('div');
      eventsHost.id = 'm-selected-events';
      document.body.appendChild(eventsHost);

      renderSidebarDetails(ctx, handlers);
      const eventsList = document.getElementById('m-selected-events');
      expect(eventsList).toBeTruthy();
      expect(eventsList?.querySelector('img')).toBeNull();
    });
  });
});
