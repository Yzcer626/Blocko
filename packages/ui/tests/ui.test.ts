import { describe, it, expect, vi } from 'vitest';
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
});
