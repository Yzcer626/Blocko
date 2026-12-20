import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type { CalendarEvent } from '@blocko/core';
import type { CalendarAppContext } from '../src/modules/calendar-state';
import type { MobileViewHandlers } from '../src/modules/calendar-views/shared';
import { renderMobilePreviewHost } from '../src/modules/calendar-views/preview';
import { STORAGE_KEY } from '../src/modules/event-store';
import { mobileScheduler } from '../src/modules/services';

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
    title: '移动端日程',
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

describe('Mobile Preview Callbacks & Recurring Month Expansion (BUG-02 & BUG-03)', () => {
  let rootNode: MockElement;
  let previewHost: MockElement;
  let storageMock: ReturnType<typeof createStorageMock>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 10, 9, 0, 0, 0));

    storageMock = createStorageMock();
    (globalThis as unknown as { localStorage: unknown }).localStorage = storageMock;

    rootNode = new MockElement('body');
    previewHost = new MockElement('div');
    previewHost.id = 'blocko-global-preview-host';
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
    await mobileScheduler.cancelAll();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('shows the chosen recurring instance without changing the stored series', () => {
    const series = makeEvent({ rrule: 'FREQ=DAILY;COUNT=4' });
    const saved = structuredClone(series);
    const occurrenceStart = new Date(2026, 11, 12, 10).getTime();
    const ctx: CalendarAppContext = {
      currentYear: 2026, currentMonth: 12, currentDay: 12, currentView: 'month',
      selectedDateKey: '2026-12-12', expandedWeekDayKey: null, editingEventId: null,
      events: [series], activePreview: { type: 'event', eventId: series.id, occurrenceStart }
    };
    renderMobilePreviewHost(ctx, {
      onSelectDate: vi.fn(), onOpenCreateModal: vi.fn(), onOpenEditModal: vi.fn(), onRefreshView: vi.fn()
    });
    expect(previewHost.querySelector('.preview-time-bar')?.getTextTree()).toContain('2026-12-12 10:00 - 11:00');
    expect(ctx.events).toEqual([saved]);
  });

  it('wires day preview onToggleStatus and event preview onPostpone with mobileScheduler sync and drawer re-render', () => {
    const cancelSpy = vi.spyOn(mobileScheduler, 'cancel').mockResolvedValue();
    const scheduleSpy = vi.spyOn(mobileScheduler, 'schedule').mockResolvedValue();

    const evt = makeEvent();
    const origStart = evt.start_timestamp;
    const origDuration = evt.end_timestamp - evt.start_timestamp;
    const handlers: MobileViewHandlers = {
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

    renderMobilePreviewHost(ctx, handlers);
    previewHost.querySelector('.part-action-toggle')!.click();
    expect(evt.status).toBe('COMPLETED');
    expect(cancelSpy).toHaveBeenCalledWith(`remind-${evt.id}-15`);
    expect(previewHost.querySelector('.part-action-toggle')?.getAttribute('aria-checked')).toBe('true');

    // Toggle back to CONFIRMED
    previewHost.querySelector('.part-action-toggle')!.click();
    expect(evt.status).toBe('CONFIRMED');

    // Postpone from event preview
    ctx.activePreview = { type: 'event', eventId: evt.id };
    renderMobilePreviewHost(ctx, handlers);
    previewHost.querySelector('[data-action="postpone"]')!.click();

    const shiftedStart = origStart + 15 * 60 * 1000;
    expect(evt.start_timestamp).toBe(shiftedStart);
    expect(evt.end_timestamp).toBe(shiftedStart + origDuration);
    expect(scheduleSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        id: `remind-${evt.id}-15`,
        triggerTimestamp: shiftedStart - 15 * 60 * 1000
      })
    );
    expect(previewHost.querySelector('.preview-time-bar')?.getTextTree()).toContain('10:15 - 11:15');

    const stored = JSON.parse(storageMock.getItem(STORAGE_KEY) || '[]') as CalendarEvent[];
    expect(stored[0]?.start_timestamp).toBe(shiftedStart);
  });

  it('expands recurring events across the full month range in mobile month preview with formatted time_text', () => {
    const dailyEvt = makeEvent({
      id: 'c2eebc99-9c0b-4ef8-bb6d-6bb9bd380a33',
      title: '每日锻炼',
      start_timestamp: new Date(2026, 10, 1, 7, 30, 0, 0).getTime(),
      end_timestamp: new Date(2026, 10, 1, 8, 15, 0, 0).getTime(),
      rrule: 'FREQ=DAILY',
      reminders: []
    });

    const handlers: MobileViewHandlers = {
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

    renderMobilePreviewHost(ctx, handlers);

    expect(previewHost.querySelector('.part-stat-total')?.textContent).toBe('总日程: 31 项');
    const items = previewHost.querySelectorAll('.part-month-agenda-item');
    expect(items).toHaveLength(31);
    expect(items[0]?.querySelector('.part-time')?.textContent).toBe('1日 07:30 - 08:15');
    expect(items[30]?.querySelector('.part-time')?.textContent).toBe('31日 07:30 - 08:15');
  });
});
