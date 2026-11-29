import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import type { CalendarEvent } from '@blocko/core';
import { layoutOverlappingTimeline } from '@blocko/ui';
import type { CalendarAppContext } from '../src/modules/calendar-state';
import {
  TIMELINE_PAD_TOP,
  type ViewRendererHandlers,
  buildTimelineItems,
  partitionDayTimelineEvents
} from '../src/modules/calendar-views/shared';
import { renderWeekView } from '../src/modules/calendar-views/week';
import { renderDayView } from '../src/modules/calendar-views/day';

function makeEvent(partial: Partial<CalendarEvent> & { id: string; title: string; start_timestamp: number; end_timestamp: number }): CalendarEvent {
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

describe('BUG-04: Timeline All-Day & Multi-Day Partitioning / Clipping', () => {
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

    // buildTimelineItems(dayDate, events) also excludes all-day events
    const timelineItems = buildTimelineItems('2026-09-24', [allDayEvt, timedA, timedB]);
    expect(timelineItems.map((i) => i.id)).toEqual(['timed-a', 'timed-b']);

    // Conflict layout sees only 2 columns (not 3 squeezed by the all-day event)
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

    // Day 1: [22:00 .. 24:00] => [1320 .. 1440]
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

    // Day 2: [00:00 .. 02:00] => [0 .. 120]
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

    // Day 3: outside event range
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

    // Day 1 (first day): [10:00 .. 24:00] => [600 .. 1440]
    const d1 = partitionDayTimelineEvents('2026-09-21', [trip]);
    expect(d1.allDay).toHaveLength(0);
    expect(d1.timed).toHaveLength(1);
    expect(d1.timed[0]).toMatchObject({
      id: 'trip-3d',
      startMinute: 600,
      endMinute: 1440,
      phase: 'start',
      isMultiDay: true
    });

    // Day 2 (middle full day): promoted to all-day banner, NOT in 24h timed lanes, NOT truncated to 30m
    const d2 = partitionDayTimelineEvents('2026-09-22', [trip]);
    expect(d2.timed).toHaveLength(0);
    expect(d2.allDay).toHaveLength(1);
    expect(d2.allDay[0]).toMatchObject({
      id: 'trip-3d',
      phase: 'middle',
      isMultiDay: true,
      isSpanBanner: true
    });

    // Day 3 (final day): [00:00 .. 15:00] => [0 .. 900]
    const d3 = partitionDayTimelineEvents('2026-09-23', [trip]);
    expect(d3.allDay).toHaveLength(0);
    expect(d3.timed).toHaveLength(1);
    expect(d3.timed[0]).toMatchObject({
      id: 'trip-3d',
      startMinute: 0,
      endMinute: 900,
      phase: 'end',
      isMultiDay: true
    });
  });

  it('handles exact midnight boundaries without creating phantom 0-minute blocks on the next day', () => {
    // 22:00 Day 1 -> 00:00 Day 2 (exact midnight end)
    const endsAtMidnight = makeEvent({
      id: 'midnight-end',
      title: '晚间值班',
      start_timestamp: ts(2026, 9, 24, 22, 0),
      end_timestamp: ts(2026, 9, 25, 0, 0)
    });

    const d1 = partitionDayTimelineEvents('2026-09-24', [endsAtMidnight]);
    expect(d1.allDay).toHaveLength(0);
    expect(d1.timed).toHaveLength(1);
    expect(d1.timed[0]).toMatchObject({
      id: 'midnight-end',
      startMinute: 1320,
      endMinute: 1440
    });

    const d2 = partitionDayTimelineEvents('2026-09-25', [endsAtMidnight]);
    expect(d2.allDay).toHaveLength(0);
    expect(d2.timed).toHaveLength(0);

    // Exact 24h event: 00:00 Day 1 -> 00:00 Day 2 (is_all_day: false)
    const full24h = makeEvent({
      id: 'full-24h',
      title: '全天候压测',
      start_timestamp: ts(2026, 9, 24, 0, 0),
      end_timestamp: ts(2026, 9, 25, 0, 0),
      is_all_day: false
    });

    const f1 = partitionDayTimelineEvents('2026-09-24', [full24h]);
    expect(f1.timed).toHaveLength(0);
    expect(f1.allDay).toHaveLength(1);
    expect(f1.allDay[0]).toMatchObject({ id: 'full-24h', isSpanBanner: true });

    const f2 = partitionDayTimelineEvents('2026-09-25', [full24h]);
    expect(f2.allDay).toHaveLength(0);
    expect(f2.timed).toHaveLength(0);
  });

  it('applies 30-minute visual fallback ONLY to single-day zero-duration point events', () => {
    const pointMidday = makeEvent({
      id: 'zero-midday',
      title: '里程碑截止',
      start_timestamp: ts(2026, 9, 24, 14, 0),
      end_timestamp: ts(2026, 9, 24, 14, 0)
    });
    const pointMidnight = makeEvent({
      id: 'zero-midnight',
      title: '零点打卡',
      start_timestamp: ts(2026, 9, 24, 0, 0),
      end_timestamp: ts(2026, 9, 24, 0, 0)
    });
    const pointLate = makeEvent({
      id: 'zero-late',
      title: '睡前提醒',
      start_timestamp: ts(2026, 9, 24, 23, 50),
      end_timestamp: ts(2026, 9, 24, 23, 50)
    });

    const res = partitionDayTimelineEvents('2026-09-24', [pointMidday, pointMidnight, pointLate]);
    expect(res.allDay).toHaveLength(0);
    expect(res.timed).toHaveLength(3);

    expect(res.timed.find((i) => i.id === 'zero-midday')).toMatchObject({
      startMinute: 840,
      endMinute: 870,
      isZeroDuration: true
    });
    expect(res.timed.find((i) => i.id === 'zero-midnight')).toMatchObject({
      startMinute: 0,
      endMinute: 30,
      isZeroDuration: true
    });
    expect(res.timed.find((i) => i.id === 'zero-late')).toMatchObject({
      startMinute: 1430,
      endMinute: 1440,
      isZeroDuration: true
    });

    // Zero-duration event on Day 1 must NOT leak onto Day 2
    const nextDay = partitionDayTimelineEvents('2026-09-25', [pointMidday, pointMidnight, pointLate]);
    expect(nextDay.allDay).toHaveLength(0);
    expect(nextDay.timed).toHaveLength(0);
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
    expect(res.timed).toHaveLength(1);
    expect(res.timed[0]).toMatchObject({
      id: 'daily-standup',
      startMinute: 570,
      endMinute: 600,
      phase: 'single',
      isMultiDay: false
    });
  });
});

describe('BUG-04: Week & Day View All-Day Banner and Clipped Multi-Day Rendering', () => {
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
    public offsetWidth = 1000;
    public clientWidth = 1000;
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
      return this._textContent;
    }

    set textContent(v: string) {
      this._textContent = v;
      this._innerHTML = '';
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

    const main = new MockNode('div');
    main.id = 'blocko-main';
    rootNode.appendChild(main);

    const previewHost = new MockNode('div');
    previewHost.id = 'blocko-global-preview-host';
    rootNode.appendChild(previewHost);

    // Week view container
    const weekContainer = new MockNode('div');
    weekContainer.id = 'view-container-week';
    const weekHeader = new MockNode('div');
    weekHeader.id = 'week-header-bar';
    const weekScroll = new MockNode('div');
    weekScroll.id = 'week-timeline-scroll';
    const weekHours = new MockNode('div');
    weekHours.id = 'week-hours-col';
    const weekCols = new MockNode('div');
    weekCols.id = 'week-columns-grid';
    weekScroll.appendChild(weekHours);
    weekScroll.appendChild(weekCols);
    weekContainer.appendChild(weekHeader);
    weekContainer.appendChild(weekScroll);
    rootNode.appendChild(weekContainer);

    // Day view container
    const dayContainer = new MockNode('div');
    dayContainer.id = 'view-container-day';
    const dayHeader = new MockNode('div');
    dayHeader.id = 'day-header-bar';
    const dayScroll = new MockNode('div');
    dayScroll.id = 'day-timeline-scroll';
    const dayHours = new MockNode('div');
    dayHours.id = 'day-hours-col';
    const dayColArea = new MockNode('div');
    dayColArea.id = 'day-column-area';
    dayScroll.appendChild(dayHours);
    dayScroll.appendChild(dayColArea);
    dayContainer.appendChild(dayHeader);
    dayContainer.appendChild(dayScroll);
    rootNode.appendChild(dayContainer);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('renders Week View with all-day strip above 24h grid, slices 3-day timed event properly, and keeps timed lanes unsqueezed', () => {
    // Week of Mon 2026-09-21 .. Sun 2026-09-27
    const allDayEvt = makeEvent({
      id: 'wk-allday',
      title: '全天发布会',
      start_timestamp: ts(2026, 9, 24, 0, 0, 0, 0),
      end_timestamp: ts(2026, 9, 24, 23, 59, 59, 999),
      is_all_day: true
    });
    const conflictA = makeEvent({
      id: 'wk-timed-a',
      title: '站会 A',
      start_timestamp: ts(2026, 9, 24, 9, 0),
      end_timestamp: ts(2026, 9, 24, 10, 0)
    });
    const conflictB = makeEvent({
      id: 'wk-timed-b',
      title: '评审 B',
      start_timestamp: ts(2026, 9, 24, 9, 30),
      end_timestamp: ts(2026, 9, 24, 10, 30)
    });
    const multiDay3 = makeEvent({
      id: 'wk-3day',
      title: '跨三天大会',
      start_timestamp: ts(2026, 9, 21, 10, 0),
      end_timestamp: ts(2026, 9, 23, 15, 0)
    });

    const ctx: CalendarAppContext = {
      currentYear: 2026,
      currentMonth: 9,
      currentDay: 24,
      currentView: 'week',
      selectedDateKey: '2026-09-24',
      expandedWeekDayKey: null,
      editingEventId: null,
      events: [allDayEvt, conflictA, conflictB, multiDay3],
      activePreview: null,
      activeSkinId: 'default-light'
    };
    const openEditMock = vi.fn();
    const handlers: ViewRendererHandlers = {
      onRefreshView: vi.fn(),
      onSelectDate: vi.fn((dKey: string) => {
        ctx.selectedDateKey = dKey;
      }),
      onOpenCreateModal: vi.fn(),
      onOpenEditModal: openEditMock
    };

    renderWeekView(ctx, handlers);

    const allDayStrip = document.getElementById('week-allday-strip') as unknown as MockNode;
    expect(allDayStrip).toBeTruthy();
    expect(allDayStrip.style.display).toBe('flex');
    expect(allDayStrip.getAttribute('data-has-events')).toBe('true');

    // Strip sits right between headerBar and weekScroll
    const weekContainer = document.getElementById('view-container-week') as unknown as MockNode;
    expect(weekContainer.children.map((c) => c.id)).toEqual([
      'week-header-bar',
      'week-allday-strip',
      'week-timeline-scroll'
    ]);

    const allDayCells = allDayStrip.querySelectorAll('.week-allday-cell');
    expect(allDayCells).toHaveLength(7);

    // Tuesday (index 1, 2026-09-22): middle full day of 3-day timed event appears in all-day strip
    const tueAllDayChips = allDayCells[1]!.querySelectorAll('.timeline-allday-chip');
    expect(tueAllDayChips).toHaveLength(1);
    expect(tueAllDayChips[0]!.getAttribute('data-entity-id')).toBe('wk-3day');
    expect(tueAllDayChips[0]!.getAttribute('data-allday-kind')).toBe('multiday-span');

    // Thursday (index 3, 2026-09-24): explicit all-day event appears in all-day strip
    const thuAllDayChips = allDayCells[3]!.querySelectorAll('.timeline-allday-chip');
    expect(thuAllDayChips).toHaveLength(1);
    expect(thuAllDayChips[0]!.getAttribute('data-entity-id')).toBe('wk-allday');

    // Verify 24h columns
    const weekCols = rootNode.querySelectorAll('.week-col');
    expect(weekCols).toHaveLength(7);

    // Monday (index 0): first day of 3-day event => 10:00-24:00 (height 840px, top 12+600)
    const monBlocks = weekCols[0]!.querySelectorAll('.timeline-event-block');
    expect(monBlocks).toHaveLength(1);
    expect(monBlocks[0]!.style.top).toBe(`${TIMELINE_PAD_TOP + 600}px`);
    expect(monBlocks[0]!.style.height).toBe('840px');
    expect(monBlocks[0]!.getAttribute('data-multiday-phase')).toBe('start');

    // Tuesday (index 1): no 0..1440 timed block squeezing Tuesday's timeline
    expect(weekCols[1]!.querySelectorAll('.timeline-event-block')).toHaveLength(0);

    // Wednesday (index 2): final day of 3-day event => 00:00-15:00 (height 900px, top 12+0)
    const wedBlocks = weekCols[2]!.querySelectorAll('.timeline-event-block');
    expect(wedBlocks).toHaveLength(1);
    expect(wedBlocks[0]!.style.top).toBe(`${TIMELINE_PAD_TOP}px`);
    expect(wedBlocks[0]!.style.height).toBe('900px');
    expect(wedBlocks[0]!.getAttribute('data-multiday-phase')).toBe('end');

    // Thursday (index 3): ONLY the 2 timed events in 24h lanes, NOT compressed as 3-column cluster!
    const thuBlocks = weekCols[3]!.querySelectorAll('.timeline-event-block');
    expect(thuBlocks).toHaveLength(2);
    expect(thuBlocks[0]!.classList.contains('cluster-compressed')).toBe(false);
    expect(thuBlocks[0]!.style.width).toBe('calc(50% - 2px)');
    expect(thuBlocks[1]!.style.width).toBe('calc(50% - 2px)');

    // Clicking an all-day chip opens preview; double-clicking opens edit modal
    thuAllDayChips[0]!.dispatchEvent(new MockMouseEvent('click', { detail: 1, bubbles: true }));
    vi.advanceTimersByTime(160);
    expect(ctx.activePreview).toEqual({ type: 'event', eventId: 'wk-allday' });

    thuAllDayChips[0]!.dispatchEvent(new MockMouseEvent('dblclick', { detail: 2, bubbles: true }));
    expect(openEditMock).toHaveBeenCalledWith(allDayEvt);

    // Clicking a clipped multi-day timed block opens preview; double-clicking opens edit modal
    monBlocks[0]!.dispatchEvent(new MockMouseEvent('click', { detail: 1, bubbles: true }));
    vi.advanceTimersByTime(160);
    expect(ctx.activePreview).toEqual({ type: 'event', eventId: 'wk-3day' });

    monBlocks[0]!.dispatchEvent(new MockMouseEvent('dblclick', { detail: 2, bubbles: true }));
    expect(openEditMock).toHaveBeenCalledWith(multiDay3);
  });

  it('renders Day View with all-day strip above 24h timeline, clips overnight event, and opens preview/edit on click', () => {
    const allDayEvt = makeEvent({
      id: 'day-allday',
      title: '全天休假',
      start_timestamp: ts(2026, 9, 25, 0, 0, 0, 0),
      end_timestamp: ts(2026, 9, 25, 23, 59, 59, 999),
      is_all_day: true
    });
    const overnightEnd = makeEvent({
      id: 'day-overnight',
      title: '跨夜变更',
      start_timestamp: ts(2026, 9, 24, 22, 0),
      end_timestamp: ts(2026, 9, 25, 2, 0)
    });
    const exactMidnightPrev = makeEvent({
      id: 'day-phantom',
      title: '昨日零点结束',
      start_timestamp: ts(2026, 9, 24, 21, 0),
      end_timestamp: ts(2026, 9, 25, 0, 0)
    });

    const ctx: CalendarAppContext = {
      currentYear: 2026,
      currentMonth: 9,
      currentDay: 25,
      currentView: 'day',
      selectedDateKey: '2026-09-25',
      expandedWeekDayKey: null,
      editingEventId: null,
      events: [allDayEvt, overnightEnd, exactMidnightPrev],
      activePreview: null,
      activeSkinId: 'default-light'
    };
    const openEditMock = vi.fn();
    const handlers: ViewRendererHandlers = {
      onRefreshView: vi.fn(),
      onSelectDate: vi.fn(),
      onOpenCreateModal: vi.fn(),
      onOpenEditModal: openEditMock
    };

    renderDayView(ctx, handlers);

    const dayStrip = document.getElementById('day-allday-strip') as unknown as MockNode;
    expect(dayStrip).toBeTruthy();
    expect(dayStrip.style.display).toBe('flex');
    expect(dayStrip.getAttribute('data-has-events')).toBe('true');

    const chips = dayStrip.querySelectorAll('.timeline-allday-chip');
    expect(chips).toHaveLength(1);
    expect(chips[0]!.getAttribute('data-entity-id')).toBe('day-allday');

    // Only the clipped overnight tail [00:00..02:00] renders in 24h timeline;
    // neither the all-day event nor the exact-midnight-ending prior event renders in timed area!
    const dayCol = document.getElementById('day-column-area') as unknown as MockNode;
    const blocks = dayCol.querySelectorAll('.timeline-event-block');
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.getAttribute('data-entity-id')).toBe('day-overnight');
    expect(blocks[0]!.style.top).toBe(`${TIMELINE_PAD_TOP}px`);
    expect(blocks[0]!.style.height).toBe('120px');
    expect(blocks[0]!.style.width).toBe('calc(100% - 6px)');

    // Click & dblclick on all-day chip
    chips[0]!.dispatchEvent(new MockMouseEvent('click', { detail: 1, bubbles: true }));
    vi.advanceTimersByTime(160);
    expect(ctx.activePreview).toEqual({ type: 'event', eventId: 'day-allday' });

    chips[0]!.dispatchEvent(new MockMouseEvent('dblclick', { detail: 2, bubbles: true }));
    expect(openEditMock).toHaveBeenCalledWith(allDayEvt);

    // Click & dblclick on clipped overnight block
    blocks[0]!.dispatchEvent(new MockMouseEvent('click', { detail: 1, bubbles: true }));
    vi.advanceTimersByTime(160);
    expect(ctx.activePreview).toEqual({ type: 'event', eventId: 'day-overnight' });

    blocks[0]!.dispatchEvent(new MockMouseEvent('dblclick', { detail: 2, bubbles: true }));
    expect(openEditMock).toHaveBeenCalledWith(overnightEnd);

    // Switching Day View to a date with no all-day events hides the strip cleanly
    ctx.events = [overnightEnd];
    renderDayView(ctx, handlers);
    expect(dayStrip.style.display).toBe('none');
    expect(dayStrip.getAttribute('data-has-events')).toBe('false');
  });

  it('hides all-day strip on radial_ring topology and syncs horizontal scroll in Week View', () => {
    const allDayEvt = makeEvent({
      id: 'wk-radial-ad',
      title: '全天活动',
      start_timestamp: ts(2026, 9, 24, 0, 0, 0, 0),
      end_timestamp: ts(2026, 9, 24, 23, 59, 59, 999),
      is_all_day: true
    });
    const ctx: CalendarAppContext = {
      currentYear: 2026,
      currentMonth: 9,
      currentDay: 24,
      currentView: 'week',
      selectedDateKey: '2026-09-24',
      expandedWeekDayKey: null,
      editingEventId: null,
      events: [allDayEvt],
      activePreview: null,
      activeSkinId: 'default-light'
    };
    const handlers: ViewRendererHandlers = {
      onRefreshView: vi.fn(),
      onSelectDate: vi.fn(),
      onOpenCreateModal: vi.fn(),
      onOpenEditModal: vi.fn()
    };

    renderWeekView(ctx, handlers);
    const strip = document.getElementById('week-allday-strip') as unknown as MockNode;
    const scroll = document.getElementById('week-timeline-scroll') as unknown as MockNode;
    expect(strip.style.display).toBe('flex');

    // Horizontal scroll syncs to all-day strip
    scroll.scrollLeft = 180;
    scroll.dispatchEvent({ type: 'scroll', bubbles: false });
    expect(strip.scrollLeft).toBe(180);

    // Switching to radial_ring topology hides the linear all-day strip
    ctx.activeSkinId = 'astrolabe-compass';
    renderWeekView(ctx, handlers);
    expect(strip.style.display).toBe('none');
    expect(strip.getAttribute('data-has-events')).toBe('false');
  });
});
