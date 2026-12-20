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
    it('validates that all 5 skins strictly adhere to SkinManifestSchema', async () => {
      const { BUILTIN_SKINS } = await import('../src/adapters/builtin-skins');
      const { SkinManifestSchema } = await import('@blocko/core');

      expect(BUILTIN_SKINS).toHaveLength(5);

      const skinIds = BUILTIN_SKINS.map((s) => s.id);
      expect(skinIds).toEqual([
        'default-light',
        'cyber-dark',
        'morandi-nature',
        'parchment-scrapbook',
        'astrolabe-compass'
      ]);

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
      expect(uniqueAnimations.size).toBe(5);
      expect(animations).toEqual([
        'default-dock-slide-in',
        'cyber-dock-glow-slide',
        'morandi-dock-gentle-slide',
        'parchment-dock-unfold',
        'astrolabe-orbit-expand'
      ]);
    });

    it('ensures astrolabe-compass specifically declares radial_ring topology in its manifest', async () => {
      const { getSkinById } = await import('../src/adapters/builtin-skins');
      const astrolabe = getSkinById('astrolabe-compass');
      expect(astrolabe).toBeDefined();
      expect(astrolabe?.manifest.views?.month?.topology.type).toBe('radial_ring');
      expect(astrolabe?.manifest.views?.year?.topology.type).toBe('radial_ring');
    });

    it('ensures all default skins define navigation_jump and toggle_on_reclick in their manifests', async () => {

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
      private _textContent: string = '';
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

      get outerHTML(): string {
        if (this.tagName === '#TEXT') return this._textContent;
        const tag = this.tagName.toLowerCase();
        const idAttr = this.id ? ` id="${this.id}"` : '';
        const clsAttr = this.className ? ` class="${this.className}"` : '';
        return `<${tag}${idAttr}${clsAttr}>${this.innerHTML}</${tag}>`;
      }

      get innerHTML(): string {
        if (this._innerHTML) return this._innerHTML;
        if (this.children.length > 0) {
          return this.children.map((c) => c.outerHTML).join('');
        }
        return this._textContent;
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
        this._innerHTML = '';
        child.parentNode = this;
        this.children.push(child);
        return child;
      }

      replaceChildren(...newChildren: MockNode[]) {
        this._innerHTML = '';
        this._textContent = '';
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

    beforeAll(() => {
      rootNode = new MockNode('BODY');
      (globalThis as any).MouseEvent = MockMouseEvent;
      (globalThis as any).document = {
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
        addEventListener: (event: string, handler: any) => rootNode.addEventListener(event, handler),
        removeEventListener: (event: string, handler: any) => rootNode.removeEventListener(event, handler),
        dispatchEvent: (event: any) => rootNode.dispatchEvent(event)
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

      const weekHeader = new MockNode('div');
      weekHeader.id = 'week-header-bar';
      rootNode.appendChild(weekHeader);

      const weekHours = new MockNode('div');
      weekHours.id = 'week-hours-col';
      rootNode.appendChild(weekHours);

      const weekColumns = new MockNode('div');
      weekColumns.id = 'week-columns-grid';
      rootNode.appendChild(weekColumns);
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

      ctx.currentView = 'year';
      const sep15 = reRenderedCard.querySelector('[aria-label="2026-09-15"]')!;
      sep15.dispatchEvent(new MockMouseEvent('click', { bubbles: true }));
      expect(handlers.onSelectDate).toHaveBeenCalledWith('2026-09-15', 2026, 9, 15);
      expect(ctx.currentView).toBe('day');
      expect(ctx.activePreview).toBeNull();
    });

    it('shows the same two endpoint years from either side of a New Year week', async () => {
      const { updatePeriodLabel } = await import('../src/modules/calendar-views');
      const label = new MockNode('span');
      label.id = 'current-period-label';
      rootNode.appendChild(label);
      for (const [year, month, day] of [[2026, 12, 31], [2027, 1, 1]] as const) {
        updatePeriodLabel({
          currentYear: year, currentMonth: month, currentDay: day, currentView: 'week',
          selectedDateKey: '', expandedWeekDayKey: null, events: [], editingEventId: null, activePreview: null
        });
        expect(label.textContent).toBe('2026/12/28 – 2027/1/3');
      }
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

    it('renders week view compressed cluster with 50% first card, stacked depth grayscale for remaining cards, zero-delay expansion and outside-click retraction', async () => {
      const { renderWeekView } = await import('../src/modules/calendar-views');
      const start9am = new Date(2026, 8, 24, 9, 0).getTime();
      const end10am = new Date(2026, 8, 24, 10, 0).getTime();

      const events: any[] = [
        { id: 'evt-1', title: '日程1', start_timestamp: start9am, end_timestamp: end10am, is_all_day: false, category_id: 'work', status: 'CONFIRMED' },
        { id: 'evt-2', title: '日程2', start_timestamp: start9am, end_timestamp: end10am, is_all_day: false, category_id: 'dev', status: 'CONFIRMED' },
        { id: 'evt-3', title: '日程3', start_timestamp: start9am, end_timestamp: end10am, is_all_day: false, category_id: 'life', status: 'CONFIRMED' },
        { id: 'evt-4', title: '日程4', start_timestamp: start9am, end_timestamp: end10am, is_all_day: false, category_id: 'health', status: 'CONFIRMED' },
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

      const columns = rootNode.querySelectorAll('.week-col');
      expect(columns.length).toBe(7);

      // Verify all columns and header items use flexible stretching (flex: 1 1 0%)
      columns.forEach((col: any) => {
        expect(col.style.flex).toBe('1 1 0%');
      });
      const headerItems = rootNode.querySelectorAll('.week-header-item');
      expect(headerItems.length).toBe(7);
      headerItems.forEach((h: any) => {
        expect(h.style.flex).toBe('1 1 0%');
      });

      // Thursday is index 3 (2026-09-24)
      const thuCol = columns[3] as any;
      expect(thuCol).toBeDefined();

      const blocks = thuCol.querySelectorAll('.timeline-event-block');
      expect(blocks.length).toBe(4);

      // Verify compressed state for 4 overlapping events (>= 3):
      // Card 0: 50% width, left 0%, shows text, no .is-stacked-behind, z-index 10
      const b0 = blocks[0] as any;
      expect(b0.classList.contains('cluster-compressed')).toBe(true);
      expect(b0.classList.contains('is-stacked-behind')).toBe(false);
      expect(b0.style.width).toBe('calc(50% - 2px)');
      expect(b0.style.left).toBe('0%');
      expect(b0.style.zIndex).toBe('10');
      expect(b0.style.filter).toBe('none');

      // Cards 1..3: staggered behind with increasing depth grayscale and stepped left offset
      const b1 = blocks[1] as any;
      expect(b1.classList.contains('cluster-compressed')).toBe(true);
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
      b1.dispatchEvent(new MockMouseEvent('mouseenter', { bubbles: false }));
      expect(b0.classList.contains('is-cluster-hovered')).toBe(true);
      expect(b1.classList.contains('is-cluster-hovered')).toBe(true);
      expect(b2.classList.contains('is-cluster-hovered')).toBe(true);
      expect(b3.classList.contains('is-cluster-hovered')).toBe(true);

      b0.dispatchEvent(new MockMouseEvent('mouseleave', { bubbles: false, relatedTarget: thuCol }));
      expect(b0.classList.contains('is-cluster-hovered')).toBe(false);

      // Click card to expand
      b0.dispatchEvent(new MockMouseEvent('click', { detail: 1, bubbles: true }));

      expect(ctx.expandedWeekDayKey).toBe('2026-09-24');
      expect(thuCol.style.width).toBe(`${4 * 120}px`);
      expect(thuCol.style.flex).toBe('4 1 0%');
      expect(b0.classList.contains('cluster-expanded')).toBe(true);
      expect(b0.style.width).toBe('calc(25% - 2px)');
      expect(b0.style.left).toBe('0%');

      expect(b1.classList.contains('is-stacked-behind')).toBe(false);
      expect(b1.style.width).toBe('calc(25% - 2px)');
      expect(b1.style.left).toBe('25%');

      expect(b2.style.left).toBe('50%');
      expect(b3.style.left).toBe('75%');

      // Simulate timer for outside-click listener attachment
      vi.advanceTimersByTime(10);

      // Click outside (e.g. empty timeline slot) to retract
      thuCol.dispatchEvent(new MockMouseEvent('click', { detail: 1, bubbles: true }));

      expect(ctx.expandedWeekDayKey).toBeNull();
      expect(thuCol.style.width).toBe('120px');
      expect(thuCol.style.flex).toBe('1 1 0%');
      expect(b0.classList.contains('cluster-compressed')).toBe(true);
      expect(b0.style.width).toBe('calc(50% - 2px)');
      expect(b0.style.left).toBe('0%');

      expect(b1.classList.contains('is-stacked-behind')).toBe(true);
      expect(b1.style.width).toBe('calc(50% - 2px)');
      expect(b1.style.left).toBe('16.666666666666668%');
    });

    it('renders event detail preview with rich fields (recurrence rule, advance reminder, notes fallback to "无")', async () => {
      const { renderEventPreviewDOM, formatRRuleText, formatReminderText } = await import('@blocko/ui');

      // 1. Test recurrence helper
      expect(formatRRuleText(undefined)).toBe('不重复');
      expect(formatRRuleText('')).toBe('不重复');
      expect(formatRRuleText('RRULE:FREQ=DAILY;INTERVAL=1')).toBe('每天重复');
      expect(formatRRuleText('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR')).toBe('工作日 (周一至周五)');
      expect(formatRRuleText('RRULE:FREQ=WEEKLY;INTERVAL=1')).toBe('每周重复');
      expect(formatRRuleText('RRULE:FREQ=MONTHLY;INTERVAL=1')).toBe('每月重复');
      expect(formatRRuleText('RRULE:FREQ=YEARLY;INTERVAL=1')).toBe('每年重复');
      expect(formatRRuleText('FREQ=WEEKLY;INTERVAL=2;COUNT=4')).toBe('每 2 周一次，共 4 次');
      expect(formatRRuleText('FREQ=WEEKLY;BYDAY=TH;UNTIL=20270120T161500Z')).toBe('每周重复（周四），截至 2027-01-21 00:15:00');
      expect(formatRRuleText('FREQ=WEEKLY;UNTIL=20270121')).toBe('每周重复，截至 2027-01-21');
      expect(formatRRuleText('FREQ=WEEKLY;UNTIL=20270316T035959Z', 'America/New_York')).toBe('每周重复，截至 2027-03-15');
      expect(formatRRuleText('FREQ=MONTHLY;BYSETPOS=2;BYDAY=TH')).toBe('FREQ=MONTHLY;BYSETPOS=2;BYDAY=TH');

      // 2. Test reminder helper
      expect(formatReminderText(undefined)).toBe('无提醒');
      expect(formatReminderText([])).toBe('无提醒');
      expect(formatReminderText([{ minutes_before: 0 }])).toBe('正点提醒');
      expect(formatReminderText([{ minutes_before: 15 }])).toBe('提前 15 分钟');
      expect(formatReminderText([{ minutes_before: 60 }])).toBe('提前 1 小时');
      expect(formatReminderText([{ minutes_before: -1 }])).toBe('无提醒');
      const offsets = [15, 0, 5, 15, -1].map(minutes_before => ({ minutes_before }));
      expect(formatReminderText(offsets)).toBe('正点提醒、提前 5 分钟、提前 15 分钟');
      expect(offsets.map(item => item.minutes_before)).toEqual([15, 0, 5, 15, -1]);

      // 3. Test event preview DOM with notes
      const sliceWithNotes: any = {
        slice_id: 'test_slice_1',
        entity: {
          id: 'evt-uuid-1',
          title: '战略发布会',
          status: 'pending',
          tags: ['work'],
          excerpt: '重要会议，需提前准备讲稿',
          metadata: {
            rrule: 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR',
            reminders: [{ minutes_before: 15 }],
            notes: '重要会议，需提前准备讲稿'
          }
        },
        geometry: { time_text: '2026-09-24 09:00 - 10:00' }
      };

      const dom1 = renderEventPreviewDOM(sliceWithNotes);
      expect(dom1.classList.contains('part-event-detail-preview')).toBe(true);
      expect(dom1.innerHTML).toContain('工作日 (周一至周五)');
      expect(dom1.innerHTML).toContain('提前 15 分钟');
      expect(dom1.innerHTML).toContain('重要会议，需提前准备讲稿');

      // 4. Test event preview DOM with NO notes (must explicitly display "无")
      const sliceWithoutNotes: any = {
        slice_id: 'test_slice_2',
        entity: {
          id: 'evt-uuid-2',
          title: '快速同步',
          status: 'completed',
          tags: ['dev'],
          metadata: {
            rrule: undefined,
            reminders: [],
            notes: '   ' // empty whitespace
          }
        },
        geometry: { time_text: '2026-09-24 14:00 - 14:30' }
      };

      const dom2 = renderEventPreviewDOM(sliceWithoutNotes);
      expect(dom2.innerHTML).toContain('不重复');
      expect(dom2.innerHTML).toContain('无提醒');
      expect(dom2.innerHTML).toContain('<div class="preview-notes-body is-empty">无</div>');
    });
  });

  describe('Web Skin Protocol, Security & Topology Switching', () => {
    it('detects dark/light theme mode and resolves view topology from manifests', async () => {
      const { resolveSkinThemeMode, resolveViewTopology } = await import('../src/modules/skin-settings');
      const { getSkinById } = await import('../src/adapters/builtin-skins');

      expect(resolveSkinThemeMode({ id: 'cyber-dark', tokens: {} })).toBe('dark');
      expect(resolveSkinThemeMode({ id: 'astrolabe-compass', tokens: {} })).toBe('dark');
      expect(resolveSkinThemeMode({ id: 'custom-night', tokens: { '--bg': '#0f172a' } })).toBe('dark');
      expect(resolveSkinThemeMode({ id: 'default-light', tokens: { '--bg': '#f8fafc' } })).toBe('light');

      const astrolabe = getSkinById('astrolabe-compass');
      const scrapbook = getSkinById('parchment-scrapbook');
      expect(resolveViewTopology(astrolabe?.manifest, 'month')).toBe('radial_ring');
      expect(resolveViewTopology(scrapbook?.manifest, 'month')).toBe('free_board');
      expect(resolveViewTopology(undefined, 'month')).toBe('linear_grid');
    });

    it('escapes untrusted event titles in renderDayView and switches month topology across linear/radial/free_board', async () => {
      const { renderMonthView, renderDayView, renderYearView } = await import('../src/modules/calendar-views');
      const xssPayload = '<img src=x onerror="window.__xss=true">';

      const originalCreateEl = document.createElement.bind(document);
      const createdTags: string[] = [];
      const docSpy = vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
        createdTags.push(tag.toLowerCase());
        return originalCreateEl(tag);
      }) as typeof document.createElement);

      const ctx: any = {
        currentYear: 2026,
        currentMonth: 9,
        currentDay: 24,
        currentView: 'day',
        selectedDateKey: '2026-09-24',
        expandedWeekDayKey: null,
        events: [
          {
            id: 'evt-xss-1',
            title: xssPayload,
            notes: '<script>alert(1)</script>',
            start_timestamp: new Date(2026, 8, 24, 9, 0).getTime(),
            end_timestamp: new Date(2026, 8, 24, 10, 0).getTime(),
            is_all_day: false,
            category_id: 'work',
            status: 'CONFIRMED'
          }
        ],
        activePreview: null,
        activeSkinId: 'default-light'
      };
      const handlers: any = {
        onRefreshView: vi.fn(),
        onSelectDate: vi.fn(),
        onOpenCreateModal: vi.fn(),
        onOpenEditModal: vi.fn()
      };

      const dayHeader = document.createElement('div');
      dayHeader.id = 'day-header-bar';
      document.body.appendChild(dayHeader);
      const dayHours = document.createElement('div');
      dayHours.id = 'day-hours-col';
      document.body.appendChild(dayHours);
      const dayColumn = document.createElement('div');
      dayColumn.id = 'day-column-area';
      document.body.appendChild(dayColumn);

      const dayCol = document.getElementById('day-column-area');
      const dayHdr = document.getElementById('day-header-bar');
      const dayHrs = document.getElementById('day-hours-col');
      expect(dayCol).toBeTruthy();
      expect(dayHdr).toBeTruthy();
      expect(dayHrs).toBeTruthy();

      renderDayView(ctx, handlers);
      expect(createdTags).not.toContain('img');
      expect(createdTags).not.toContain('script');
      docSpy.mockRestore();

      const grid = document.getElementById('calendar-month-grid');
      expect(grid).toBeTruthy();

      // Switch to astrolabe-compass -> radial_ring
      ctx.currentView = 'month';
      ctx.activeSkinId = 'astrolabe-compass';
      renderMonthView(ctx, handlers);
      expect(grid?.getAttribute('data-topology-type')).toBe('radial_ring');
      expect(grid?.querySelector('.astrolabe-web-dial')).toBeTruthy();

      // Switch to parchment-scrapbook -> free_board
      ctx.activeSkinId = 'parchment-scrapbook';
      renderMonthView(ctx, handlers);
      expect(grid?.getAttribute('data-topology-type')).toBe('free_board');
      expect(grid?.querySelector('.blocko-free-board-canvas')).toBeTruthy();

      // Year view radial_ring
      ctx.currentView = 'year';
      ctx.activeSkinId = 'astrolabe-compass';
      renderYearView(ctx, handlers);
      const yearGrid = document.getElementById('year-months-grid');
      expect(yearGrid?.getAttribute('data-topology-type')).toBe('radial_ring');
    });

    it('rejects malicious custom skin JSON and shows error without mutating active skin', async () => {
      const storeMap = new Map<string, string>();
      vi.stubGlobal('localStorage', {
        getItem: (k: string) => storeMap.get(k) ?? null,
        setItem: (k: string, v: string) => { storeMap.set(k, v); },
        removeItem: (k: string) => { storeMap.delete(k); }
      });
      const errBoxNode = document.createElement('div');
      errBoxNode.id = 'skin-store-error';
      document.body.appendChild(errBoxNode);

      const { initSkinStoreAndSettings } = await import('../src/modules/skin-settings');
      const ctx: any = {
        currentYear: 2026,
        currentMonth: 9,
        currentDay: 24,
        currentView: 'month',
        selectedDateKey: '2026-09-24',
        expandedWeekDayKey: null,
        events: [],
        editingEventId: null,
        activePreview: null,
        activeSkinId: 'default-light'
      };
      const store = initSkinStoreAndSettings(ctx, vi.fn());
      const res = store.importCustomSkinJson(
        JSON.stringify({
          id: 'bad-skin',
          name: '<img src=x onerror=alert(1)>',
          version: '1.0.0',
          author: 'Attacker',
          minAppVersion: '0.1.0',
          tokens: { '--bg': '#ffffff' },
          css_override: '@import url("https://evil.example/a.css"); body { color: red; }'
        })
      );
      expect(res.ok).toBe(false);
      expect(ctx.activeSkinId).toBe('default-light');
      const errBox = document.getElementById('skin-store-error');
      expect(errBox?.style.display).toBe('block');
      vi.unstubAllGlobals();
    });

    it('reads nested manifest.views[view].preview.day_preview config and tuple offset [x, y]', async () => {
      const { renderMonthView } = await import('../src/modules/calendar-views');
      const host = document.getElementById('blocko-global-preview-host');
      const main = document.getElementById('blocko-main');
      expect(host).toBeTruthy();
      expect(main).toBeTruthy();

      const customManifest: any = {
        id: 'nested-preview-skin',
        name: 'Nested Preview',
        version: '1.0.0',
        author: 'Tester',
        minAppVersion: '0.1.0',
        tokens: {},
        views: {
          month: {
            topology: { type: 'linear_grid' },
            preview: {
              layout_archetype: 'linear_flow',
              interactive_preview: {
                trigger: 'click',
                anchor_mode: 'viewport_dock',
                teleport: true,
                toggle_on_reclick: true
              },
              day_preview: {
                trigger: 'click',
                anchor_mode: 'viewport_modal',
                teleport: true,
                toggle_on_reclick: false,
                offset: [18, 32]
              }
            }
          }
        }
      };

      const ctx: any = {
        currentYear: 2026,
        currentMonth: 9,
        currentDay: 24,
        currentView: 'month',
        selectedDateKey: '2026-09-24',
        expandedWeekDayKey: null,
        events: [],
        activePreview: null,
        activeSkinId: 'nested-preview-skin',
        activeSkinManifest: customManifest
      };
      const handlers: any = {
        onRefreshView: vi.fn(),
        onSelectDate: vi.fn(),
        onOpenCreateModal: vi.fn(),
        onOpenEditModal: vi.fn()
      };

      renderMonthView(ctx, handlers);
      const cell = document.querySelector('[data-slot-id="2026-09-10"]') as any;
      expect(cell).toBeTruthy();
      cell.getBoundingClientRect = () => ({ left: 100, top: 200, width: 80, height: 60 });

      cell.dispatchEvent(new (globalThis as any).MouseEvent('click', { detail: 1, bubbles: true }));
      vi.advanceTimersByTime(160);

      expect(host?.getAttribute('data-preview-level')).toBe('day');
      expect(host?.getAttribute('data-anchor-mode')).toBe('viewport_modal');
      expect(host?.style.getPropertyValue('--anchor-x')).toBe('118px');
      expect(host?.style.getPropertyValue('--anchor-y')).toBe('232px');

      // Re-click respects toggle_on_reclick: false from nested day_preview
      vi.advanceTimersByTime(100);
      cell.dispatchEvent(new (globalThis as any).MouseEvent('click', { detail: 1, bubbles: true }));
      vi.advanceTimersByTime(160);
      expect(ctx.activePreview).toEqual({ type: 'day', dateKey: '2026-09-10' });
    });
  });
});

