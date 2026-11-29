import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PolarGeometryEngine } from '../src/canvas/polarGeometry';
import { CanvasTopologyHost } from '../src/canvas/topologyHost';
import type { MonthClusterContext, SkinManifest, SlotContext } from '@blocko/core';

class MockTextNode {
  public nodeType = 3;
  public textContent: string;
  public parentNode: MockElement | null = null;
  constructor(text: string) {
    this.textContent = text;
  }
}

class MockElement {
  public tagName: string;
  public className: string = '';
  public textContent: string = '';
  public attributes: Record<string, string> = {};
  public children: MockElement[] = [];
  public childNodes: Array<MockElement | MockTextNode> = [];
  public parentNode: MockElement | null = null;
  public listeners: Map<string, Array<{ handler: (e: any) => void; capture?: boolean }>> = new Map();
  public title: string = '';
  public rect = { left: 100, top: 200, width: 120, height: 48, right: 220, bottom: 248 };
  public style: {
    position?: string;
    left?: string;
    top?: string;
    width?: string;
    height?: string;
    zIndex?: string;
    transform?: string;
    styles: Record<string, string>;
    setProperty: (k: string, v: string) => void;
    getPropertyValue: (k: string) => string;
    removeProperty: (k: string) => void;
  };

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
    const styles: Record<string, string> = {};
    this.style = {
      styles,
      setProperty: (k: string, v: string) => {
        styles[k] = v;
      },
      getPropertyValue: (k: string) => styles[k] || '',
      removeProperty: (k: string) => {
        delete styles[k];
      }
    };
  }

  get firstChild(): MockElement | MockTextNode | null {
    return this.childNodes[0] ?? null;
  }

  getBoundingClientRect() {
    return this.rect;
  }

  setAttribute(k: string, v: string) {
    this.attributes[k] = v;
  }
  getAttribute(k: string) {
    return this.attributes[k] ?? null;
  }
  removeAttribute(k: string) {
    delete this.attributes[k];
  }
  appendChild<T extends MockElement | MockTextNode>(child: T): T {
    child.parentNode = this;
    this.childNodes.push(child);
    if (child instanceof MockElement) {
      this.children.push(child);
    }
    return child;
  }
  remove() {
    if (this.parentNode) {
      this.parentNode.children = this.parentNode.children.filter(c => c !== this);
      this.parentNode.childNodes = this.parentNode.childNodes.filter(c => c !== this);
      this.parentNode = null;
    }
  }
  replaceChildren(...nodes: Array<MockElement | MockTextNode>) {
    this.children = [];
    this.childNodes = [];
    for (const n of nodes) this.appendChild(n);
  }
  addEventListener(event: string, handler: (e: any) => void, opts?: boolean | { capture?: boolean; signal?: AbortSignal }) {
    const capture = typeof opts === 'boolean' ? opts : opts?.capture;
    const signal = typeof opts === 'object' ? opts?.signal : undefined;
    const list = this.listeners.get(event) ?? [];
    const entry = { handler, ...(capture !== undefined ? { capture } : {}) };
    list.push(entry);
    this.listeners.set(event, list);
    signal?.addEventListener('abort', () => {
      const curr = this.listeners.get(event) ?? [];
      this.listeners.set(event, curr.filter(item => item !== entry));
    });
  }
  dispatch(eventName: string, extra: Record<string, any> = {}) {
    let stopped = false;
    const eventObj = {
      type: eventName,
      target: this,
      stopPropagation: () => {
        stopped = true;
      },
      ...extra
    };
    const chain: MockElement[] = [this];
    let cur: MockElement | null = this.parentNode;
    while (cur) {
      chain.push(cur);
      cur = cur.parentNode;
    }
    for (const node of chain) {
      const list = node.listeners.get(eventName) ?? [];
      for (const entry of list) {
        entry.handler(eventObj);
      }
      if (stopped) break;
    }
  }
  matchesSelector(selector: string): boolean {
    const parts = selector.split(',').map(s => s.trim());
    if (parts.length > 1) {
      return parts.some(p => this.matchesSelector(p));
    }
    if (selector.startsWith('.')) {
      const classes = selector.slice(1).split('.').filter(Boolean);
      const nodeClasses = this.className.split(/\s+/).filter(Boolean);
      return classes.every(c => nodeClasses.includes(c));
    }
    if (selector.startsWith('[')) {
      const attrMatch = selector.match(/\[([a-zA-Z0-9_-]+)(?:="?([^"\]]+)"?)?\]/);
      if (attrMatch) {
        const val = this.attributes[attrMatch[1]!];
        return attrMatch[2] !== undefined ? val === attrMatch[2] : val !== undefined;
      }
    }
    return this.tagName.toLowerCase() === selector.toLowerCase();
  }
  closest(selector: string): MockElement | null {
    if (this.matchesSelector(selector)) return this;
    let cur: MockElement | null = this.parentNode;
    while (cur) {
      if (cur.matchesSelector(selector)) return cur;
      cur = cur.parentNode;
    }
    return null;
  }
  querySelector(selector: string): MockElement | null {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  querySelectorAll(selector: string): MockElement[] {
    const out: MockElement[] = [];
    for (const child of this.children) {
      if (child.matchesSelector(selector)) out.push(child);
      out.push(...child.querySelectorAll(selector));
    }
    return out;
  }
}

function makeSampleSlots(): SlotContext[] {
  return [
    {
      slot_id: '2026-09-24',
      start_time: 1000,
      end_time: 2000,
      summary: { total: 1, pending: 1, has_urgent: true, is_today: true, count_load: 0.2, time_load: 0.5 },
      events: [
        {
          slice_id: 's1',
          entity: {
            id: 'e1',
            title: '架构评审',
            start_at: 1100,
            end_at: 1500,
            status: 'pending',
            priority: 3
          },
          phase: 'single',
          is_main: true,
          progress: '1/1',
          geometry: {
            start_ratio: 0.25,
            duration_ratio: 0.25,
            time_text: '09:00 - 10:00',
            lane_index: 0,
            lane_total: 1
          },
          tense: 'now'
        }
      ]
    },
    {
      slot_id: '2026-09-25',
      start_time: 2000,
      end_time: 3000,
      summary: { total: 0, pending: 0, has_urgent: false, is_today: false, count_load: 0, time_load: 0 },
      events: []
    }
  ];
}

function makeManifest(topology: 'linear_grid' | 'radial_ring' | 'free_board'): SkinManifest {
  return {
    id: `test-${topology}`,
    name: 'Test Skin',
    version: '1.0.0',
    author: 'Test',
    minAppVersion: '1.0.0',
    tokens: {},
    navigation: {
      default_view: 'month',
      supported_views: ['day', 'week', 'month', 'year']
    },
    views: {
      month: {
        topology: { type: topology, radius_px: 200, center_offset: [20, 10] },
        viewport: {
          pannable: true,
          pan_bounds: { min_x: -100, max_x: 100, min_y: -100, max_y: 100, damping: 0.25 },
          zoomable: true,
          zoom_range: [0.5, 2.0]
        },
        navigation_jump: { trigger: 'dblclick', target_view: 'day', enabled: true },
        preview: {
          layout_archetype: 'linear_flow',
          interactive_preview: {
            trigger: 'click',
            anchor_mode: 'slice_relative',
            teleport: true,
            toggle_on_reclick: true,
            offset: [8, 12]
          },
          event_preview: {
            trigger: 'click',
            anchor_mode: 'slice_relative',
            teleport: true,
            toggle_on_reclick: true,
            offset: [8, 12]
          },
          day_preview: {
            trigger: 'click',
            anchor_mode: 'drawer_side',
            teleport: true,
            toggle_on_reclick: true
          }
        }
      },
      year: {
        topology: { type: topology, radius_px: 240, center_offset: [0, 0] },
        viewport: { pannable: false, pan_bounds: 'unlimited', zoomable: false },
        preview: {
          layout_archetype: 'linear_flow',
          interactive_preview: {
            trigger: 'click',
            anchor_mode: 'viewport_modal',
            teleport: true,
            toggle_on_reclick: true
          },
          month_preview: {
            trigger: 'click',
            anchor_mode: 'viewport_modal',
            teleport: true,
            toggle_on_reclick: true
          }
        }
      }
    }
  };
}

describe('PolarGeometryEngine & CanvasTopologyHost (Topologies, Teleport, PreviewStateMachine)', () => {
  let prevDoc: any;

  beforeEach(() => {
    prevDoc = (globalThis as any).document;
    (globalThis as any).document = {
      createElement: (tag: string) => new MockElement(tag),
      createElementNS: (_ns: string, tag: string) => new MockElement(tag),
      createTextNode: (text: string) => new MockTextNode(text)
    };
  });

  afterEach(() => {
    (globalThis as any).document = prevDoc;
    vi.useRealTimers();
  });

  it('PolarGeometryEngine handles 0-delta arcs, invalid radii, clockwise direction, and negative modulo', () => {
    expect(PolarGeometryEngine.describeArc(100, 100, 50, 90, 90)).toBe('');
    expect(PolarGeometryEngine.describeArc(100, 100, 0, 0, 90)).toBe('');
    expect(PolarGeometryEngine.describeArc(100, 100, -10, 0, 90)).toBe('');
    expect(PolarGeometryEngine.describeArc(100, 100, NaN, 0, 90)).toBe('');

    const arc = PolarGeometryEngine.describeArc(100, 100, 50, 0, 90);
    expect(arc).toContain('M 100 50');
    expect(arc).toContain('A 50 50 0 0 1');

    expect(PolarGeometryEngine.dayOfWeekToAngle(-1)).toBeCloseTo(6 * (360 / 7), 4);
    expect(PolarGeometryEngine.monthToYearAngle(0)).toBe(330); // wraps to 12th month
    expect(PolarGeometryEngine.monthToYearAngle(1)).toBe(0);
  });

  it('rejects unknown topology modes', () => {
    const container = new MockElement('div') as unknown as HTMLElement;
    const badManifest = makeManifest('linear_grid');
    (badManifest.views!.month!.topology as any).type = 'custom_js_grid';

    expect(
      () =>
        new CanvasTopologyHost({
          container,
          dispatcher: vi.fn(),
          manifest: badManifest,
          viewId: 'month'
        })
    ).toThrow(/非法画布拓扑模式/);
  });

  it('supports linear_grid PreviewStateMachine, scoped teleport host, anchor vars, Escape & actions', () => {
    vi.useFakeTimers();
    const c1 = new MockElement('div') as unknown as HTMLElement;
    const c2 = new MockElement('div') as unknown as HTMLElement;
    const dispatcher = vi.fn();
    const onNav = vi.fn();

    const host1 = new CanvasTopologyHost({
      container: c1,
      dispatcher,
      manifest: makeManifest('linear_grid'),
      viewId: 'month',
      onNavigateView: onNav,
      previewMachineOptions: { openDurationMs: 10, closeDurationMs: 200, reclickDebounceMs: 150 }
    });
    const host2 = new CanvasTopologyHost({
      container: c2,
      dispatcher: vi.fn(),
      manifest: makeManifest('linear_grid'),
      viewId: 'month'
    });

    // Scoped teleport hosts are isolated per viewport instance
    expect(host1.getTeleportHost()).not.toBe(host2.getTeleportHost());

    host1.mountSlots(makeSampleSlots());
    expect((host1.getWorld() as unknown as MockElement).style.getPropertyValue('--month-rows')).toBe('1');

    const sliceEl = (host1.getWorld() as unknown as MockElement).querySelector('.blocko-slice')!;
    sliceEl.dispatch('click');

    const tp = host1.getTeleportHost() as unknown as MockElement;
    expect(tp.getAttribute('data-preview-level')).toBe('event');
    expect(tp.getAttribute('data-preview-state')).toBe('opening');
    expect(tp.getAttribute('data-anchor-mode')).toBe('slice_relative');
    expect(tp.getAttribute('data-anchor-placement')).toBe('bottom-right');
    expect(tp.style.getPropertyValue('--anchor-x')).toBe('8px');
    expect(tp.style.getPropertyValue('--anchor-y')).toBe('12px');
    expect(tp.style.getPropertyValue('--anchor-width')).toBe('120px');
    expect(tp.style.getPropertyValue('--anchor-height')).toBe('48px');
    expect(tp.children).toHaveLength(1);

    vi.advanceTimersByTime(10);
    expect(tp.getAttribute('data-preview-state')).toBe('active');

    // Delegated postpone action inside teleported preview works
    const postponeBtn = tp.querySelector('[data-action="postpone"]')!;
    postponeBtn.dispatch('click');
    expect(dispatcher).toHaveBeenCalledWith({ type: 'POSTPONE', id: 'e1', minutes: 15 });

    // Escape triggers closing state while keeping DOM mounted until animationend
    (host1.getViewport() as unknown as MockElement).dispatch('keydown', { key: 'Escape' });
    expect(tp.getAttribute('data-preview-state')).toBe('closing');
    expect(tp.children).toHaveLength(1);

    tp.dispatch('animationend');
    expect(tp.getAttribute('data-preview-state')).toBe('closed');
    expect(tp.children).toHaveLength(0);

    // Double-click triggers navigation_jump
    const slotEl = (host1.getWorld() as unknown as MockElement).querySelector('.blocko-slot')!;
    slotEl.dispatch('dblclick');
    expect(onNav).toHaveBeenCalledWith('day', { dateKey: '2026-09-24' });

    host1.destroy();
    host2.destroy();
    expect((c1 as unknown as MockElement).children).toHaveLength(0);
  });

  it('supports radial_ring slot & month cluster polar positioning', () => {
    const container = new MockElement('div') as unknown as HTMLElement;
    const host = new CanvasTopologyHost({
      container,
      dispatcher: vi.fn(),
      manifest: makeManifest('radial_ring'),
      viewId: 'month'
    });

    host.mountSlots(makeSampleSlots());
    const slots = (host.getWorld() as unknown as MockElement).querySelectorAll('.blocko-slot');
    expect(slots).toHaveLength(2);
    expect(slots[0]!.style.getPropertyValue('--polar-angle')).toBe('0deg');
    expect(slots[0]!.style.getPropertyValue('--polar-radius')).toBe('200px');
    expect(slots[1]!.style.getPropertyValue('--polar-angle')).toBe('180deg');

    host.setView('year');
    const clusters: MonthClusterContext[] = [
      { month_id: '2026-01', year: 2026, month: 1, total_events: 2, completed_events: 1, completion_rate: 0.5, events: [] },
      { month_id: '2026-04', year: 2026, month: 4, total_events: 0, completed_events: 0, completion_rate: 0, events: [] }
    ];
    host.mountMonthClusters(clusters);
    const clusterNodes = (host.getWorld() as unknown as MockElement).querySelectorAll('.blocko-month-cluster');
    expect(clusterNodes[0]!.style.getPropertyValue('--polar-angle')).toBe('0deg');
    expect(clusterNodes[1]!.style.getPropertyValue('--polar-angle')).toBe('90deg');

    host.destroy();
  });

  it('supports free_board magnetic snap, AABB collision rejection, undo history, and pan/zoom bounds', () => {
    const container = new MockElement('div') as unknown as HTMLElement;
    const host = new CanvasTopologyHost({
      container,
      dispatcher: vi.fn(),
      manifest: makeManifest('free_board'),
      viewId: 'month'
    });

    host.mountFreeBoardItems([
      { id: 'card-a', box: { x: 100, y: 100, width: 100, height: 80 }, zIndex: 1 },
      { id: 'card-b', box: { x: 300, y: 100, width: 100, height: 80 }, zIndex: 2 }
    ]);

    // Move card-b right next to card-a within 8px snap threshold -> snaps cleanly to x=200
    const snapped = host.moveFreeBoardItem('card-b', 204, 103);
    expect(snapped).toEqual({ x: 200, y: 100, width: 100, height: 80 });
    expect(host.getHistoryManager().getUndoCount()).toBe(1);

    // Move overlapping card-a -> rejected by AABB check
    const colliding = host.moveFreeBoardItem('card-b', 120, 110);
    expect(colliding).toBeNull();

    // Pan bounds clamping & damping, zoom clamping
    const damped = host.panBy(200, 0, false);
    expect(damped.x).toBe(125); // 100 + (200 - 100) * 0.25
    const restituted = host.panBy(0, 0, true);
    expect(restituted.x).toBe(100);

    expect(host.setZoom(5)).toBe(2.0);
    expect(host.setZoom(0.1)).toBe(0.5);
    expect(host.getZoom()).toBe(0.5);
    expect(host.zoomBy(0.25)).toBe(0.75);
    expect(host.getPan()).toEqual({ x: 100, y: 0 });

    const reset = host.resetViewport();
    expect(reset).toEqual({ zoom: 1, x: 0, y: 0 });
    expect(host.getZoom()).toBe(1);
    expect(host.getPan()).toEqual({ x: 0, y: 0 });

    host.destroy();
  });
});
