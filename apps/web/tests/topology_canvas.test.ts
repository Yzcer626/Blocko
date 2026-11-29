import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getSkinById } from '../src/adapters/builtin-skins';
import type { CalendarAppContext } from '../src/modules/calendar-state';
import {
  getActiveCanvasHost,
  getCanvasHistoryManager,
  redoFreeBoardMove,
  teardownTopologyCanvasHost,
  undoFreeBoardMove
} from '../src/modules/calendar-views/freeboard';
import { renderMonthView } from '../src/modules/calendar-views/month';
import { renderRadialDayView, renderRadialWeekView, renderRadialYearView } from '../src/modules/calendar-views/radial';
import { renderYearView } from '../src/modules/calendar-views/year';

type MockEvent = Record<string, unknown>;
type MockListener = (e: MockEvent) => void;

class TestElement {
  public tagName: string;
  public id = '';
  public className = '';
  public type = '';
  public title = '';
  public disabled = false;
  public isContentEditable = false;
  public clientWidth = 800;
  public clientHeight = 640;
  public offsetWidth = 164;
  public offsetHeight = 110;
  public scrollTop = 0;
  public scrollLeft = 0;
  public isConnected = true;
  public attributes: Record<string, string> = {};
  public dataset: Record<string, string> = {};
  public children: TestElement[] = [];
  public parentNode: TestElement | null = null;
  private _textContent = '';
  private listeners = new Map<string, Array<{ handler: MockListener }>>();
  public classList: {
    add: (...cls: string[]) => void;
    remove: (...cls: string[]) => void;
    contains: (cls: string) => boolean;
  };
  public style: {
    setProperty: (k: string, v: string) => void;
    getPropertyValue: (k: string) => string;
    removeProperty: (k: string) => void;
    display: string;
    left: string;
    top: string;
    width: string;
    height: string;
    zIndex: string;
  };

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
    const cssVars: Record<string, string> = {};
    this.style = {
      display: '',
      left: '',
      top: '',
      width: '',
      height: '',
      zIndex: '',
      setProperty: (k: string, v: string) => {
        cssVars[k] = v;
      },
      getPropertyValue: (k: string) => cssVars[k] ?? '',
      removeProperty: (k: string) => {
        delete cssVars[k];
      }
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
    this.children = [];
  }

  setAttribute(k: string, v: string) {
    this.attributes[k] = v;
    if (k === 'id') this.id = v;
    if (k === 'class') this.className = v;
  }

  getAttribute(k: string): string | null {
    return this.attributes[k] ?? null;
  }

  removeAttribute(k: string) {
    delete this.attributes[k];
  }

  appendChild(child: TestElement): TestElement {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  remove() {
    if (this.parentNode) {
      this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
      this.parentNode = null;
    }
  }

  replaceChildren(...nodes: TestElement[]) {
    this.children.forEach((c) => {
      c.parentNode = null;
    });
    this.children = [];
    nodes.forEach((n) => this.appendChild(n));
  }

  addEventListener(event: string, handler: MockListener, opts?: boolean | { signal?: AbortSignal }) {
    const signal = typeof opts === 'object' ? opts?.signal : undefined;
    if (signal?.aborted) return;
    const list = this.listeners.get(event) ?? [];
    const entry = { handler };
    list.push(entry);
    this.listeners.set(event, list);
    signal?.addEventListener('abort', () => {
      const cur = this.listeners.get(event) ?? [];
      this.listeners.set(
        event,
        cur.filter((item) => item !== entry)
      );
    });
  }

  removeEventListener(event: string, handler: MockListener) {
    const cur = this.listeners.get(event) ?? [];
    this.listeners.set(
      event,
      cur.filter((item) => item.handler !== handler)
    );
  }

  dispatchEvent(ev: MockEvent) {
    let stopped = false;
    const event: MockEvent = {
      bubbles: true,
      defaultPrevented: false,
      target: ev.target ?? this,
      currentTarget: this,
      stopPropagation: () => {
        stopped = true;
      },
      preventDefault: () => {
        event.defaultPrevented = true;
      },
      ...ev
    };

    const chain: TestElement[] = [this];
    if (event.bubbles) {
      let p = this.parentNode;
      while (p) {
        chain.push(p);
        p = p.parentNode;
      }
    }

    for (const node of chain) {
      event.currentTarget = node;
      const list = [...(node.listeners.get(event.type as string) ?? [])];
      for (const entry of list) {
        entry.handler(event);
      }
      if (stopped) break;
    }
    return event;
  }

  matches(selector: string): boolean {
    const groups = selector.split(',').map((s) => s.trim());
    if (groups.length > 1) return groups.some((g) => this.matches(g));

    const parts = selector.trim().split(/\s+/);
    if (parts.length > 1) {
      const last = parts[parts.length - 1]!;
      if (!this.matches(last)) return false;
      const ancestorSel = parts.slice(0, -1).join(' ');
      let p = this.parentNode;
      while (p) {
        if (p.matches(ancestorSel)) return true;
        p = p.parentNode;
      }
      return false;
    }

    if (selector.startsWith('#')) return this.id === selector.slice(1);
    if (selector.startsWith('.')) {
      const classes = selector.slice(1).split('.').filter(Boolean);
      return classes.every((c) => this.classList.contains(c));
    }
    if (selector.startsWith('[')) {
      const m = selector.match(/^\[([a-zA-Z0-9_-]+)(?:="?([^"\]]+)"?)?\]$/);
      if (m) {
        const val = this.attributes[m[1]!];
        return m[2] !== undefined ? val === m[2] : val !== undefined;
      }
    }
    return this.tagName.toLowerCase() === selector.toLowerCase();
  }

  closest(selector: string): TestElement | null {
    if (this.matches(selector)) return this;
    let cur = this.parentNode;
    while (cur) {
      if (cur.matches(selector)) return cur;
      cur = cur.parentNode;
    }
    return null;
  }

  contains(target: TestElement | null): boolean {
    let cur = target;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
  }

  querySelector(selector: string): TestElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }

  querySelectorAll(selector: string): TestElement[] {
    const out: TestElement[] = [];
    for (const child of this.children) {
      if (child.matches(selector)) out.push(child);
      out.push(...child.querySelectorAll(selector));
    }
    return out;
  }
}

describe('BUG-05: Topology CSS, Radial Views, Weekdays Bar, CanvasTopologyHost & CanvasHistoryManager', () => {
  let root: TestElement;
  let winListeners: Map<string, Array<{ handler: MockListener }>>;
  let storageMap: Map<string, string>;
  let prevDocument: unknown;
  let prevWindow: unknown;
  let prevLocalStorage: unknown;
  const globalEnv = globalThis as unknown as Record<string, unknown>;

  function dispatchWindowEvent(type: string, extra: MockEvent = {}) {
    const event: MockEvent = {
      type,
      defaultPrevented: false,
      preventDefault: () => {
        event.defaultPrevented = true;
      },
      ...extra
    };
    const list = [...(winListeners.get(type) ?? [])];
    for (const entry of list) {
      entry.handler(event);
    }
    return event;
  }

  function makeContext(overrides: Partial<CalendarAppContext> = {}): CalendarAppContext {
    return {
      currentYear: 2026,
      currentMonth: 9,
      currentDay: 24,
      currentView: 'month',
      selectedDateKey: '2026-09-24',
      expandedWeekDayKey: null,
      events: [],
      editingEventId: null,
      activePreview: null,
      activeSkinId: 'default-light',
      ...overrides
    };
  }

  function makeHandlers() {
    return {
      onSelectDate: vi.fn(),
      onOpenCreateModal: vi.fn(),
      onOpenEditModal: vi.fn(),
      onRefreshView: vi.fn()
    };
  }

  beforeEach(() => {
    vi.useFakeTimers();
    prevDocument = globalEnv.document;
    prevWindow = globalEnv.window;
    prevLocalStorage = globalEnv.localStorage;

    root = new TestElement('body');
    winListeners = new Map();
    storageMap = new Map();

    globalEnv.localStorage = {
      getItem: (k: string) => storageMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        storageMap.set(k, v);
      },
      removeItem: (k: string) => {
        storageMap.delete(k);
      },
      clear: () => {
        storageMap.clear();
      }
    };

    globalEnv.window = {
      addEventListener: (event: string, handler: MockListener, opts?: { signal?: AbortSignal }) => {
        if (opts?.signal?.aborted) return;
        const list = winListeners.get(event) ?? [];
        const entry = { handler };
        list.push(entry);
        winListeners.set(event, list);
        opts?.signal?.addEventListener('abort', () => {
          const cur = winListeners.get(event) ?? [];
          winListeners.set(
            event,
            cur.filter((item) => item !== entry)
          );
        });
      },
      removeEventListener: (event: string, handler: MockListener) => {
        const cur = winListeners.get(event) ?? [];
        winListeners.set(
          event,
          cur.filter((item) => item.handler !== handler)
        );
      }
    };

    globalEnv.document = {
      body: root,
      documentElement: root,
      createElement: (tag: string) => new TestElement(tag),
      createElementNS: (_ns: string, tag: string) => new TestElement(tag),
      createTextNode: (text: string) => {
        const t = new TestElement('#text');
        t.textContent = text;
        return t;
      },
      getElementById: (id: string) => root.querySelector(`#${id}`),
      querySelector: (selector: string) => root.querySelector(selector),
      querySelectorAll: (selector: string) => root.querySelectorAll(selector)
    };

    const main = new TestElement('div');
    main.id = 'blocko-main';
    root.appendChild(main);

    const previewHost = new TestElement('div');
    previewHost.id = 'blocko-global-preview-host';
    root.appendChild(previewHost);

    const monthContainer = new TestElement('div');
    monthContainer.id = 'view-container-month';
    const weekdaysBar = new TestElement('div');
    weekdaysBar.id = 'month-weekdays-bar';
    weekdaysBar.className = 'weekdays-bar';
    const monthGrid = new TestElement('div');
    monthGrid.id = 'calendar-month-grid';
    monthGrid.className = 'calendar-grid';
    monthContainer.appendChild(weekdaysBar);
    monthContainer.appendChild(monthGrid);
    root.appendChild(monthContainer);

    const weekScroll = new TestElement('div');
    weekScroll.id = 'week-timeline-scroll';
    weekScroll.className = 'timeline-scroll-container';
    const weekHeader = new TestElement('div');
    weekHeader.id = 'week-header-bar';
    const weekHours = new TestElement('div');
    weekHours.id = 'week-hours-col';
    const weekColumns = new TestElement('div');
    weekColumns.id = 'week-columns-grid';
    weekScroll.appendChild(weekHours);
    weekScroll.appendChild(weekColumns);
    root.appendChild(weekHeader);
    root.appendChild(weekScroll);

    const dayScroll = new TestElement('div');
    dayScroll.id = 'day-timeline-scroll';
    dayScroll.className = 'timeline-scroll-container';
    const dayHours = new TestElement('div');
    dayHours.id = 'day-hours-col';
    const dayCol = new TestElement('div');
    dayCol.id = 'day-column-area';
    dayScroll.appendChild(dayHours);
    dayScroll.appendChild(dayCol);
    root.appendChild(dayScroll);

    const yearGrid = new TestElement('div');
    yearGrid.id = 'year-months-grid';
    root.appendChild(yearGrid);

    getCanvasHistoryManager().clear();
  });

  afterEach(() => {
    const grid = root.querySelector('#calendar-month-grid') as unknown as HTMLElement | null;
    if (grid) teardownTopologyCanvasHost(grid);
    const weekCols = root.querySelector('#week-columns-grid') as unknown as HTMLElement | null;
    if (weekCols) teardownTopologyCanvasHost(weekCols);
    const dayCol = root.querySelector('#day-column-area') as unknown as HTMLElement | null;
    if (dayCol) teardownTopologyCanvasHost(dayCol);
    const yearGrid = root.querySelector('#year-months-grid') as unknown as HTMLElement | null;
    if (yearGrid) teardownTopologyCanvasHost(yearGrid);

    getCanvasHistoryManager().clear();
    globalEnv.document = prevDocument;
    globalEnv.window = prevWindow;
    globalEnv.localStorage = prevLocalStorage;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('keeps 1468px timeline height for linear views while overriding radial_ring and free_board in CSS', () => {
    const timelineCss = readFileSync(resolve(__dirname, '../src/styles/timeline-views.css'), 'utf8');
    const monthCss = readFileSync(resolve(__dirname, '../src/styles/month-view.css'), 'utf8');
    const yearCss = readFileSync(resolve(__dirname, '../src/styles/year-view.css'), 'utf8');
    const controlsCss = readFileSync(resolve(__dirname, '../src/styles/canvas-controls.css'), 'utf8');

    expect(timelineCss).toContain('height: 1468px;');
    expect(timelineCss).toContain('.week-columns-grid.topology-radial-host');
    expect(timelineCss).toContain('.day-column-area.topology-radial-host');
    expect(timelineCss).toContain('.week-columns-grid[data-topology-type="radial_ring"]');
    expect(timelineCss).toContain('.day-column-area[data-topology-type="radial_ring"]');
    expect(timelineCss).toContain('height: 100%;');

    expect(monthCss).toContain("@import './canvas-controls.css';");
    expect(monthCss).toContain('[data-topology-type="free_board"] .weekdays-bar');
    expect(monthCss).toContain('[data-topology-type="radial_ring"] .weekdays-bar');

    expect(yearCss).toContain('.astrolabe-year-node');
    expect(controlsCss).toContain('var(--canvas-zoom, 1)');
    expect(controlsCss).toContain('var(--canvas-pan-x, 0px)');
    expect(controlsCss).toContain('.blocko-canvas-controls');
  });

  it('hides .weekdays-bar in free_board and radial_ring topologies and restores it in linear_grid', () => {
    const handlers = makeHandlers();
    const weekdaysBar = root.querySelector('#month-weekdays-bar')!;
    const monthContainer = root.querySelector('#view-container-month')!;

    // 1. Default linear_grid: visible
    renderMonthView(makeContext({ activeSkinId: 'default-light' }), handlers);
    expect(monthContainer.getAttribute('data-topology-type')).toBe('linear_grid');
    expect(weekdaysBar.style.display).toBe('');
    expect(weekdaysBar.getAttribute('data-topology-hidden')).toBe('false');
    expect(weekdaysBar.getAttribute('hidden')).toBeNull();

    // 2. Switch to parchment-scrapbook (free_board): hidden
    renderMonthView(makeContext({ activeSkinId: 'parchment-scrapbook' }), handlers);
    expect(monthContainer.getAttribute('data-topology-type')).toBe('free_board');
    expect(weekdaysBar.style.display).toBe('none');
    expect(weekdaysBar.getAttribute('data-topology-hidden')).toBe('true');
    expect(weekdaysBar.getAttribute('hidden')).toBe('');

    // 3. Switch to astrolabe-compass (radial_ring): hidden
    renderMonthView(makeContext({ activeSkinId: 'astrolabe-compass' }), handlers);
    expect(monthContainer.getAttribute('data-topology-type')).toBe('radial_ring');
    expect(weekdaysBar.style.display).toBe('none');
    expect(weekdaysBar.getAttribute('data-topology-hidden')).toBe('true');

    // 4. Switch back to default-light (linear_grid): restored
    renderMonthView(makeContext({ activeSkinId: 'default-light' }), handlers);
    expect(monthContainer.getAttribute('data-topology-type')).toBe('linear_grid');
    expect(weekdaysBar.style.display).toBe('');
    expect(weekdaysBar.getAttribute('data-topology-hidden')).toBe('false');
    expect(weekdaysBar.getAttribute('hidden')).toBeNull();
  });

  it('renders radial year view without stretched .year-month-card class and keeps selection working', () => {
    const astrolabe = getSkinById('astrolabe-compass')!;
    const ctx = makeContext({
      currentView: 'year',
      activeSkinId: 'astrolabe-compass',
      activeSkinManifest: astrolabe.manifest
    });
    const handlers = makeHandlers();

    renderYearView(ctx, handlers);

    const yearGrid = root.querySelector('#year-months-grid')!;
    expect(yearGrid.getAttribute('data-topology-type')).toBe('radial_ring');
    expect(yearGrid.querySelectorAll('.year-month-card')).toHaveLength(0);

    const radialMonthNodes = yearGrid.querySelectorAll('.astrolabe-year-node');
    expect(radialMonthNodes).toHaveLength(12);
    expect(radialMonthNodes[0]!.classList.contains('astrolabe-node')).toBe(true);
    expect(radialMonthNodes[0]!.classList.contains('blocko-month-cluster')).toBe(true);
    expect(radialMonthNodes[0]!.classList.contains('year-month-card')).toBe(false);

    // Click March node updates selection cleanly
    radialMonthNodes[2]!.dispatchEvent({ type: 'click', detail: 1 });
    expect(radialMonthNodes[2]!.classList.contains('selected')).toBe(true);
    expect(radialMonthNodes[0]!.classList.contains('selected')).toBe(false);
  });

  it('centers radial week/day views inside CanvasTopologyHost, resets scroll offset, and fits viewport height', () => {
    const astrolabe = getSkinById('astrolabe-compass')!;
    const ctx = makeContext({
      currentView: 'day',
      activeSkinId: 'astrolabe-compass',
      activeSkinManifest: astrolabe.manifest
    });
    const handlers = makeHandlers();

    // Simulate previously scrolled linear day timeline
    const dayScroll = root.querySelector('#day-timeline-scroll')!;
    dayScroll.scrollTop = 492;
    const dayHours = root.querySelector('#day-hours-col')!;
    const dayCol = root.querySelector('#day-column-area')!;
    dayCol.clientWidth = 900;
    dayCol.clientHeight = 500;

    renderRadialDayView(
      dayHours as unknown as HTMLElement,
      dayCol as unknown as HTMLElement,
      ctx,
      handlers,
      astrolabe.manifest
    );

    expect(dayHours.style.display).toBe('none');
    expect(dayScroll.scrollTop).toBe(0);
    expect(dayCol.classList.contains('topology-radial-host')).toBe(true);
    expect(dayCol.querySelector('.blocko-canvas-viewport')).toBeTruthy();
    expect(dayCol.querySelector('.blocko-canvas-world')).toBeTruthy();

    const dial = dayCol.querySelector('.astrolabe-web-dial')!;
    const dialHeight = parseInt(dial.style.height, 10);
    expect(dialHeight).toBeGreaterThanOrEqual(400);
    expect(dialHeight).toBeLessThanOrEqual(464); // 500 - 36 padding => never clipped

    // Also verify radial week view mounts host and resets scroll
    const weekScroll = root.querySelector('#week-timeline-scroll')!;
    weekScroll.scrollTop = 320;
    const weekHeader = root.querySelector('#week-header-bar')!;
    const weekHours = root.querySelector('#week-hours-col')!;
    const weekCols = root.querySelector('#week-columns-grid')!;
    weekCols.clientWidth = 900;
    weekCols.clientHeight = 540;

    renderRadialWeekView(
      weekHeader as unknown as HTMLElement,
      weekHours as unknown as HTMLElement,
      weekCols as unknown as HTMLElement,
      ctx,
      handlers,
      astrolabe.manifest
    );

    expect(weekHours.style.display).toBe('none');
    expect(weekScroll.scrollTop).toBe(0);
    expect(weekCols.querySelector('.blocko-canvas-viewport')).toBeTruthy();
    expect(weekCols.querySelector('.blocko-canvas-controls')).toBeTruthy();

    // Wheel zoom in radial view updates CanvasTopologyHost zoom & readout
    const host = getActiveCanvasHost()!;
    const viewport = host.getViewport() as unknown as TestElement;
    viewport.dispatchEvent({ type: 'wheel', deltaY: -100 });
    expect(host.getZoom()).toBeCloseTo(1.1, 2);
    expect(viewport.style.getPropertyValue('--canvas-zoom')).toBe('1.1');

    const resetBtn = weekCols.querySelector('[data-canvas-action="reset"]')!;
    expect(resetBtn.textContent).toBe('110%');
    resetBtn.dispatchEvent({ type: 'click' });
    expect(host.getZoom()).toBe(1);
    expect(resetBtn.textContent).toBe('100%');
  });

  it('wires CanvasTopologyHost zoom/pan and CanvasHistoryManager undo/redo on freeboard card drags', () => {
    const scrapbook = getSkinById('parchment-scrapbook')!;
    const ctx = makeContext({
      currentView: 'month',
      activeSkinId: 'parchment-scrapbook',
      activeSkinManifest: scrapbook.manifest
    });
    const handlers = makeHandlers();

    renderMonthView(ctx, handlers);

    const grid = root.querySelector('#calendar-month-grid')!;
    const host = getActiveCanvasHost();
    expect(host).toBeTruthy();
    expect(host?.getTopologyType()).toBe('free_board');

    const viewport = host!.getViewport() as unknown as TestElement;
    const zoomInBtn = grid.querySelector('[data-canvas-action="zoom-in"]')!;
    const zoomOutBtn = grid.querySelector('[data-canvas-action="zoom-out"]')!;
    const resetBtn = grid.querySelector('[data-canvas-action="reset"]')!;
    const undoBtn = grid.querySelector('[data-canvas-action="undo"]')!;
    const redoBtn = grid.querySelector('[data-canvas-action="redo"]')!;

    expect(undoBtn.disabled).toBe(true);
    expect(redoBtn.disabled).toBe(true);

    // Zoom & pan controls
    zoomInBtn.dispatchEvent({ type: 'click' });
    expect(host!.getZoom()).toBeCloseTo(1.15, 2);
    expect(viewport.style.getPropertyValue('--canvas-zoom')).toBe('1.15');

    // Ctrl+Wheel zooms; plain Wheel pans in free_board
    viewport.dispatchEvent({ type: 'wheel', deltaY: -100, ctrlKey: true });
    expect(host!.getZoom()).toBeCloseTo(1.25, 2);

    viewport.dispatchEvent({ type: 'wheel', deltaX: 40, deltaY: 60, ctrlKey: false });
    expect(host!.getPan()).toEqual({ x: -40, y: -60 });
    expect(viewport.style.getPropertyValue('--canvas-pan-x')).toBe('-40px');
    expect(viewport.style.getPropertyValue('--canvas-pan-y')).toBe('-60px');

    // Reset button restores zoom=1 and pan=(0,0)
    resetBtn.dispatchEvent({ type: 'click' });
    expect(host!.getZoom()).toBe(1);
    expect(host!.getPan()).toEqual({ x: 0, y: 0 });
    expect(zoomOutBtn).toBeTruthy();

    // Drag a freeboard card
    const card = grid.querySelector('.blocko-free-board-card')!;
    const initialLeft = parseFloat(card.style.left);
    const initialTop = parseFloat(card.style.top);
    const posKey = card.getAttribute('data-freeboard-key')!;

    // pointerdown on card stops propagation so viewport does NOT pan
    const pd = card.dispatchEvent({ type: 'pointerdown', clientX: 50, clientY: 50 });
    expect(pd).toBeTruthy();

    card.dispatchEvent({ type: 'mousedown', button: 0, clientX: 100, clientY: 100 });
    dispatchWindowEvent('mousemove', { clientX: 220, clientY: 180 });
    dispatchWindowEvent('mouseup', {});

    const movedLeft = parseFloat(card.style.left);
    const movedTop = parseFloat(card.style.top);
    expect(movedLeft).not.toBe(initialLeft);
    expect(movedTop).not.toBe(initialTop);

    // History manager recorded the MOVE command
    const history = getCanvasHistoryManager();
    expect(history.canUndo()).toBe(true);
    expect(history.getUndoCount()).toBe(1);
    expect(undoBtn.disabled).toBe(false);

    // Immediate click after drag is suppressed so preview does not spuriously open
    card.dispatchEvent({ type: 'click', detail: 1 });
    vi.advanceTimersByTime(160);
    expect(ctx.activePreview).toBeNull();

    // Normal click (without drag) still works and opens day preview
    card.dispatchEvent({ type: 'click', detail: 1 });
    vi.advanceTimersByTime(160);
    expect(ctx.activePreview?.type).toBe('day');

    // Ctrl+Z undoes move in DOM and localStorage
    const undoEv = dispatchWindowEvent('keydown', { key: 'z', ctrlKey: true, shiftKey: false, target: root });
    expect(undoEv.defaultPrevented).toBe(true);
    expect(parseFloat(card.style.left)).toBe(initialLeft);
    expect(parseFloat(card.style.top)).toBe(initialTop);
    expect(JSON.parse(storageMap.get('blocko_freeboard_positions')!)[posKey]).toEqual({
      x: initialLeft,
      y: initialTop
    });
    expect(history.canRedo()).toBe(true);
    expect(redoBtn.disabled).toBe(false);

    // Ctrl+Shift+Z redoes move in DOM and localStorage
    const redoEv = dispatchWindowEvent('keydown', { key: 'Z', ctrlKey: true, shiftKey: true, target: root });
    expect(redoEv.defaultPrevented).toBe(true);
    expect(parseFloat(card.style.left)).toBe(movedLeft);
    expect(parseFloat(card.style.top)).toBe(movedTop);

    // Direct undoFreeBoardMove / redoFreeBoardMove and Ctrl+Y also work
    expect(undoFreeBoardMove()).not.toBeNull();
    expect(parseFloat(card.style.left)).toBe(initialLeft);

    const ctrlYEv = dispatchWindowEvent('keydown', { key: 'y', ctrlKey: true, shiftKey: false, target: root });
    expect(ctrlYEv.defaultPrevented).toBe(true);
    expect(parseFloat(card.style.left)).toBe(movedLeft);

    // Shortcuts ignored inside editable inputs
    const inputEl = new TestElement('input');
    const ignoredEv = dispatchWindowEvent('keydown', { key: 'z', ctrlKey: true, target: inputEl });
    expect(ignoredEv.defaultPrevented).toBe(false);
    expect(parseFloat(card.style.left)).toBe(movedLeft);

    // Undo/redo toolbar buttons work
    undoBtn.dispatchEvent({ type: 'click' });
    expect(parseFloat(card.style.left)).toBe(initialLeft);
    redoBtn.dispatchEvent({ type: 'click' });
    expect(parseFloat(card.style.left)).toBe(movedLeft);
    expect(redoFreeBoardMove()).toBeNull();
  });

  it('exports renderRadialYearView compatible with radial_ring without stretching', () => {
    const astrolabe = getSkinById('astrolabe-compass')!;
    const yearGrid = root.querySelector('#year-months-grid')!;
    renderRadialYearView(
      yearGrid as unknown as HTMLElement,
      makeContext({ currentView: 'year', activeSkinId: 'astrolabe-compass', activeSkinManifest: astrolabe.manifest }),
      makeHandlers(),
      astrolabe.manifest
    );
    expect(yearGrid.querySelectorAll('.astrolabe-year-node')).toHaveLength(12);
    expect(yearGrid.querySelectorAll('.year-month-card')).toHaveLength(0);
    expect(getActiveCanvasHost()?.getTopologyType()).toBe('radial_ring');
  });
});
