import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ThemeManager } from '../src/theme/themeManager';
import { generateMonthMatrix, calculateMonthRowCount } from '../src/views/monthMatrix';
import { generateYearData } from '../src/views/yearMatrix';
import { layoutOverlappingTimeline } from '../src/views/timelineLayout';
import { CanvasHistoryManager } from '../src/canvas/historyManager';
import { debounce, throttle } from '../src/components/debounce';
import type { CanvasBlock, EventSlice, SlotContext, TemporalEntity } from '@blocko/core';

class MockTextNode {
  public nodeType = 3;
  public textContent: string;
  public parentNode: MockNode | null = null;
  constructor(text: string) {
    this.textContent = text;
  }
}

class MockNode {
  public tagName: string;
  public className: string = '';
  public textContent: string = '';
  public attributes: Record<string, string> = {};
  public children: MockNode[] = [];
  public childNodes: Array<MockNode | MockTextNode> = [];
  public parentNode: MockNode | null = null;
  public listeners: Map<string, Array<(e: any) => void>> = new Map();
  public title: string = '';
  public style: {
    styles: Record<string, string>;
    setProperty: (k: string, v: string) => void;
    getPropertyValue: (k: string) => string;
    removeProperty: (k: string) => void;
  };

  private _innerHTML = '';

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

  get innerHTML(): string {
    return this._innerHTML;
  }

  set innerHTML(val: string) {
    this._innerHTML = val;
    if (val === '') {
      this.children = [];
      this.childNodes = [];
    }
  }

  get firstChild(): MockNode | MockTextNode | null {
    return this.childNodes[0] ?? null;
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
  appendChild<T extends MockNode | MockTextNode>(child: T): T {
    child.parentNode = this;
    this.childNodes.push(child);
    if (child instanceof MockNode) {
      this.children.push(child);
    }
    return child;
  }
  removeChild<T extends MockNode | MockTextNode>(child: T): T {
    this.childNodes = this.childNodes.filter(c => c !== child);
    this.children = this.children.filter(c => c !== child);
    child.parentNode = null;
    return child;
  }
  replaceChildren(...nodes: Array<MockNode | MockTextNode>) {
    this.children = [];
    this.childNodes = [];
    for (const n of nodes) this.appendChild(n);
  }
  addEventListener(event: string, handler: (e: any) => void) {
    const list = this.listeners.get(event) ?? [];
    list.push(handler);
    this.listeners.set(event, list);
  }
  removeEventListener(event: string, handler: (e: any) => void) {
    const list = this.listeners.get(event) ?? [];
    this.listeners.set(event, list.filter(h => h !== handler));
  }
  click() {
    const event = {
      type: 'click',
      target: this,
      stopPropagation: () => {
        event._stopped = true;
      },
      _stopped: false
    };
    const handlers = this.listeners.get('click') ?? [];
    for (const h of handlers) h(event);
  }

  private matchesSimple(selector: string): boolean {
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

  querySelector(selector: string): MockNode | null {
    const parts = selector.trim().split(/\s+/);
    if (parts.length > 1) {
      const first = this.querySelector(parts[0]!);
      return first ? first.querySelector(parts.slice(1).join(' ')) : null;
    }
    for (const child of this.children) {
      if (child.matchesSimple(selector)) return child;
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }

  querySelectorAll(selector: string): MockNode[] {
    const parts = selector.trim().split(/\s+/);
    if (parts.length > 1) {
      const firstMatches = this.querySelectorAll(parts[0]!);
      const rest = parts.slice(1).join(' ');
      const out: MockNode[] = [];
      for (const node of firstMatches) {
        out.push(...node.querySelectorAll(rest));
      }
      return out;
    }
    const results: MockNode[] = [];
    for (const child of this.children) {
      if (child.matchesSimple(selector)) results.push(child);
      results.push(...child.querySelectorAll(selector));
    }
    return results;
  }
}

function installMockDocument() {
  const prevDoc = (globalThis as any).document;
  (globalThis as any).document = {
    createElement: (tag: string) => new MockNode(tag),
    createElementNS: (_ns: string, tag: string) => new MockNode(tag),
    createTextNode: (text: string) => new MockTextNode(text)
  };
  return () => {
    (globalThis as any).document = prevDoc;
  };
}

describe('UI & Canvas Core - Module 4 Quality Gate Tests', () => {
  describe('CP 4.1 主题管理器与 Tokens', () => {
    it('明暗主题切换与监听器通知', () => {
      const tm = new ThemeManager('light');
      expect(tm.getAppliedTheme()).toBe('light');

      let notifiedTheme = '';
      tm.subscribe(theme => {
        notifiedTheme = theme;
      });

      tm.setMode('dark');
      expect(tm.getAppliedTheme()).toBe('dark');
      expect(notifiedTheme).toBe('dark');
      tm.dispose();
    });

    it('防抖函数与节流函数', () => {
      vi.useFakeTimers();
      const fn = vi.fn();
      const debouncedFn = debounce(fn, 500);

      debouncedFn();
      debouncedFn();
      debouncedFn();
      expect(fn).not.toHaveBeenCalled();

      vi.advanceTimersByTime(500);
      expect(fn).toHaveBeenCalledTimes(1);

      const throttledSpy = vi.fn();
      const throttledFn = throttle(throttledSpy, 200);
      throttledFn();
      throttledFn();
      vi.advanceTimersByTime(100);
      throttledFn();
      expect(throttledSpy).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(100);
      throttledFn();
      expect(throttledSpy).toHaveBeenCalledTimes(2);

      vi.useRealTimers();
    });
  });

  describe('CP 4.2 全周期日历视图矩阵', () => {
    it('月视图 42 格标准矩阵结构、动态 5/6 行计算与参数校验', () => {
      // 2026年9月: 30天, 9月1日为周二 -> 1 prev + 30 curr + 4 next = 35 cells (5 rows) in dynamicRows
      const matrix = generateMonthMatrix(2026, 9, {
        startOnMonday: true,
        referenceDate: new Date(2026, 8, 24)
      });
      expect(matrix).toHaveLength(42);
      expect(matrix.filter(c => c.isCurrentMonth)).toHaveLength(30);
      expect(matrix.find(c => c.dateKey === '2026-09-24')?.isToday).toBe(true);

      const dynamicSep = generateMonthMatrix(2026, 9, { startOnMonday: true, dynamicRows: true });
      expect(dynamicSep).toHaveLength(35);
      expect(calculateMonthRowCount(dynamicSep)).toBe(5);

      // 2026年11月 (Nov 1 is Sunday, Monday-based start = 6 prev fillers + 30 days = 36 -> 6 rows = 42 cells)
      const dynamicNov = generateMonthMatrix(2026, 11, { startOnMonday: true, dynamicRows: true });
      expect(dynamicNov).toHaveLength(42);
      expect(calculateMonthRowCount(dynamicNov)).toBe(6);

      expect(() => generateMonthMatrix(2026, 0)).toThrow(RangeError);
      expect(() => generateMonthMatrix(2026, 13)).toThrow(RangeError);
    });

    it('年视图生成器支持周起始日配置与 MonthClusterContext 聚合', () => {
      const entities: TemporalEntity[] = [
        {
          id: 'evt-y1',
          title: '九月复盘',
          start_at: Date.UTC(2026, 8, 10, 9, 0),
          end_at: Date.UTC(2026, 8, 10, 10, 0),
          status: 'completed'
        }
      ];
      const yearData = generateYearData(2026, {
        startOnMonday: false,
        entities,
        nowTimestamp: Date.UTC(2026, 8, 15)
      });
      expect(yearData.months).toHaveLength(12);
      expect(yearData.months[0]!.cells[0]!.dayOfWeek).toBe(0); // Sunday-based
      expect(yearData.months[8]!.cluster?.total_events).toBe(1);
      expect(yearData.months[8]!.cluster?.completion_rate).toBe(1);
    });

    it('周/日视图重叠日程自适应分栏算法（含零时长里程碑碰撞）', () => {
      const events = [
        { id: 'A', title: 'A', startMinute: 600, endMinute: 690 },
        { id: 'B', title: 'B', startMinute: 630, endMinute: 660 },
        { id: 'C', title: 'C', startMinute: 645, endMinute: 675 }
      ];

      const allocated = layoutOverlappingTimeline(events);
      expect(allocated).toHaveLength(3);
      for (const item of allocated) {
        expect(item.totalColumns).toBe(3);
      }
      expect(allocated.map(i => i.columnIndex).sort()).toEqual([0, 1, 2]);

      // Zero-duration events at identical minute must not collide in the same column
      const milestones = layoutOverlappingTimeline([
        { id: 'M1', title: 'M1', startMinute: 600, endMinute: 600 },
        { id: 'M2', title: 'M2', startMinute: 600, endMinute: 600 }
      ]);
      expect(milestones).toHaveLength(2);
      expect(milestones[0]!.totalColumns).toBe(2);
      expect(milestones[1]!.totalColumns).toBe(2);
      expect(milestones.map(m => m.columnIndex).sort()).toEqual([0, 1]);
    });
  });

  describe('CP 4.3 画布排版历史栈 (Undo / Redo)', () => {
    it('30 步历史记录、连续撤销与重做', () => {
      const history = new CanvasHistoryManager(30);
      const mockBlock: CanvasBlock = {
        id: 'blk-1',
        type: 'event_card',
        x: 100,
        y: 100,
        width: 200,
        height: 150,
        z_index: 1,
        flow_col_span: 12,
        content: {},
        created_at: 1000,
        updated_at: 1000,
        is_deleted: 0
      };

      for (let i = 1; i <= 5; i++) {
        history.push({
          type: 'MOVE',
          blockId: 'blk-1',
          before: { ...mockBlock, x: i * 10 },
          after: { ...mockBlock, x: (i + 1) * 10 },
          timestamp: Date.now()
        });
      }

      expect(history.getUndoCount()).toBe(5);
      expect(history.undo()?.after?.x).toBe(60);
      expect(history.undo()?.after?.x).toBe(50);
      expect(history.redo()?.after?.x).toBe(50);
    });
  });

  describe('CP 4.4 皮肤协议三级语义零件预览渲染与 XSS 防护', () => {
    let restoreDoc: () => void;

    beforeEach(() => {
      restoreDoc = installMockDocument();
    });

    afterEach(() => {
      restoreDoc();
    });

    it('renderSliceDOM / renderEventPreviewDOM / renderDayPreviewDOM 中和 XSS 注入且无 innerHTML 拼接', async () => {
      const {
        renderSliceDOM,
        renderSlotDOM,
        renderDayPreviewDOM,
        renderEventPreviewDOM,
        renderMonthClusterDOM
      } = await import('../src/canvas/topologyHost');

      const xssPayload = '<img src=x onerror=alert(1)>';
      const slice: EventSlice = {
        slice_id: 's-xss',
        entity: {
          id: 'e-xss',
          title: xssPayload,
          excerpt: '<script>evil()</script>',
          start_at: 0,
          end_at: 3600000,
          status: 'pending',
          tags: ['<svg onload=alert(1)>', 'work'],
          color: 'red; background: url(https://evil.com)',
          metadata: { rrule: '<b>DAILY</b>', notes: '<iframe src=x>' }
        },
        phase: 'single',
        is_main: true,
        progress: '1/1',
        geometry: {
          start_ratio: 0.375,
          duration_ratio: 0.04,
          time_text: '09:00 - 10:00',
          lane_index: 0,
          lane_total: 1
        },
        tense: 'now'
      };

      const sliceEl = renderSliceDOM(slice) as unknown as MockNode;
      expect(sliceEl.innerHTML).toBe('');
      expect(sliceEl.querySelector('.part-title')?.textContent).toBe(xssPayload);
      expect(sliceEl.style.getPropertyValue('--entity-color')).toBe(''); // unsafe color rejected

      const evPreview = renderEventPreviewDOM(slice) as unknown as MockNode;
      expect(evPreview.innerHTML).toBe('');
      expect(evPreview.className).toContain('part-preview-card');
      expect(evPreview.className).toContain('part-event-detail-preview');
      expect(evPreview.className).not.toContain('part-slot-preview');
      expect(evPreview.getAttribute('data-slice-id')).toBe('s-xss');
      expect(evPreview.querySelector('.preview-title')?.textContent).toBe(xssPayload);

      const slot: SlotContext = {
        slot_id: '2026-09-24',
        start_time: 0,
        end_time: 86400000,
        events: [slice],
        summary: { total: 1, pending: 1, has_urgent: false, is_today: true, count_load: 0.1, time_load: 0.1 }
      };
      const slotEl = renderSlotDOM(slot) as unknown as MockNode;
      expect(slotEl.getAttribute('data-slot-preview-active')).toBe('false');
      expect(slotEl.getAttribute('data-tense')).toBe('now');
      expect(slotEl.querySelector('.part-slot-preview')?.getAttribute('data-preview-level')).toBe('day');

      const onToggle = vi.fn();
      const dayEl = renderDayPreviewDOM(
        {
          slotId: '2026-09-24',
          dateKey: '2026-09-24',
          lunarText: '八月十四',
          ganZhiYear: '丙午年',
          shengXiao: '马',
          solarTerm: '秋分',
          events: [slice]
        },
        { onToggleStatus: onToggle }
      ) as unknown as MockNode;
      expect(dayEl.innerHTML).toBe('');
      expect(dayEl.querySelectorAll('.part-agenda-item .part-tag')).toHaveLength(2);
      const toggleBtn = dayEl.querySelector('.part-agenda-item .part-action-toggle') as MockNode;
      expect(toggleBtn).not.toBeNull();
      toggleBtn.click();
      expect(onToggle).toHaveBeenCalledWith(slice);

      const clusterEl = renderMonthClusterDOM({
        month_id: '2026-09',
        year: 2026,
        month: 9,
        total_events: 4,
        completed_events: 3,
        completion_rate: 0.75,
        events: [slice]
      }) as unknown as MockNode;
      expect(clusterEl.className).toBe('blocko-month-cluster');
      expect(clusterEl.getAttribute('data-month-preview-active')).toBe('false');
      expect(clusterEl.style.getPropertyValue('--month-completion-rate')).toBe('75%');
    });
  });
});
