import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { CalendarEvent } from '@blocko/core';
import type { CalendarAppContext } from '../src/modules/calendar-state';
import type { ViewRendererHandlers } from '../src/modules/calendar-views/shared';
import { renderSidebarDetails } from '../src/modules/calendar-views/preview';
import { STORAGE_KEY } from '../src/modules/event-store';
import { syncEventReminders, updateSeries } from '../src/modules/event-actions';
import { notificationScheduler } from '../src/modules/services';

class MockElement {
  public tagName: string;
  public id = '';
  public className = '';
  public textContent = '';
  public children: MockElement[] = [];
  public parentNode: MockElement | null = null;
  public attributes: Record<string, string> = {};
  public style = {
    props: {} as Record<string, string>,
    setProperty(key: string, val: string) {
      this.props[key] = val;
    }
  };
  private listeners: Record<string, Array<(e: MockEvent) => void>> = {};

  constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
  }

  get classList() {
    const getClasses = () => this.className.split(/\s+/).filter(Boolean);
    return {
      add: (...cls: string[]) => {
        const set = new Set(getClasses());
        cls.forEach((c) => set.add(c));
        this.className = Array.from(set).join(' ');
      },
      remove: (...cls: string[]) => {
        const set = new Set(getClasses());
        cls.forEach((c) => set.delete(c));
        this.className = Array.from(set).join(' ');
      },
      contains: (c: string) => getClasses().includes(c)
    };
  }

  setAttribute(name: string, value: string) {
    const strVal = String(value);
    this.attributes[name] = strVal;
    if (name === 'id') this.id = strVal;
    if (name === 'class') this.className = strVal;
  }

  getAttribute(name: string): string | null {
    if (name === 'id') return this.id || this.attributes.id || null;
    if (name === 'class') return this.className || this.attributes.class || null;
    return this.attributes[name] ?? null;
  }

  removeAttribute(name: string) {
    delete this.attributes[name];
    if (name === 'id') this.id = '';
    if (name === 'class') this.className = '';
  }

  appendChild(child: MockElement) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  replaceChildren(...nodes: MockElement[]) {
    this.children = [];
    for (const node of nodes) {
      this.appendChild(node);
    }
  }

  addEventListener(type: string, handler: (e: MockEvent) => void) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(handler);
  }

  dispatchEvent(event: MockEvent) {
    event.target = event.target ?? this;
    event.currentTarget = this;
    const handlers = this.listeners[event.type] || [];
    for (const h of handlers) {
      h(event);
    }
    if (event.bubbles && !event.propagationStopped && this.parentNode) {
      this.parentNode.dispatchEvent(event);
    }
    return true;
  }

  click() {
    this.dispatchEvent(new MockEvent('click'));
  }

  matches(selector: string): boolean {
    if (selector.startsWith('#')) return this.id === selector.slice(1);
    if (selector.startsWith('.')) return this.className.split(/\s+/).includes(selector.slice(1));
    const attrMatch = selector.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);
    if (attrMatch) {
      const attrName = attrMatch[1]!;
      const expected = attrMatch[2];
      const actual = this.getAttribute(attrName);
      if (expected === undefined) return actual !== null;
      return actual === expected;
    }
    return this.tagName === selector.toUpperCase();
  }

  querySelectorAll(selector: string): MockElement[] {
    const results: MockElement[] = [];
    const walk = (node: MockElement) => {
      for (const child of node.children) {
        if (child.matches(selector)) results.push(child);
        walk(child);
      }
    };
    walk(this);
    return results;
  }

  querySelector(selector: string): MockElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  getTextTree(): string {
    return [this.textContent, ...this.children.map((c) => c.getTextTree())].filter(Boolean).join(' ');
  }
}

class MockEvent {
  public type: string;
  public bubbles: boolean;
  public propagationStopped = false;
  public target: MockElement | null = null;
  public currentTarget: MockElement | null = null;

  constructor(type: string, init?: { bubbles?: boolean }) {
    this.type = type;
    this.bubbles = init?.bubbles ?? true;
  }

  stopPropagation() {
    this.propagationStopped = true;
  }

  preventDefault() {}
}

function createStorageMock() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, val: string) => {
      store.set(key, String(val));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    }
  };
}

function createHandlers(): ViewRendererHandlers {
  return {
    onSelectDate: vi.fn(),
    onOpenCreateModal: vi.fn(),
    onOpenEditModal: vi.fn(),
    onRefreshView: vi.fn()
  };
}

function makeEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  const start = new Date(2026, 11, 10, 10, 0, 0, 0).getTime();
  const end = new Date(2026, 11, 10, 11, 0, 0, 0).getTime();
  return {
    id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    title: '架构评审',
    notes: '核对预览交互',
    start_timestamp: start,
    end_timestamp: end,
    is_all_day: false,
    category_id: 'work',
    status: 'CONFIRMED',
    created_at: start - 1000,
    updated_at: start - 1000,
    is_deleted: 0,
    reminders: [{ minutes_before: 15 }],
    ...overrides
  };
}

describe('Web Preview Callbacks & Recurring Month Expansion (BUG-02 & BUG-03)', () => {
  let rootNode: MockElement;
  let mainEl: MockElement;
  let previewHost: MockElement;
  let storageMock: ReturnType<typeof createStorageMock>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 10, 9, 0, 0, 0));

    storageMock = createStorageMock();
    (globalThis as unknown as { localStorage: unknown }).localStorage = storageMock;

    rootNode = new MockElement('body');
    mainEl = new MockElement('div');
    mainEl.id = 'blocko-main';
    previewHost = new MockElement('div');
    previewHost.id = 'blocko-global-preview-host';
    rootNode.appendChild(mainEl);
    rootNode.appendChild(previewHost);

    (globalThis as unknown as { document: unknown }).document = {
      body: rootNode,
      documentElement: rootNode,
      createElement: (tag: string) => new MockElement(tag),
      createElementNS: (_ns: string, tag: string) => new MockElement(tag),
      createTextNode: (text: string) => {
        const node = new MockElement('#text');
        node.textContent = text;
        return node;
      },
      getElementById: (id: string) => rootNode.querySelector(`#${id}`),
      querySelectorAll: (sel: string) => rootNode.querySelectorAll(sel),
      querySelector: (sel: string) => rootNode.querySelector(sel)
    };
  });

  afterEach(async () => {
    await notificationScheduler.cancelAll();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('updates inherited fields on a completed instance when editing the whole series', () => {
    vi.spyOn(notificationScheduler, 'cancel').mockResolvedValue();
    const series = makeEvent({ rrule: 'FREQ=DAILY' });
    const start = series.start_timestamp + 86400000;
    series.recurrence = { excluded_starts: [start] };
    const child = makeEvent({ id: 'b1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      recurrence: { parent_id: series.id, original_start: start }, notes: '仅本次备注',
      start_timestamp: start, end_timestamp: start + 3600000, status: 'COMPLETED' });
    updateSeries([series, child], series, { ...series, title: '系列新标题',
      start_timestamp: series.start_timestamp + 3600000, end_timestamp: series.end_timestamp + 3600000 });
    expect(child).toMatchObject({ title: '系列新标题', notes: '仅本次备注', status: 'COMPLETED',
      start_timestamp: start + 3600000, recurrence: { original_start: start + 3600000 } });
    expect(series.recurrence.excluded_starts).toEqual([start + 3600000]);
  });

  it('skips a removed future first occurrence when scheduling a series reminder', () => {
    vi.spyOn(notificationScheduler, 'cancel').mockResolvedValue();
    const schedule = vi.spyOn(notificationScheduler, 'schedule').mockResolvedValue();
    const event = makeEvent({ rrule: 'FREQ=DAILY;COUNT=2' });
    event.recurrence = { excluded_starts: [event.start_timestamp] };
    syncEventReminders(event);
    expect(schedule).toHaveBeenCalledWith(expect.objectContaining({
      triggerTimestamp: event.start_timestamp + 86400000 - 15 * 60000
    }));
    schedule.mockClear();
    event.recurrence.excluded_starts!.push(event.start_timestamp + 86400000);
    syncEventReminders(event);
    expect(schedule).not.toHaveBeenCalled();
  });

  it('BUG-02: toggles completion status from day preview checkbox, persists, updates reminders, and re-renders', async () => {
    const cancelSpy = vi.spyOn(notificationScheduler, 'cancel').mockResolvedValue();
    const scheduleSpy = vi.spyOn(notificationScheduler, 'schedule').mockResolvedValue();

    const evt = makeEvent();
    const ctx: CalendarAppContext = {
      currentYear: 2026,
      currentMonth: 12,
      currentDay: 10,
      currentView: 'month',
      selectedDateKey: '2026-12-10',
      expandedWeekDayKey: null,
      events: [evt],
      editingEventId: null,
      activePreview: { type: 'day', dateKey: '2026-12-10' }
    };
    const handlers = createHandlers();

    renderSidebarDetails(ctx, handlers);

    const toggleBtn = previewHost.querySelector('.part-action-toggle');
    expect(toggleBtn).not.toBeNull();
    expect(toggleBtn?.getAttribute('aria-checked')).toBe('false');

    // Click checkbox: CONFIRMED -> COMPLETED
    toggleBtn!.click();

    await vi.waitFor(() => expect(handlers.onRefreshView).toHaveBeenCalledTimes(1));
    expect(ctx.events[0]?.status).toBe('COMPLETED');
    expect(handlers.onOpenEditModal).not.toHaveBeenCalled();
    expect(handlers.onRefreshView).toHaveBeenCalledTimes(1);
    expect(cancelSpy).toHaveBeenCalledWith(`remind-${evt.id}`);
    expect(scheduleSpy).not.toHaveBeenCalled();

    const storedAfterComplete = JSON.parse(storageMock.getItem(STORAGE_KEY) || '[]') as CalendarEvent[];
    expect(storedAfterComplete[0]?.status).toBe('COMPLETED');

    const updatedToggleBtn = previewHost.querySelector('.part-action-toggle');
    expect(updatedToggleBtn?.getAttribute('aria-checked')).toBe('true');

    // Click checkbox again: COMPLETED -> CONFIRMED (should reschedule future reminder)
    updatedToggleBtn!.click();

    await vi.waitFor(() => expect(handlers.onRefreshView).toHaveBeenCalledTimes(2));
    expect(ctx.events[0]?.status).toBe('CONFIRMED');
    expect(handlers.onRefreshView).toHaveBeenCalledTimes(2);
    expect(scheduleSpy).toHaveBeenCalledTimes(1);
    expect(scheduleSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        id: `remind-${evt.id}`,
        triggerTimestamp: evt.start_timestamp - 15 * 60 * 1000
      })
    );
    expect(previewHost.querySelector('.part-action-toggle')?.getAttribute('aria-checked')).toBe('false');
  });

  it('BUG-02: postpones event by 15 minutes from event preview, preserving duration, persisting, and rescheduling reminders', async () => {
    const cancelSpy = vi.spyOn(notificationScheduler, 'cancel').mockResolvedValue();
    const scheduleSpy = vi.spyOn(notificationScheduler, 'schedule').mockResolvedValue();

    const origStart = new Date(2026, 11, 10, 10, 0, 0, 0).getTime();
    const origEnd = new Date(2026, 11, 10, 11, 30, 0, 0).getTime();
    const origDuration = origEnd - origStart;
    const evt = makeEvent({
      start_timestamp: origStart,
      end_timestamp: origEnd,
      reminders: [{ minutes_before: 15 }]
    });

    const ctx: CalendarAppContext = {
      currentYear: 2026,
      currentMonth: 12,
      currentDay: 10,
      currentView: 'day',
      selectedDateKey: '2026-12-10',
      expandedWeekDayKey: null,
      events: [evt],
      editingEventId: null,
      activePreview: { type: 'event', eventId: evt.id }
    };
    const handlers = createHandlers();

    renderSidebarDetails(ctx, handlers);

    const postponeBtn = previewHost.querySelector('[data-action="postpone"]');
    expect(postponeBtn).not.toBeNull();
    expect(previewHost.querySelector('.preview-time-bar')?.getTextTree()).toContain('10:00 - 11:30');

    postponeBtn!.click();

    const expectedStart = origStart + 15 * 60 * 1000;
    const expectedEnd = expectedStart + origDuration;
    await vi.waitFor(() => expect(handlers.onRefreshView).toHaveBeenCalledTimes(1));
    expect(ctx.events[0]?.start_timestamp).toBe(expectedStart);
    expect(ctx.events[0]?.end_timestamp).toBe(expectedEnd);
    expect(ctx.events[0]!.end_timestamp - ctx.events[0]!.start_timestamp).toBe(origDuration);
    expect(handlers.onRefreshView).toHaveBeenCalledTimes(1);

    // Persisted to storage
    const stored = JSON.parse(storageMock.getItem(STORAGE_KEY) || '[]') as CalendarEvent[];
    expect(stored[0]?.start_timestamp).toBe(expectedStart);
    expect(stored[0]?.end_timestamp).toBe(expectedEnd);

    // Reminder cancelled & rescheduled to new start - 15min
    expect(cancelSpy).toHaveBeenCalledWith(`remind-${evt.id}`);
    expect(scheduleSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        id: `remind-${evt.id}`,
        triggerTimestamp: expectedStart - 15 * 60 * 1000
      })
    );

    // Preview drawer immediately reflects shifted time
    expect(previewHost.querySelector('.preview-time-bar')?.getTextTree()).toContain('10:15 - 11:45');
  });

  it('BUG-02: postponing one occurrence preserves the series and the instance duration', () => {
    vi.spyOn(notificationScheduler, 'cancel').mockResolvedValue();
    vi.spyOn(notificationScheduler, 'schedule').mockResolvedValue();

    const origStart = new Date(2026, 10, 1, 7, 0, 0, 0).getTime();
    const origEnd = new Date(2026, 10, 1, 8, 0, 0, 0).getTime();
    const recurringEvt = makeEvent({
      id: 'b1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      title: '每日晨跑',
      start_timestamp: origStart,
      end_timestamp: origEnd,
      rrule: 'FREQ=DAILY',
      reminders: []
    });

    const ctx: CalendarAppContext = {
      currentYear: 2026,
      currentMonth: 12,
      currentDay: 10,
      currentView: 'day',
      selectedDateKey: '2026-12-10',
      expandedWeekDayKey: null,
      events: [recurringEvt],
      editingEventId: null,
      activePreview: { type: 'event', eventId: recurringEvt.id }
    };
    const handlers = createHandlers();

    renderSidebarDetails(ctx, handlers);
    previewHost.querySelector('[data-action="postpone"]')!.click();

    expect(recurringEvt.start_timestamp).toBe(origStart);
    expect(ctx.events[1]).toMatchObject({ start_timestamp: origStart + 15 * 60 * 1000,
      end_timestamp: origEnd + 15 * 60 * 1000, recurrence: { parent_id: recurringEvt.id, original_start: origStart } });
    expect(recurringEvt.rrule).toBe('FREQ=DAILY');
  });

  it('BUG-03: expands recurring events from earlier months in month preview to match Year view counts (31 items in Dec)', () => {
    const dailyRun = makeEvent({
      id: 'c2eebc99-9c0b-4ef8-bb6d-6bb9bd380a33',
      title: '每日晨跑',
      start_timestamp: new Date(2026, 10, 1, 7, 0, 0, 0).getTime(), // Nov 1, 2026
      end_timestamp: new Date(2026, 10, 1, 8, 0, 0, 0).getTime(),
      rrule: 'FREQ=DAILY',
      status: 'CONFIRMED',
      reminders: []
    });

    const deletedEvt = makeEvent({
      id: 'd3eebc99-9c0b-4ef8-bb6d-6bb9bd380a44',
      title: '已删除事件',
      start_timestamp: new Date(2026, 11, 5, 14, 0, 0, 0).getTime(),
      end_timestamp: new Date(2026, 11, 5, 15, 0, 0, 0).getTime(),
      is_deleted: 1
    });

    const ctx: CalendarAppContext = {
      currentYear: 2026,
      currentMonth: 12,
      currentDay: 1,
      currentView: 'year',
      selectedDateKey: '2026-12-01',
      expandedWeekDayKey: null,
      events: [dailyRun, deletedEvt],
      editingEventId: null,
      activePreview: { type: 'month', year: 2026, month: 12 }
    };
    const handlers = createHandlers();

    renderSidebarDetails(ctx, handlers);

    const totalStat = previewHost.querySelector('.part-stat-total');
    expect(totalStat?.textContent).toBe('总日程: 31 项');

    const agendaItems = previewHost.querySelectorAll('.part-month-agenda-item');
    expect(agendaItems).toHaveLength(31);

    // Ensure every occurrence has a unique slice_id and maps back to original event ID
    const sliceIds = new Set(agendaItems.map((el) => el.getAttribute('data-slice-id')));
    expect(sliceIds.size).toBe(31);
    expect(agendaItems[0]?.getAttribute('data-entity-id')).toBe(dailyRun.id);
    expect(agendaItems[0]?.querySelector('.part-time')?.textContent).toBe('1日 07:00 - 08:00');
    expect(agendaItems[30]?.querySelector('.part-time')?.textContent).toBe('31日 07:00 - 08:00');

    // Editing retains the series ID and the selected instance's dates.
    agendaItems[14]!.click();
    expect(handlers.onOpenEditModal).toHaveBeenCalledWith(expect.objectContaining({ id: dailyRun.id,
      start_timestamp: new Date(2026, 11, 15, 7).getTime() }));
  });

  it('BUG-03: renders recurring events starting in earlier months inside day preview and allows status toggle', async () => {
    vi.spyOn(notificationScheduler, 'cancel').mockResolvedValue();
    vi.spyOn(notificationScheduler, 'schedule').mockResolvedValue();

    const dailyRun = makeEvent({
      id: 'e4eebc99-9c0b-4ef8-bb6d-6bb9bd380a55',
      title: '每日晨跑',
      start_timestamp: new Date(2026, 10, 1, 7, 0, 0, 0).getTime(),
      end_timestamp: new Date(2026, 10, 1, 8, 0, 0, 0).getTime(),
      rrule: 'FREQ=DAILY',
      status: 'CONFIRMED',
      reminders: []
    });

    const ctx: CalendarAppContext = {
      currentYear: 2026,
      currentMonth: 12,
      currentDay: 15,
      currentView: 'month',
      selectedDateKey: '2026-12-15',
      expandedWeekDayKey: null,
      events: [dailyRun],
      editingEventId: null,
      activePreview: { type: 'day', dateKey: '2026-12-15' }
    };
    const handlers = createHandlers();

    renderSidebarDetails(ctx, handlers);

    const agendaItems = previewHost.querySelectorAll('.part-agenda-item');
    expect(agendaItems).toHaveLength(1);
    expect(agendaItems[0]?.getAttribute('data-entity-id')).toBe(dailyRun.id);

    const toggleBtn = previewHost.querySelector('.part-action-toggle');
    expect(toggleBtn).not.toBeNull();
    toggleBtn!.click();

    await vi.waitFor(() => expect(handlers.onRefreshView).toHaveBeenCalledTimes(1));
    expect(ctx.events[0]?.status).toBe('CONFIRMED');
    expect(ctx.events[0]?.recurrence?.excluded_starts).toEqual([new Date(2026, 11, 15, 7).getTime()]);
    expect(ctx.events[1]).toMatchObject({ status: 'COMPLETED', recurrence: { parent_id: dailyRun.id } });
    expect(handlers.onRefreshView).toHaveBeenCalledTimes(1);
  });
});
