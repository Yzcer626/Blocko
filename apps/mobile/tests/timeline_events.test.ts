import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import type { CalendarEvent } from '@blocko/core';
import { layoutOverlappingTimeline } from '@blocko/ui';
import type { CalendarAppContext } from '../src/modules/calendar-state';
import {
  type MobileViewHandlers,
  eventsToTimelineItems,
  partitionDayTimelineEvents,
  renderWeekView,
  renderDayView,
  renderRadialDayView
} from '../src/modules/calendar-views';
import { TIMELINE_PAD_TOP } from '../src/modules/calendar-views/week-layout';

function makeEvent(
  partial: Partial<CalendarEvent> & {
    id: string;
    title: string;
    start_timestamp: number;
    end_timestamp: number;
  }
): CalendarEvent {
  return {
    is_all_day: false,
    category_id: 'work',
    status: 'CONFIRMED',
    created_at: 1700000000000,
    updated_at: 1700000000000,
    is_deleted: 0,
    reminders: [],
    ...partial
  };
}

function ts(y: number, m: number, d: number, hh = 0, mm = 0, ss = 0, ms = 0): number {
  return new Date(y, m - 1, d, hh, mm, ss, ms).getTime();
}

describe('Mobile BUG-04: Timeline All-Day & Multi-Day Partitioning / Clipping', () => {
  it('excludes explicit all-day events from 24h timed lanes and prevents squeezing conflict clusters', () => {
    const allDayEvt = makeEvent({
      id: 'allday-1',
      title: '国庆假期',
      start_timestamp: ts(2026, 9, 24, 0, 0, 0, 0),
      end_timestamp: ts(2026, 9, 24, 23, 59, 59, 999),
      is_all_day: true
    });
    const timedA = makeEvent({
      id: 'timed-a',
      title: '架构评审',
      start_timestamp: ts(2026, 9, 24, 9, 0),
      end_timestamp: ts(2026, 9, 24, 10, 0)
    });
    const timedB = makeEvent({
      id: 'timed-b',
      title: '需求同步',
      start_timestamp: ts(2026, 9, 24, 9, 30),
      end_timestamp: ts(2026, 9, 24, 10, 30)
    });

    const partitioned = partitionDayTimelineEvents('2026-09-24', [allDayEvt, timedA, timedB]);

    expect(partitioned.allDay).toHaveLength(1);
    expect(partitioned.allDay[0]?.id).toBe('allday-1');
    expect(partitioned.allDay[0]?.isSpanBanner).toBe(false);
    expect(partitioned.allDay[0]?.phase).toBe('single');

    expect(partitioned.timed).toHaveLength(2);
    expect(partitioned.timed.map((i) => i.id)).toEqual(['timed-a', 'timed-b']);

    const timelineItems = eventsToTimelineItems('2026-09-24', [allDayEvt, timedA, timedB]);
    expect(timelineItems.map((i) => i.id)).toEqual(['timed-a', 'timed-b']);

    const allocated = layoutOverlappingTimeline(timelineItems);
    expect(allocated).toHaveLength(2);
    expect(allocated.every((a) => a.totalColumns === 2)).toBe(true);
  });

  it('slices a 2-day overnight timed event (22:00 Day 1 -> 02:00 Day 2) without 30m truncation', () => {
    const overnight = makeEvent({
      id: 'overnight-1',
      title: '夜间发布窗口',
      start_timestamp: ts(2026, 9, 24, 22, 0),
      end_timestamp: ts(2026, 9, 25, 2, 0)
    });

    const day1 = partitionDayTimelineEvents('2026-09-24', [overnight]);
    expect(day1.allDay).toHaveLength(0);
    expect(day1.timed).toHaveLength(1);
    expect(day1.timed[0]).toMatchObject({
      id: 'overnight-1',
      startMinute: 22 * 60,
      endMinute: 1440,
      phase: 'start',
      isMultiDay: true,
      isZeroDuration: false
    });

    const day2 = partitionDayTimelineEvents('2026-09-25', [overnight]);
    expect(day2.allDay).toHaveLength(0);
    expect(day2.timed).toHaveLength(1);
    expect(day2.timed[0]).toMatchObject({
      id: 'overnight-1',
      startMinute: 0,
      endMinute: 2 * 60,
      phase: 'end',
      isMultiDay: true,
      isZeroDuration: false
    });

    const day3 = partitionDayTimelineEvents('2026-09-26', [overnight]);
    expect(day3.allDay).toHaveLength(0);
    expect(day3.timed).toHaveLength(0);
  });

  it('slices a 3-day timed event into first-day timed, middle-day all-day banner, and final-day timed', () => {
    const trip = makeEvent({
      id: 'trip-3d',
      title: '上海出差',
      start_timestamp: ts(2026, 9, 21, 10, 0),
      end_timestamp: ts(2026, 9, 23, 15, 0)
    });

    const d1 = partitionDayTimelineEvents('2026-09-21', [trip]);
    expect(d1.allDay).toHaveLength(0);
    expect(d1.timed[0]).toMatchObject({
      id: 'trip-3d',
      startMinute: 600,
      endMinute: 1440,
      phase: 'start',
      isMultiDay: true
    });

    const d2 = partitionDayTimelineEvents('2026-09-22', [trip]);
    expect(d2.timed).toHaveLength(0);
    expect(d2.allDay[0]).toMatchObject({
      id: 'trip-3d',
      phase: 'middle',
      isMultiDay: true,
      isSpanBanner: true
    });

    const d3 = partitionDayTimelineEvents('2026-09-23', [trip]);
    expect(d3.allDay).toHaveLength(0);
    expect(d3.timed[0]).toMatchObject({
      id: 'trip-3d',
      startMinute: 0,
      endMinute: 900,
      phase: 'end',
      isMultiDay: true
    });
  });

  it('handles exact midnight boundaries without phantom next-day blocks and only uses 30m fallback for zero-duration events', () => {
    const endsAtMidnight = makeEvent({
      id: 'midnight-end',
      title: '晚间值班',
      start_timestamp: ts(2026, 9, 24, 22, 0),
      end_timestamp: ts(2026, 9, 25, 0, 0)
    });

    expect(partitionDayTimelineEvents('2026-09-24', [endsAtMidnight]).timed[0]).toMatchObject({
      startMinute: 1320,
      endMinute: 1440
    });
    expect(partitionDayTimelineEvents('2026-09-25', [endsAtMidnight]).timed).toHaveLength(0);
    expect(partitionDayTimelineEvents('2026-09-25', [endsAtMidnight]).allDay).toHaveLength(0);

    const full24h = makeEvent({
      id: 'full-24h',
      title: '全天候压测',
      start_timestamp: ts(2026, 9, 24, 0, 0),
      end_timestamp: ts(2026, 9, 25, 0, 0),
      is_all_day: false
    });
    const f1 = partitionDayTimelineEvents('2026-09-24', [full24h]);
    expect(f1.timed).toHaveLength(0);
    expect(f1.allDay[0]).toMatchObject({ id: 'full-24h', isSpanBanner: true });

    const pointMidday = makeEvent({
      id: 'zero-midday',
      title: '里程碑截止',
      start_timestamp: ts(2026, 9, 24, 14, 0),
      end_timestamp: ts(2026, 9, 24, 14, 0)
    });
    expect(partitionDayTimelineEvents('2026-09-24', [pointMidday]).timed[0]).toMatchObject({
      startMinute: 840,
      endMinute: 870,
      isZeroDuration: true
    });
  });

  it('preserves recurring (RRULE) event timing when expanded on a later target day', () => {
    const dailyStandup = makeEvent({
      id: 'daily-standup',
      title: '每日站会',
      start_timestamp: ts(2026, 9, 20, 9, 30),
      end_timestamp: ts(2026, 9, 20, 10, 0),
      rrule: 'RRULE:FREQ=DAILY;INTERVAL=1'
    });

    const res = partitionDayTimelineEvents('2026-09-24', [dailyStandup]);
    expect(res.allDay).toHaveLength(0);
    expect(res.timed[0]).toMatchObject({
      id: 'daily-standup',
      startMinute: 570,
      endMinute: 600,
      phase: 'single',
      isMultiDay: false
    });
  });
});

describe('Mobile BUG-04: Week, Day & Radial View All-Day Banner and Clipped Multi-Day Rendering', () => {
  interface MockDomEvent {
    type: string;
    detail?: number;
    bubbles?: boolean;
    target?: MockNode | null;
    currentTarget?: MockNode | null;
    _stopPropagation?: boolean;
    stopPropagation?: () => void;
    preventDefault?: () => void;
  }

  type MockEventListener = (e: MockDomEvent) => void;

  class MockNode {
    public tagName: string;
    public className = '';
    private _textContent = '';
    public _innerHTML = '';
    public id = '';
    public title = '';
    public attributes: Record<string, string> = {};
    public children: MockNode[] = [];
    public parentNode: MockNode | null = null;
    public dataset: Record<string, string> = {};
    public scrollLeft = 0;
    public scrollTop = 0;
    public offsetWidth = 375;
    public clientWidth = 375;
    public classList: {
      add: (...cls: string[]) => void;
      remove: (...cls: string[]) => void;
      contains: (cls: string) => boolean;
    };
    public style: {
      setProperty: (k: string, v: string) => void;
      getPropertyValue: (k: string) => string;
      [key: string]: unknown;
    };
    private listeners: Record<string, Array<MockEventListener>> = {};

    constructor(tag: string) {
      this.tagName = tag.toUpperCase();
      const styles: Record<string, string> = {};
      this.style = {
        setProperty: (k: string, v: string) => {
          styles[k] = v;
        },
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

    get textContent(): string {
      if (this.children.length > 0) {
        return this.children.map((c) => c.textContent).join('');
      }
      if (this._innerHTML) {
        return this._innerHTML.replace(/<[^>]*>/g, '');
      }
      return this._textContent;
    }

    set textContent(v: string) {
      this._textContent = v;
      this._innerHTML = '';
      this.children = [];
    }

    get innerHTML(): string {
      if (this._innerHTML) return this._innerHTML;
      return this.children.map((c) => c.innerHTML).join('');
    }

    set innerHTML(v: string) {
      this._innerHTML = v;
      this._textContent = '';
      this.children = [];
    }

    setAttribute(k: string, v: string) {
      this.attributes[k] = v;
      if (k === 'id') this.id = v;
      if (k === 'class') this.className = v;
    }

    getAttribute(k: string) {
      return this.attributes[k] ?? null;
    }

    removeAttribute(k: string) {
      delete this.attributes[k];
    }

    appendChild(child: MockNode) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    }

    insertBefore(newNode: MockNode, refNode: MockNode | null) {
      newNode.parentNode = this;
      const idx = refNode ? this.children.indexOf(refNode) : -1;
      if (idx === -1) {
        this.children.push(newNode);
      } else {
        this.children.splice(idx, 0, newNode);
      }
      return newNode;
    }

    replaceChildren(...newChildren: MockNode[]) {
      this._textContent = '';
      this._innerHTML = '';
      this.children = [];
      newChildren.forEach((c) => this.appendChild(c));
    }

    addEventListener(event: string, handler: MockEventListener) {
      if (!this.listeners[event]) this.listeners[event] = [];
      this.listeners[event]!.push(handler);
    }

    removeEventListener(event: string, handler: MockEventListener) {
      if (!this.listeners[event]) return;
      this.listeners[event] = this.listeners[event]!.filter((h) => h !== handler);
    }

    dispatchEvent(event: MockDomEvent) {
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
      if (this.matches(selector)) return this;
      let curr: MockNode | null = this.parentNode;
      while (curr) {
        if (curr.matches(selector)) return curr;
        curr = curr.parentNode;
      }
      return null;
    }

    contains(node: MockNode | null): boolean {
      let curr = node;
      while (curr) {
        if (curr === this) return true;
        curr = curr.parentNode;
      }
      return false;
    }

    matches(selector: string): boolean {
      if (selector.startsWith('.')) return this.classList.contains(selector.slice(1));
      if (selector.startsWith('#')) return this.id === selector.slice(1);
      if (selector.startsWith('[')) {
        const attrMatch = selector.match(/\[([a-zA-Z0-9_-]+)="?([^"\]]+)"?\]/);
        if (attrMatch) return this.attributes[attrMatch[1]!] === attrMatch[2]!;
      }
      return this.tagName.toLowerCase() === selector.toLowerCase();
    }

    querySelector(selector: string): MockNode | null {
      for (const child of this.children) {
        if (child.matches(selector)) return child;
        const found = child.querySelector(selector);
        if (found) return found;
      }
      return null;
    }

    querySelectorAll(selector: string): MockNode[] {
      const results: MockNode[] = [];
      const walk = (node: MockNode) => {
        for (const child of node.children) {
          if (child.matches(selector)) results.push(child);
          walk(child);
        }
      };
      walk(this);
      return results;
    }
  }

  class MockMouseEvent implements MockDomEvent {
    public type: string;
    public detail: number;
    public bubbles: boolean;
    public target: MockNode | null = null;
    public currentTarget: MockNode | null = null;
    public _stopPropagation = false;

    constructor(type: string, init?: { detail?: number; bubbles?: boolean }) {
      this.type = type;
      this.detail = init?.detail ?? (type === 'dblclick' ? 2 : 1);
      this.bubbles = init?.bubbles ?? true;
    }

    stopPropagation() {
      this._stopPropagation = true;
    }
    preventDefault() {}
  }

  let rootNode: MockNode;
  let handlers: MobileViewHandlers;
  const globalRecord = globalThis as unknown as Record<string, unknown>;
  const origDocument = globalRecord.document;
  const origMouseEvent = globalRecord.MouseEvent;
  const origWindow = globalRecord.window;
  const windowListeners: Record<string, Array<(e?: unknown) => void>> = {};

  beforeAll(() => {
    rootNode = new MockNode('BODY');
    globalRecord.MouseEvent = MockMouseEvent;
    globalRecord.window = {
      addEventListener: (event: string, handler: (e?: unknown) => void) => {
        if (!windowListeners[event]) windowListeners[event] = [];
        windowListeners[event]!.push(handler);
      },
      removeEventListener: (event: string, handler: (e?: unknown) => void) => {
        if (!windowListeners[event]) return;
        windowListeners[event] = windowListeners[event]!.filter((h) => h !== handler);
      }
    };
    globalRecord.document = {
      body: rootNode,
      documentElement: rootNode,
      head: new MockNode('HEAD'),
      createElement: (tag: string) => new MockNode(tag),
      createElementNS: (_ns: string, tag: string) => new MockNode(tag),
      createTextNode: (text: string) => {
        const t = new MockNode('#text');
        t.textContent = text;
        return t;
      },
      getElementById: (id: string) => rootNode.querySelector(`#${id}`),
      querySelectorAll: (selector: string) => rootNode.querySelectorAll(selector),
      querySelector: (selector: string) => rootNode.querySelector(selector),
      addEventListener: (event: string, handler: MockEventListener) => rootNode.addEventListener(event, handler),
      removeEventListener: (event: string, handler: MockEventListener) => rootNode.removeEventListener(event, handler),
      dispatchEvent: (event: MockDomEvent) => rootNode.dispatchEvent(event)
    };
  });

  afterAll(() => {
    globalRecord.document = origDocument;
    globalRecord.MouseEvent = origMouseEvent;
    globalRecord.window = origWindow;
  });

  beforeEach(() => {
    vi.useFakeTimers();
    rootNode.children = [];

    const weekContainer = new MockNode('div');
    weekContainer.id = 'm-view-container-week';
    const weekHeader = new MockNode('div');
    weekHeader.id = 'm-week-header';
    const weekViewport = new MockNode('div');
    weekViewport.id = 'm-week-timeline-viewport';
    const weekScroll = new MockNode('div');
    weekScroll.id = 'm-week-timeline-scroll';
    const weekHours = new MockNode('div');
    weekHours.id = 'm-week-hours-col';
    const weekCols = new MockNode('div');
    weekCols.id = 'm-week-columns';
    weekScroll.appendChild(weekHours);
    weekScroll.appendChild(weekCols);
    weekViewport.appendChild(weekScroll);
    weekContainer.appendChild(weekHeader);
    weekContainer.appendChild(weekViewport);
    rootNode.appendChild(weekContainer);

    const dayContainer = new MockNode('div');
    dayContainer.id = 'm-view-container-day';
    const dayHeader = new MockNode('div');
    dayHeader.id = 'm-day-header';
    const dayViewport = new MockNode('div');
    dayViewport.id = 'm-day-timeline-viewport';
    const dayScroll = new MockNode('div');
    dayScroll.id = 'm-day-timeline-scroll';
    const dayHours = new MockNode('div');
    dayHours.id = 'm-day-hours-col';
    const dayCol = new MockNode('div');
    dayCol.id = 'm-day-column';
    dayScroll.appendChild(dayHours);
    dayScroll.appendChild(dayCol);
    dayViewport.appendChild(dayScroll);
    dayContainer.appendChild(dayHeader);
    dayContainer.appendChild(dayViewport);
    rootNode.appendChild(dayContainer);

    handlers = {
      onSelectDate: vi.fn(),
      onOpenCreateModal: vi.fn(),
      onOpenEditModal: vi.fn(),
      onRefreshView: vi.fn()
    };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('renders Week view all-day banner above viewport, isolates 24h cluster lanes, syncs expansion, and hides on radial skin', () => {
    const allDayEvt = makeEvent({
      id: 'wk-allday',
      title: '公司年会',
      start_timestamp: ts(2026, 9, 24, 0, 0),
      end_timestamp: ts(2026, 9, 24, 23, 59, 59, 999),
      is_all_day: true
    });
    const tripEvt = makeEvent({
      id: 'wk-trip',
      title: '三日集训',
      start_timestamp: ts(2026, 9, 21, 10, 0),
      end_timestamp: ts(2026, 9, 23, 15, 0)
    });
    const t1 = makeEvent({
      id: 'wk-t1',
      title: '冲突A',
      start_timestamp: ts(2026, 9, 24, 9, 0),
      end_timestamp: ts(2026, 9, 24, 10, 0)
    });
    const t2 = makeEvent({
      id: 'wk-t2',
      title: '冲突B',
      start_timestamp: ts(2026, 9, 24, 9, 15),
      end_timestamp: ts(2026, 9, 24, 10, 15)
    });
    const t3 = makeEvent({
      id: 'wk-t3',
      title: '冲突C',
      start_timestamp: ts(2026, 9, 24, 9, 30),
      end_timestamp: ts(2026, 9, 24, 10, 30)
    });

    const ctx: CalendarAppContext = {
      currentYear: 2026,
      currentMonth: 9,
      currentDay: 24,
      currentView: 'week',
      selectedDateKey: '2026-09-24',
      expandedWeekDayKey: null,
      events: [allDayEvt, tripEvt, t1, t2, t3],
      editingEventId: null,
      activeSkinId: 'default-light'
    };

    renderWeekView(ctx, handlers);

    const weekContainer = rootNode.querySelector('#m-view-container-week')!;
    const strip = rootNode.querySelector('#m-week-allday-strip')!;
    expect(strip).toBeTruthy();
    expect(strip.getAttribute('data-has-events')).toBe('true');
    expect(strip.style.display).toBe('flex');

    expect(weekContainer.children.map((el) => el.id)).toEqual([
      'm-week-header',
      'm-week-allday-strip',
      'm-week-timeline-viewport'
    ]);

    const alldayCells = strip.querySelectorAll('.m-week-allday-cell');
    expect(alldayCells).toHaveLength(7);

    // Day 2 of 3-day timed trip (2026-09-22, Tuesday idx 1) appears as span banner chip
    const tueAllDayChip = alldayCells[1]!.querySelector('[data-entity-id="wk-trip"]')!;
    expect(tueAllDayChip).toBeTruthy();
    expect(tueAllDayChip.getAttribute('data-allday-kind')).toBe('multiday-span');

    // Thursday (idx 3) has explicit all-day chip
    const thuAllDayChip = alldayCells[3]!.querySelector('[data-entity-id="wk-allday"]')!;
    expect(thuAllDayChip).toBeTruthy();
    expect(thuAllDayChip.getAttribute('data-allday-kind')).toBe('allday');

    thuAllDayChip.dispatchEvent(new MockMouseEvent('click', { bubbles: true }));
    expect(handlers.onSelectDate).toHaveBeenCalledWith('2026-09-24', 2026, 9, 24);
    expect(handlers.onOpenEditModal).toHaveBeenCalledWith(allDayEvt);

    // Thursday timed column contains only the 3 timed events (NOT the all-day event)
    const weekCols = rootNode.querySelectorAll('.m-week-c');
    const thuBlocks = weekCols[3]!.querySelectorAll('.m-event-b');
    expect(thuBlocks).toHaveLength(3);
    expect(weekCols[3]!.querySelector('.m-overlap-summary')?.textContent).toBe('3项');
    expect(weekCols[3]!.querySelector('[data-entity-id="wk-allday"]')).toBeNull();

    // Expanding Thursday cluster expands matching all-day cell and collapses siblings
    thuBlocks[0]!.dispatchEvent(new MockMouseEvent('click', { bubbles: true }));
    expect(ctx.expandedWeekDayKey).toBe('2026-09-24');
    expect(alldayCells[3]!.classList.contains('day-expanded')).toBe(true);
    expect(alldayCells[0]!.classList.contains('is-collapsed-sibling')).toBe(true);
    expect(strip.querySelector('.m-week-allday-spacer-r')?.classList.contains('expanded')).toBe(true);

    // Day 1 (Mon idx 0) & Day 3 (Wed idx 2) of 3-day trip have clipped timed slices (not 30m!)
    const monTripBlock = weekCols[0]!.querySelector('[data-entity-id="wk-trip"]')!;
    expect(monTripBlock).toBeTruthy();
    expect(monTripBlock.classList.contains('is-multiday-slice')).toBe(true);
    expect(monTripBlock.getAttribute('data-multiday-phase')).toBe('start');
    expect(monTripBlock.style.top).toBe(`${TIMELINE_PAD_TOP + (600 * 48) / 60}px`);
    expect(monTripBlock.style.height).toBe(`${(840 * 48) / 60}px`);

    const wedTripBlock = weekCols[2]!.querySelector('[data-entity-id="wk-trip"]')!;
    expect(wedTripBlock).toBeTruthy();
    expect(wedTripBlock.getAttribute('data-multiday-phase')).toBe('end');
    expect(wedTripBlock.style.top).toBe(`${TIMELINE_PAD_TOP}px`);
    expect(wedTripBlock.style.height).toBe(`${(900 * 48) / 60}px`);

    // Switching to radial skin hides #m-week-allday-strip
    ctx.activeSkinId = 'astrolabe-compass';
    renderWeekView(ctx, handlers);
    expect(rootNode.querySelector('#m-week-allday-strip')?.style.display).toBe('none');
  });

  it('renders Day view all-day strip and properly clips overnight timed blocks without 30m truncation', () => {
    const allDayEvt = makeEvent({
      id: 'day-allday',
      title: '全天休假',
      start_timestamp: ts(2026, 9, 24, 0, 0),
      end_timestamp: ts(2026, 9, 24, 23, 59, 59, 999),
      is_all_day: true
    });
    const overnightEvt = makeEvent({
      id: 'day-overnight',
      title: '跨夜值守',
      start_timestamp: ts(2026, 9, 24, 22, 0),
      end_timestamp: ts(2026, 9, 25, 2, 0)
    });

    const ctx: CalendarAppContext = {
      currentYear: 2026,
      currentMonth: 9,
      currentDay: 24,
      currentView: 'day',
      selectedDateKey: '2026-09-24',
      expandedWeekDayKey: null,
      events: [allDayEvt, overnightEvt],
      editingEventId: null,
      activeSkinId: 'default-light'
    };

    renderDayView(ctx, handlers);

    const dayContainer = rootNode.querySelector('#m-view-container-day')!;
    const strip = rootNode.querySelector('#m-day-allday-strip')!;
    expect(strip).toBeTruthy();
    expect(strip.style.display).toBe('flex');
    expect(dayContainer.children.map((el) => el.id)).toEqual([
      'm-day-header',
      'm-day-allday-strip',
      'm-day-timeline-viewport'
    ]);

    const chip = strip.querySelector('[data-entity-id="day-allday"]')!;
    expect(chip).toBeTruthy();
    chip.dispatchEvent(new MockMouseEvent('click', { bubbles: true }));
    expect(handlers.onOpenEditModal).toHaveBeenCalledWith(allDayEvt);

    const dayCol = rootNode.querySelector('#m-day-column')!;
    expect(dayCol.querySelector('[data-entity-id="day-allday"]')).toBeNull();
    const overnightBlock = dayCol.querySelector('[data-entity-id="day-overnight"]')!;
    expect(overnightBlock).toBeTruthy();
    expect(overnightBlock.classList.contains('is-multiday-slice')).toBe(true);
    expect(overnightBlock.getAttribute('data-multiday-phase')).toBe('start');
    expect(overnightBlock.style.top).toBe(`${TIMELINE_PAD_TOP + (1320 * 48) / 60}px`);
    expect(overnightBlock.style.height).toBe(`${(120 * 48) / 60}px`);

    // Day 2: 2026-09-25 -> allDay strip hides, overnight event spans 00:00 -> 02:00 (96px)
    ctx.selectedDateKey = '2026-09-25';
    ctx.currentDay = 25;
    renderDayView(ctx, handlers);

    expect(rootNode.querySelector('#m-day-allday-strip')?.style.display).toBe('none');
    const day2Block = dayCol.querySelector('[data-entity-id="day-overnight"]')!;
    expect(day2Block).toBeTruthy();
    expect(day2Block.getAttribute('data-multiday-phase')).toBe('end');
    expect(day2Block.style.top).toBe(`${TIMELINE_PAD_TOP}px`);
    expect(day2Block.style.height).toBe(`${(120 * 48) / 60}px`);

    // Radial skin hides #m-day-allday-strip
    ctx.selectedDateKey = '2026-09-24';
    ctx.currentDay = 24;
    ctx.activeSkinId = 'astrolabe-compass';
    renderDayView(ctx, handlers);
    expect(rootNode.querySelector('#m-day-allday-strip')?.style.display).toBe('none');
  });

  it('renders Radial Day view orbital arcs with clipped multi-day spans and full-ring all-day arcs', () => {
    const allDayEvt = makeEvent({
      id: 'rad-allday',
      title: '全天静默',
      start_timestamp: ts(2026, 9, 24, 0, 0),
      end_timestamp: ts(2026, 9, 24, 23, 59, 59, 999),
      is_all_day: true
    });
    const overnightEvt = makeEvent({
      id: 'rad-overnight',
      title: '跨夜部署',
      start_timestamp: ts(2026, 9, 24, 22, 0),
      end_timestamp: ts(2026, 9, 25, 2, 0)
    });
    const exactMidnightPrev = makeEvent({
      id: 'rad-midnight-prev',
      title: '前夜值班',
      start_timestamp: ts(2026, 9, 23, 22, 0),
      end_timestamp: ts(2026, 9, 24, 0, 0)
    });

    const ctx: CalendarAppContext = {
      currentYear: 2026,
      currentMonth: 9,
      currentDay: 24,
      currentView: 'day',
      selectedDateKey: '2026-09-24',
      expandedWeekDayKey: null,
      events: [allDayEvt, overnightEvt, exactMidnightPrev],
      editingEventId: null,
      activeSkinId: 'astrolabe-compass'
    };

    renderRadialDayView(ctx, handlers);

    const col = rootNode.querySelector('#m-day-column')!;
    const arcs = col.querySelectorAll('.astrolabe-event-arc');
    expect(arcs).toHaveLength(2);
    expect(arcs[0]!.classList.contains('astrolabe-allday-arc')).toBe(true);
    expect(arcs[0]!.getAttribute('d')).toBeTruthy();
    expect(arcs[1]!.textContent).toContain('22:00 - 24:00');
    expect(arcs[1]!.getAttribute('d')).toBeTruthy();
  });
});
