import { describe, it, expect, vi, beforeAll } from 'vitest';
import { ThemeManager } from '../src/theme/themeManager';
import { generateMonthMatrix } from '../src/views/monthMatrix';
import { layoutOverlappingTimeline } from '../src/views/timelineLayout';
import { CanvasHistoryManager } from '../src/canvas/historyManager';
import { debounce } from '../src/components/debounce';
import type { CanvasBlock } from '@blocko/core';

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
    });

    it('防抖函数 (500ms 内多次触发仅执行 1 次)', () => {
      vi.useFakeTimers();
      const fn = vi.fn();
      const debouncedFn = debounce(fn, 500);

      debouncedFn();
      debouncedFn();
      debouncedFn();
      debouncedFn();
      debouncedFn();

      expect(fn).not.toHaveBeenCalled();

      vi.advanceTimersByTime(500);
      expect(fn).toHaveBeenCalledTimes(1);
      vi.useRealTimers();
    });
  });

  describe('CP 4.2 全周期日历视图矩阵', () => {
    it('月视图 42 格标准矩阵结构与首末填充', () => {
      // 2026年9月: 30天, 9月1日为周二
      const matrix = generateMonthMatrix(2026, 9, true); // Monday-based
      expect(matrix).toHaveLength(42);

      // Current month count should be 30
      const currentMonthDays = matrix.filter(c => c.isCurrentMonth);
      expect(currentMonthDays).toHaveLength(30);

      // Check first cell (Aug 31 Monday preceding filler)
      expect(matrix[0]?.year).toBe(2026);
      expect(matrix[0]?.month).toBe(8);
      expect(matrix[0]?.day).toBe(31);
      expect(matrix[0]?.isCurrentMonth).toBe(false);

      // Check 2026-09-01 (Tuesday)
      expect(matrix[1]?.day).toBe(1);
      expect(matrix[1]?.isCurrentMonth).toBe(true);

      // Check lunar info integration
      expect(matrix[1]?.lunar.yearGanZhi).toBe('丙午');
      expect(matrix[1]?.displayLunarText).toBeDefined();
    });

    it('周/日视图重叠日程自适应分栏算法', () => {
      // 3 overlapping events:
      // Event A: 10:00 - 11:30 (600 - 690)
      // Event B: 10:30 - 11:00 (630 - 660)
      // Event C: 10:45 - 11:15 (645 - 675)
      const events = [
        { id: 'A', title: 'A', startMinute: 600, endMinute: 690 },
        { id: 'B', title: 'B', startMinute: 630, endMinute: 660 },
        { id: 'C', title: 'C', startMinute: 645, endMinute: 675 }
      ];

      const allocated = layoutOverlappingTimeline(events);
      expect(allocated).toHaveLength(3);

      // Total columns must be 3 because all 3 overlap at 10:45
      for (const item of allocated) {
        expect(item.totalColumns).toBe(3);
      }

      // Column indices should be distinct (0, 1, 2)
      const colIndices = allocated.map(i => i.columnIndex).sort();
      expect(colIndices).toEqual([0, 1, 2]);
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

      // Push 5 actions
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
      expect(history.canUndo()).toBe(true);
      expect(history.canRedo()).toBe(false);

      // Undo 2 steps
      const u1 = history.undo();
      expect(u1?.after?.x).toBe(60);
      const u2 = history.undo();
      expect(u2?.after?.x).toBe(50);

      expect(history.getUndoCount()).toBe(3);
      expect(history.getRedoCount()).toBe(2);
      expect(history.canRedo()).toBe(true);

      // Redo 1 step
      const r1 = history.redo();
      expect(r1?.after?.x).toBe(50);
      expect(history.getUndoCount()).toBe(4);
      expect(history.getRedoCount()).toBe(1);
    });
  });

  describe('CP 4.4 皮肤协议三级语义零件预览渲染 (Tiered Preview Architecture)', () => {
    beforeAll(() => {
      if (typeof globalThis.document === 'undefined') {
        class MockNode {
          public tagName: string;
          public className: string = '';
          public textContent: string = '';
          public innerHTML: string = '';
          public attributes: Record<string, string> = {};
          public children: MockNode[] = [];
          public style: {
            setProperty: (k: string, v: string) => void;
            getPropertyValue: (k: string) => string;
          };

          constructor(tag: string) {
            this.tagName = tag.toUpperCase();
            const styles: Record<string, string> = {};
            this.style = {
              setProperty: (k: string, v: string) => { styles[k] = v; },
              getPropertyValue: (k: string) => styles[k] || ''
            };
          }

          setAttribute(k: string, v: string) { this.attributes[k] = v; }
          getAttribute(k: string) { return this.attributes[k] ?? null; }
          appendChild(child: MockNode) { this.children.push(child); return child; }
          addEventListener(_event: string, _handler: (e: any) => void) {}
          removeEventListener(_event: string, _handler: (e: any) => void) {}

          querySelector(selector: string): MockNode | null {
            const match = (node: MockNode): boolean => {
              if (selector.startsWith('.')) {
                const cls = selector.slice(1).split('.')[0]!;
                return node.className.split(' ').includes(cls);
              }
              if (selector.startsWith('[')) {
                const attrMatch = selector.match(/\[([a-zA-Z0-9_-]+)="?([^"\]]+)"?\]/);
                if (attrMatch) {
                  return node.attributes[attrMatch[1]!] === attrMatch[2]!;
                }
              }
              return node.tagName.toLowerCase() === selector.toLowerCase();
            };

            const search = (node: MockNode): MockNode | null => {
              for (const child of node.children) {
                if (match(child)) return child;
                const found = search(child);
                if (found) return found;
              }
              return null;
            };

            // Compound selectors like '.part-agenda-item .part-title'
            const parts = selector.split(/\s+/);
            if (parts.length > 1) {
              const first = this.querySelector(parts[0]!);
              return first ? first.querySelector(parts.slice(1).join(' ')) : null;
            }

            return search(this);
          }
        }

        (globalThis as any).document = {
          createElement: (tag: string) => new MockNode(tag)
        };
      }
    });

    it('日级与日程列表预览正确渲染原子语义零件', async () => {
      const { renderDayPreviewDOM } = await import('../src/canvas/topologyHost');
      const el = renderDayPreviewDOM({
        slotId: '2026-09-24',
        dateKey: '2026-09-24',
        lunarText: '八月十四',
        ganZhiYear: '丙午年',
        shengXiao: '马',
        solarTerm: '秋分',
        holidayText: '无特殊法定节假日',
        events: [
          {
            slice_id: 's1',
            entity: {
              id: 'e1',
              title: '24日日程1',
              start_at: 0,
              end_at: 3600000,
              status: 'pending',
              tags: ['工作']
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
          }
        ]
      });

      expect(el.className).toBe('part-slot-preview');
      expect(el.getAttribute('data-preview-level')).toBe('day');
      expect(el.getAttribute('data-slot-id')).toBe('2026-09-24');
      expect(el.getAttribute('data-preview-active')).toBe('true');

      // Verify semantic parts
      expect(el.querySelector('.part-day-date')?.textContent).toBe('2026-09-24');
      expect(el.querySelector('.part-day-lunar')?.textContent).toContain('八月十四');
      expect(el.querySelector('.part-day-ganzhi')?.textContent).toContain('丙午年');
      expect(el.querySelector('.part-day-solarterm')?.textContent).toContain('秋分');
      expect(el.querySelector('.part-agenda-item .part-title')?.textContent).toBe('24日日程1');
      expect(el.querySelector('.part-agenda-item .part-time')?.textContent).toBe('09:00 - 10:00');
    });

    it('年视图中月度日程列表预览正确渲染原子语义零件与完成度变量', async () => {
      const { renderMonthPreviewDOM } = await import('../src/canvas/topologyHost');
      const el = renderMonthPreviewDOM({
        monthId: '2026-09',
        year: 2026,
        month: 9,
        totalEvents: 4,
        completedEvents: 3,
        events: [
          {
            slice_id: 's1',
            entity: {
              id: 'e1',
              title: '月度评审',
              start_at: 0,
              end_at: 3600000,
              status: 'completed'
            },
            phase: 'single',
            is_main: true,
            progress: '1/1',
            geometry: {
              start_ratio: 0,
              duration_ratio: 0.1,
              time_text: '09:00 - 10:00',
              lane_index: 0,
              lane_total: 1
            },
            tense: 'past'
          }
        ]
      });

      expect(el.className).toBe('part-month-preview');
      expect(el.getAttribute('data-preview-level')).toBe('month');
      expect(el.getAttribute('data-month-id')).toBe('2026-09');
      expect(el.querySelector('.part-month-title')?.textContent).toBe('2026年9月');
      const stats = el.querySelector('.part-month-stats') as HTMLElement;
      expect(stats.style.getPropertyValue('--month-completion-rate')).toBe('75%');
      expect(el.querySelector('.part-month-agenda-item .part-title')?.textContent).toBe('月度评审');
    });
  });
});

