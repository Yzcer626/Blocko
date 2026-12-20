import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { CalendarEvent } from '@blocko/core';
import type { CalendarAppContext } from '../src/modules/calendar-state';
import type { DesktopViewHandlers } from '../src/modules/calendar-views/shared';
import { linearGridOpenPreview, renderSidebarDetails } from '../src/modules/calendar-views/preview';
import { STORAGE_KEY } from '../src/modules/event-store';
import { notificationAdapter } from '../src/modules/services';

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
  }

  appendChild(child: MockElement) {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  replaceChildren(...nodes: MockElement[]) {
    this.children = [];
    for (const node of nodes) this.appendChild(node);
  }

  addEventListener(type: string, handler: (e: MockEvent) => void) {
    if (!this.listeners[type]) this.listeners[type] = [];
    this.listeners[type].push(handler);
  }

  dispatchEvent(event: MockEvent) {
    event.target = event.target ?? this;
    event.currentTarget = this;
    for (const h of this.listeners[event.type] || []) h(event);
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
      const actual = this.getAttribute(attrMatch[1]!);
      return attrMatch[2] === undefined ? actual !== null : actual === attrMatch[2];
    }
    return this.tagName === selector.toUpperCase();
  }

  querySelectorAll(selector: string): MockElement[] {
    const out: MockElement[] = [];
    const walk = (node: MockElement) => {
      for (const child of node.children) {
        if (child.matches(selector)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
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

function makeEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  const start = new Date(2026, 11, 10, 10, 0, 0, 0).getTime();
  const end = new Date(2026, 11, 10, 11, 0, 0, 0).getTime();
  return {
    id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    title: '桌面端评审',
    start_timestamp: start,
    end_timestamp: end,
    is_all_day: false,
    category_id: 'work',
    status: 'CONFIRMED',
    created_at: start - 1000,
    updated_at: start - 1000,
    is_deleted: 0,
    reminders: [{ minutes_before: 10 }],
    ...overrides
  };
}

describe('Desktop Preview Callbacks & Recurring Month Expansion (BUG-02 & BUG-03)', () => {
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
    await notificationAdapter.cancelAll();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('wires day preview onToggleStatus and event preview onPostpone with persistence and reminder sync', async () => {
    const cancelSpy = vi.spyOn(notificationAdapter, 'cancel').mockResolvedValue();
    const scheduleSpy = vi.spyOn(notificationAdapter, 'schedule').mockResolvedValue();

    const evt = makeEvent();
    const origStart = evt.start_timestamp;
    const origDuration = evt.end_timestamp - evt.start_timestamp;
    const handlers: DesktopViewHandlers = {
      onSelectDate: vi.fn(),
      onOpenCreateModal: vi.fn(),
      onOpenEditModal: vi.fn(),
      onRefreshView: vi.fn()
    };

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

    renderSidebarDetails(ctx, handlers);
    previewHost.querySelector('.part-action-toggle')!.click();
    expect(evt.status).toBe('COMPLETED');
    await vi.waitFor(() => expect(cancelSpy).toHaveBeenCalledWith(`remind-${evt.id}`));

    // Toggle back to CONFIRMED and test postpone from event preview
    previewHost.querySelector('.part-action-toggle')!.click();
    expect(evt.status).toBe('CONFIRMED');

    ctx.activePreview = { type: 'event', eventId: evt.id };
    renderSidebarDetails(ctx, handlers);
    previewHost.querySelector('[data-action="postpone"]')!.click();

    const shiftedStart = origStart + 15 * 60 * 1000;
    expect(evt.start_timestamp).toBe(shiftedStart);
    expect(evt.end_timestamp).toBe(shiftedStart + origDuration);
    await vi.waitFor(() => expect(scheduleSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: `remind-${evt.id}`,
        triggerTimestamp: shiftedStart - 10 * 60 * 1000
      })
    ));
    const stored = JSON.parse(storageMock.getItem(STORAGE_KEY) || '[]') as CalendarEvent[];
    expect(stored[0]?.start_timestamp).toBe(shiftedStart);
  });

  it('opens the requested ID and occurrence time without writing either same-title event', () => {
    const first = makeEvent({
      start_timestamp: new Date(2026, 11, 11, 9).getTime(),
      end_timestamp: new Date(2026, 11, 11, 10).getTime()
    });
    const series = makeEvent({ id: 'c2eebc99-9c0b-4ef8-bb6d-6bb9bd380a33', rrule: 'FREQ=DAILY' });
    const ctx: CalendarAppContext = {
      currentYear: 2026, currentMonth: 12, currentDay: 11, currentView: 'month',
      selectedDateKey: '2026-12-11', expandedWeekDayKey: null,
      events: [first, series], editingEventId: null
    };
    const original = structuredClone(ctx.events);
    const setItem = vi.spyOn(storageMock, 'setItem');
    const handlers = {
      onSelectDate: vi.fn(), onOpenCreateModal: vi.fn(), onOpenEditModal: vi.fn(), onRefreshView: vi.fn()
    };

    linearGridOpenPreview(ctx, {
      type: 'event', eventId: series.id,
      occurrence: {
        start_timestamp: new Date(2026, 11, 11, 10).getTime(),
        end_timestamp: new Date(2026, 11, 11, 11).getTime()
      }
    }, handlers, { explicitNavigation: true });

    const detail = previewHost.querySelector('.part-event-detail-preview');
    expect(detail?.getAttribute('data-entity-id')).toBe(series.id);
    expect(detail?.querySelector('.preview-title')?.textContent).toBe(series.title);
    expect(detail?.querySelector('.preview-time-bar')?.getTextTree()).toContain('2026-12-11 10:00 - 11:00');
    expect(ctx.events).toEqual(original);
    expect(setItem).not.toHaveBeenCalled();
  });

  it('expands recurring events across the full month range in month preview', () => {
    const dailyEvt = makeEvent({
      id: 'c2eebc99-9c0b-4ef8-bb6d-6bb9bd380a33',
      title: '每日复盘',
      start_timestamp: new Date(2026, 10, 1, 21, 0, 0, 0).getTime(),
      end_timestamp: new Date(2026, 10, 1, 21, 30, 0, 0).getTime(),
      rrule: 'FREQ=DAILY',
      reminders: []
    });

    const handlers: DesktopViewHandlers = {
      onSelectDate: vi.fn(),
      onOpenCreateModal: vi.fn(),
      onOpenEditModal: vi.fn(),
      onRefreshView: vi.fn()
    };

    const ctx: CalendarAppContext = {
      currentYear: 2026,
      currentMonth: 12,
      currentDay: 1,
      currentView: 'year',
      selectedDateKey: '2026-12-01',
      expandedWeekDayKey: null,
      events: [dailyEvt],
      editingEventId: null,
      activePreview: { type: 'month', year: 2026, month: 12 }
    };

    renderSidebarDetails(ctx, handlers);

    expect(previewHost.querySelector('.part-stat-total')?.textContent).toBe('总日程: 31 项');
    expect(previewHost.querySelectorAll('.part-month-agenda-item')).toHaveLength(31);
  });
});
