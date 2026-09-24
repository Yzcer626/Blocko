import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from 'vitest';
import { WebNotificationAdapter } from '../src/adapters/web-notification.adapter';
import { WebWindowAdapter } from '../src/adapters/web-window.adapter';

describe('Web PWA Adapters (CP 5.1)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('WebNotificationAdapter', () => {
    it('schedules notification and executes in-app banner callback when due', async () => {
      const bannerMock = vi.fn();
      const scheduler = new WebNotificationAdapter({
        enableAudio: false,
        onInAppBanner: bannerMock
      });

      const futureTime = Date.now() + 5000;
      await scheduler.schedule({
        id: 'notif-1',
        title: '会议提醒',
        body: '项目周会即将开始',
        triggerTimestamp: futureTime
      });

      const pending = await scheduler.getPending();
      expect(pending).toHaveLength(1);
      expect(pending[0]?.id).toBe('notif-1');

      // Advance clock
      vi.advanceTimersByTime(5000);

      expect(bannerMock).toHaveBeenCalledTimes(1);
      expect(bannerMock).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'notif-1',
          title: '会议提醒'
        })
      );

      const afterTriggerPending = await scheduler.getPending();
      expect(afterTriggerPending).toHaveLength(0);
    });

    it('cancels scheduled notification properly', async () => {
      const bannerMock = vi.fn();
      const scheduler = new WebNotificationAdapter({
        enableAudio: false,
        onInAppBanner: bannerMock
      });

      await scheduler.schedule({
        id: 'notif-to-cancel',
        title: '测试提醒',
        body: '将被取消',
        triggerTimestamp: Date.now() + 10000
      });

      expect(await scheduler.getPending()).toHaveLength(1);

      await scheduler.cancel('notif-to-cancel');
      expect(await scheduler.getPending()).toHaveLength(0);

      vi.advanceTimersByTime(15000);
      expect(bannerMock).not.toHaveBeenCalled();
    });

    it('cancels all scheduled notifications', async () => {
      const scheduler = new WebNotificationAdapter({ enableAudio: false });
      await scheduler.batchSchedule([
        { id: '1', title: 'A', body: '', triggerTimestamp: Date.now() + 1000 },
        { id: '2', title: 'B', body: '', triggerTimestamp: Date.now() + 2000 }
      ]);

      expect(await scheduler.getPending()).toHaveLength(2);
      await scheduler.cancelAll();
      expect(await scheduler.getPending()).toHaveLength(0);
    });
  });

  describe('WebWindowAdapter', () => {
    it('toggles window mode and tracks visibility state', async () => {
      const windowService = new WebWindowAdapter();
      await windowService.setMode('mini-widget');
      // No throw on setAlwaysOnTop, minimize
      await windowService.setAlwaysOnTop(true);
      await windowService.minimize();
      const isVisible = await windowService.isVisible();
      expect(typeof isVisible).toBe('boolean');
    });
  });

  describe('Built-in Skins Compliance with SKIN_PROTOCOL_SPEC v4.7', () => {
    it('validates that all 4 default skins strictly adhere to SkinManifestSchema', async () => {
      const { BUILTIN_SKINS } = await import('../src/adapters/builtin-skins');
      const { SkinManifestSchema } = await import('@blocko/core');

      expect(BUILTIN_SKINS).toHaveLength(4);

      const skinIds = BUILTIN_SKINS.map((s) => s.id);
      expect(skinIds).toEqual(['default-light', 'cyber-dark', 'morandi-nature', 'parchment-scrapbook']);

      for (const skin of BUILTIN_SKINS) {
        expect(skin.manifest).toBeDefined();
        if (!skin.manifest) continue;
        const manifest = skin.manifest;

        // Validate manifest against schema
        const parsed = SkinManifestSchema.safeParse(manifest);
        expect(parsed.success, `Skin ${skin.id} failed schema validation: ${parsed.error?.message}`).toBe(true);

        // Version should be 4.7.0
        expect(manifest.version).toBe('4.7.0');

        // Check view previews
        const monthPreview = manifest.views?.month?.preview;
        expect(monthPreview, `Skin ${skin.id} missing views.month.preview`).toBeDefined();
        expect(monthPreview?.day_preview?.trigger).toBe('click');
        expect(monthPreview?.day_preview?.anchor_mode).toBe('viewport_dock');
        expect(monthPreview?.day_preview?.teleport).toBe(true);
        expect(monthPreview?.day_preview?.animation).toBeDefined();

        const yearPreview = manifest.views?.year?.preview;
        expect(yearPreview, `Skin ${skin.id} missing views.year.preview`).toBeDefined();
        expect(yearPreview?.month_preview?.trigger).toBe('click');
        expect(yearPreview?.month_preview?.anchor_mode).toBe('viewport_dock');
        expect(yearPreview?.month_preview?.teleport).toBe(true);
        expect(yearPreview?.month_preview?.animation).toBeDefined();

        // Check CSS override & @keyframes animation definition
        expect(manifest.css_override).toBeDefined();
        expect(manifest.css_override).toContain('@keyframes');
        expect(manifest.css_override).toContain('.blocko-global-preview-host');
      }
    });

    it('ensures each skin declares its own unique animation and visual identity', async () => {
      const { BUILTIN_SKINS } = await import('../src/adapters/builtin-skins');

      const animations = BUILTIN_SKINS.map((s) => s.manifest?.views?.month?.preview?.day_preview?.animation);
      const uniqueAnimations = new Set(animations);
      expect(uniqueAnimations.size).toBe(4);
      expect(animations).toEqual([
        'default-dock-slide-in',
        'cyber-dock-glow-slide',
        'morandi-dock-gentle-slide',
        'parchment-dock-unfold'
      ]);
    });

    it('ensures all 4 default skins define navigation_jump and toggle_on_reclick in their manifests', async () => {
      const { BUILTIN_SKINS } = await import('../src/adapters/builtin-skins');

      for (const skin of BUILTIN_SKINS) {
        const manifest = skin.manifest;
        expect(manifest.views?.year?.navigation_jump).toEqual({
          trigger: 'dblclick',
          target_view: 'month',
          enabled: true
        });
        expect(manifest.views?.month?.navigation_jump).toEqual({
          trigger: 'dblclick',
          target_view: 'day',
          enabled: true
        });
        expect(manifest.views?.year?.preview?.interactive_preview?.toggle_on_reclick).toBe(true);
        expect(manifest.views?.month?.preview?.interactive_preview?.toggle_on_reclick).toBe(true);
      }
    });
  });

  describe('Skin Preview Retract & Navigation Jump Interaction', () => {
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
      private listeners: Record<string, Array<(e: any) => void>> = {};

      constructor(tag: string) {
        this.tagName = tag.toUpperCase();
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

      get innerHTML() {
        return this._innerHTML;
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
        const cellDayMatch = html.match(/class="cell-day">([^<]+)</);
        if (cellDayMatch) {
          const span = new MockNode('span');
          span.className = 'cell-day';
          span.textContent = cellDayMatch[1]!;
          this.appendChild(span);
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

    class MockMouseEvent {
      public type: string;
      public detail: number;
      public bubbles: boolean;
      public target: any = null;
      public currentTarget: any = null;
      public _stopPropagation: boolean = false;

      constructor(type: string, init?: any) {
        this.type = type;
        this.detail = init?.detail ?? (type === 'dblclick' ? 2 : 1);
        this.bubbles = init?.bubbles ?? true;
      }

      stopPropagation() {
        this._stopPropagation = true;
      }
    }

    let rootNode: MockNode;

    beforeAll(() => {
      rootNode = new MockNode('BODY');
      (globalThis as any).MouseEvent = MockMouseEvent;
      (globalThis as any).document = {
        body: rootNode,
        createElement: (tag: string) => new MockNode(tag),
        getElementById: (id: string) => rootNode.querySelector(`#${id}`),
        querySelectorAll: (selector: string) => rootNode.querySelectorAll(selector),
        querySelector: (selector: string) => rootNode.querySelector(selector)
      };
    });

    beforeEach(() => {
      rootNode.children = [];
      const main = new MockNode('div');
      main.id = 'blocko-main';
      rootNode.appendChild(main);

      const previewHost = new MockNode('div');
      previewHost.id = 'blocko-global-preview-host';
      rootNode.appendChild(previewHost);

      const monthGrid = new MockNode('div');
      monthGrid.id = 'calendar-month-grid';
      rootNode.appendChild(monthGrid);

      const yearGrid = new MockNode('div');
      yearGrid.id = 'year-months-grid';
      rootNode.appendChild(yearGrid);
    });

    it('toggles preview on re-click and jumps view on double click in Year View', async () => {
      const { renderYearView } = await import('../src/modules/calendar-views');
      const ctx: any = {
        currentYear: 2026,
        currentMonth: 9,
        currentDay: 24,
        currentView: 'year',
        selectedDateKey: '2026-09-24',
        events: [],
        activePreview: null
      };
      const refreshMock = vi.fn();
      const handlers: any = {
        onRefreshView: refreshMock,
        onSelectDate: vi.fn(),
        onOpenCreateModal: vi.fn(),
        onOpenEditModal: vi.fn()
      };

      const mainEl = document.getElementById('blocko-main') as any;
      const previewHost = document.getElementById('blocko-global-preview-host') as any;

      renderYearView(ctx, handlers);

      const cards = rootNode.querySelectorAll('.year-month-card');
      expect(cards.length).toBe(12);

      const sepCard = cards[8] as unknown as HTMLElement; // September (month 9)

      // 1. First click: waits 150ms to discriminate single vs double click, then opens preview
      sepCard.dispatchEvent(new MockMouseEvent('click', { detail: 1, bubbles: true }));
      expect(ctx.activePreview).toBeNull(); // not yet opened within 150ms window
      vi.advanceTimersByTime(150); // timer fires at 150ms
      expect(ctx.activePreview).toEqual({ type: 'month', year: 2026, month: 9 });

      // Re-render to update selected state
      renderYearView(ctx, handlers);
      const reRenderedCard = rootNode.querySelectorAll('.year-month-card')[8] as unknown as HTMLElement;

      // Advance time by 1s (simulate user pausing and looking at preview)
      vi.advanceTimersByTime(1000);

      // 2. Second click on same month: waits 150ms to confirm single-click, then enters closing state
      reRenderedCard.dispatchEvent(new MockMouseEvent('click', { detail: 1, bubbles: true }));
      vi.advanceTimersByTime(150);
      expect(mainEl.getAttribute('data-preview-state')).toBe('closing');
      expect(previewHost.getAttribute('data-preview-state')).toBe('closing');

      // Advance exit animation timer (210ms) -> completely closed
      vi.advanceTimersByTime(220);
      expect(ctx.activePreview).toBeNull();
      expect(mainEl.getAttribute('data-preview-state')).toBe('closed');
      expect(previewHost.getAttribute('data-preview-state')).toBe('closed');

      // 3. Double click on month card: jumps to Month view defined by skin navigation_jump
      reRenderedCard.dispatchEvent(new MockMouseEvent('dblclick', { bubbles: true }));
      expect(ctx.currentView).toBe('month');
      expect(ctx.currentMonth).toBe(9);
      expect(ctx.activePreview).toBeNull();
    });

    it('toggles preview on re-click and jumps view on double click in Month View', async () => {
      const { renderMonthView } = await import('../src/modules/calendar-views');
      const ctx: any = {
        currentYear: 2026,
        currentMonth: 9,
        currentDay: 24,
        currentView: 'month',
        selectedDateKey: '2026-09-24',
        events: [],
        activePreview: null
      };
      const selectDateMock = vi.fn((dateKey, y, m, d) => {
        ctx.selectedDateKey = dateKey;
        ctx.currentYear = y;
        ctx.currentMonth = m;
        ctx.currentDay = d;
      });
      const handlers: any = {
        onRefreshView: vi.fn(),
        onSelectDate: selectDateMock,
        onOpenCreateModal: vi.fn(),
        onOpenEditModal: vi.fn()
      };

      const mainEl = document.getElementById('blocko-main') as any;
      const previewHost = document.getElementById('blocko-global-preview-host') as any;

      renderMonthView(ctx, handlers);

      const cells = rootNode.querySelectorAll('.calendar-cell');
      expect(cells.length).toBeGreaterThan(28);

      const targetCell = Array.from(cells).find((c) => c.querySelector('.cell-day')?.textContent === '24') as unknown as HTMLElement;
      expect(targetCell).toBeDefined();

      // 1. First click: waits 150ms to confirm not a double click -> opens day preview
      targetCell.dispatchEvent(new MockMouseEvent('click', { detail: 1, bubbles: true }));
      expect(ctx.activePreview).toBeNull(); // within 150ms: waiting
      vi.advanceTimersByTime(150); // fires at 150ms
      expect(ctx.activePreview).toEqual({ type: 'day', dateKey: '2026-09-24' });

      // Advance time by 1s
      vi.advanceTimersByTime(1000);

      // 2. Re-click on same day cell: waits 150ms -> enters closing state
      targetCell.dispatchEvent(new MockMouseEvent('click', { detail: 1, bubbles: true }));
      vi.advanceTimersByTime(150);
      expect(mainEl.getAttribute('data-preview-state')).toBe('closing');
      expect(previewHost.getAttribute('data-preview-state')).toBe('closing');

      // Advance exit animation timer (210ms) -> completely closed
      vi.advanceTimersByTime(220);
      expect(ctx.activePreview).toBeNull();
      expect(mainEl.getAttribute('data-preview-state')).toBe('closed');
      expect(previewHost.getAttribute('data-preview-state')).toBe('closed');

      // 3. Fast double-click within 150ms: immediately jumps view without opening preview
      const cell25 = Array.from(cells).find((c) => c.querySelector('.cell-day')?.textContent === '25') as unknown as HTMLElement;
      expect(cell25).toBeDefined();

      cell25.dispatchEvent(new MockMouseEvent('click', { detail: 1, bubbles: true }));
      vi.advanceTimersByTime(80); // Rapid second click within 80ms (< 150ms)
      cell25.dispatchEvent(new MockMouseEvent('click', { detail: 2, bubbles: true }));

      expect(ctx.currentView).toBe('day');
      expect(ctx.selectedDateKey).toBe('2026-09-25');
      expect(ctx.activePreview).toBeNull(); // Preview was NEVER opened for day 25!
    });

    it('immediately updates the selected focus ring ("光框指引") when clicking from one date to another without delay', async () => {
      const { renderMonthView } = await import('../src/modules/calendar-views');
      const ctx: any = {
        currentYear: 2026,
        currentMonth: 9,
        currentDay: 6,
        currentView: 'month',
        selectedDateKey: '2026-09-06',
        events: [],
        activePreview: null
      };
      const selectDateMock = vi.fn((dateKey, y, m, d) => {
        ctx.selectedDateKey = dateKey;
        ctx.currentYear = y;
        ctx.currentMonth = m;
        ctx.currentDay = d;
      });
      const handlers: any = {
        onRefreshView: vi.fn(),
        onSelectDate: selectDateMock,
        onOpenCreateModal: vi.fn(),
        onOpenEditModal: vi.fn()
      };

      renderMonthView(ctx, handlers);

      const cells = rootNode.querySelectorAll('.calendar-cell');
      const cell6 = Array.from(cells).find((c: any) => c.attributes?.['data-slot-id'] === '2026-09-06') as unknown as HTMLElement;
      const cell13 = Array.from(cells).find((c: any) => c.attributes?.['data-slot-id'] === '2026-09-13') as unknown as HTMLElement;

      expect(cell6).toBeDefined();
      expect(cell13).toBeDefined();

      // Initially, 2026-09-06 is selected and has the光框指引 (.selected)
      expect(cell6.classList.contains('selected')).toBe(true);
      expect(cell13.classList.contains('selected')).toBe(false);

      // User clicks 9.13: the focus ring MUST update immediately (0ms delay)
      cell13.dispatchEvent(new MockMouseEvent('click', { detail: 1, bubbles: true }));

      expect(ctx.selectedDateKey).toBe('2026-09-13');
      expect(cell6.classList.contains('selected')).toBe(false);
      expect(cell13.classList.contains('selected')).toBe(true);

      // After 150ms single-click threshold, preview opens for 9.13 and selection ring remains on 9.13
      vi.advanceTimersByTime(150);
      expect(ctx.activePreview).toEqual({ type: 'day', dateKey: '2026-09-13' });
      expect(cell13.classList.contains('selected')).toBe(true);

      // User clicks back to 9.6: immediately switches back to 9.6
      cell6.dispatchEvent(new MockMouseEvent('click', { detail: 1, bubbles: true }));
      expect(ctx.selectedDateKey).toBe('2026-09-06');
      expect(cell6.classList.contains('selected')).toBe(true);
      expect(cell13.classList.contains('selected')).toBe(false);
    });
  });
});

