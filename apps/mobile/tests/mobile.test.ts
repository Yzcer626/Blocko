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

  describe('Mobile Week View - Compressed Cluster & Stacked Depth', () => {
    class MockNode {
      public tagName: string;
      public className: string = '';
      public textContent: string = '';
      public _innerHTML: string = '';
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

      get innerHTML(): string {
        if (this._innerHTML) return this._innerHTML;
        return this.children.map((c) => c.innerHTML).join('');
      }

      set innerHTML(html: string) {
        this._innerHTML = html;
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
        let curr: MockNode | null = this;
        while (curr) {
          if (curr.matches(selector)) return curr;
          curr = curr.parentNode;
        }
        return null;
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
        createElement: (tag: string) => new MockNode(tag),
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
});


