import { describe, it, expect, beforeEach } from 'vitest';
import {
  getLunarDateInfo,
  getHolidayStatus,
  applyHolidayOverridePatch,
  clearHolidayOverrides
} from '../src/calendar/lunar';
import { expandOccurrences, RRuleExpansionLimitError } from '../src/rrule/expander';
import {
  checkAABBCollision,
  calculateMagneticSnap,
  calculateFlowGridLayout
} from '../src/layout/geometry';
import type { CalendarEvent } from '../src/models/event';

describe('Core Engine - Module 2 Quality Gate Tests', () => {
  beforeEach(() => {
    clearHolidayOverrides();
  });

  describe('CP 2.2 历法与节气算法高精度验证', () => {
    it('农历编解码与闰月年份测试: 2023闰二月与2025闰六月', () => {
      // 2023年4月19日 为 农历闰二月廿九
      const info2023 = getLunarDateInfo(2023, 4, 19);
      expect(info2023.isLeapMonth).toBe(true);
      expect(info2023.lunarMonthChinese).toBe('闰二月');

      // 2025年8月22日 为 农历闰六月廿九
      const info2025 = getLunarDateInfo(2025, 8, 22);
      expect(info2025.isLeapMonth).toBe(true);
      expect(info2025.lunarMonthChinese).toBe('闰六月');
    });

    it('极端边界年份无溢出崩塌 (1900 与 2100)', () => {
      const edge1900 = getLunarDateInfo(1900, 1, 31);
      expect(edge1900.lunarYear).toBe(1900);

      const edge2100 = getLunarDateInfo(2100, 12, 1);
      expect(edge2100.lunarYear).toBe(2100);
    });

    it('干支纪年与天干地支推演 (2024甲辰, 2025乙巳, 2026丙午)', () => {
      const d2024 = getLunarDateInfo(2024, 6, 1);
      expect(d2024.yearGanZhi).toBe('甲辰');
      expect(d2024.yearShengXiao).toBe('龙');

      const d2025 = getLunarDateInfo(2025, 6, 1);
      expect(d2025.yearGanZhi).toBe('乙巳');
      expect(d2025.yearShengXiao).toBe('蛇');

      const d2026 = getLunarDateInfo(2026, 9, 22);
      expect(d2026.yearGanZhi).toBe('丙午');
      expect(d2026.yearShengXiao).toBe('马');
    });

    it('二十四节气与立春前后干支切换', () => {
      // 2026年立春在 2月4日
      const liChun = getLunarDateInfo(2026, 2, 4);
      expect(liChun.solarTerm).toBe('立春');
    });

    it('法定节假日与调休补丁动态热覆盖 (CP 2.2)', () => {
      // 动态打入补丁
      applyHolidayOverridePatch({
        '2026-10-01': { isHoliday: true, isWork: false, name: '国庆节' },
        '2026-10-10': { isHoliday: false, isWork: true, name: '国庆调休补班' }
      });

      const holiday = getHolidayStatus(2026, 10, 1);
      expect(holiday).not.toBeNull();
      expect(holiday?.isHoliday).toBe(true);
      expect(holiday?.isWork).toBe(false);
      expect(holiday?.name).toBe('国庆节');

      const workDay = getHolidayStatus(2026, 10, 10);
      expect(workDay).not.toBeNull();
      expect(workDay?.isHoliday).toBe(false);
      expect(workDay?.isWork).toBe(true);
      expect(workDay?.name).toBe('国庆调休补班');
    });
  });

  describe('CP 2.3 RFC 5545 RRULE 重复规则解析检查', () => {
    const baseEvent: CalendarEvent = {
      id: 'b1eebc99-9c0b-4ef8-bb6d-6bb9bd380a22',
      title: '周会',
      start_timestamp: new Date('2026-06-01T09:00:00Z').getTime(), // 2026-06-01 is Monday
      end_timestamp: new Date('2026-06-01T10:00:00Z').getTime(),
      is_all_day: false,
      category_id: 'meeting',
      status: 'CONFIRMED',
      reminders: [],
      created_at: 1774100000000,
      updated_at: 1774100000000,
      is_deleted: 0
    };

    it('FREQ=WEEKLY;BYDAY=MO,WE,FR 循环生成指定星期', () => {
      const recurringEvent: CalendarEvent = {
        ...baseEvent,
        rrule: 'FREQ=WEEKLY;BYDAY=MO,WE,FR'
      };

      // Query window: June 1 to June 7 (1 week)
      const windowStart = new Date('2026-06-01T00:00:00Z').getTime();
      const windowEnd = new Date('2026-06-07T23:59:59Z').getTime();

      const instances = expandOccurrences(recurringEvent, windowStart, windowEnd);
      expect(instances).toHaveLength(3); // Mon, Wed, Fri
    });

    it('COUNT=3 循环终止限制', () => {
      const recurringEvent: CalendarEvent = {
        ...baseEvent,
        rrule: 'FREQ=DAILY;COUNT=3'
      };

      const windowStart = new Date('2026-06-01T00:00:00Z').getTime();
      const windowEnd = new Date('2026-06-30T23:59:59Z').getTime();

      const instances = expandOccurrences(recurringEvent, windowStart, windowEnd);
      expect(instances).toHaveLength(3);
    });

    it('时间切片仅返回指定窗口内的实例', () => {
      const recurringEvent: CalendarEvent = {
        ...baseEvent,
        rrule: 'FREQ=DAILY'
      };

      // June 10 to June 12
      const windowStart = new Date('2026-06-10T00:00:00Z').getTime();
      const windowEnd = new Date('2026-06-12T23:59:59Z').getTime();

      const instances = expandOccurrences(recurringEvent, windowStart, windowEnd);
      expect(instances).toHaveLength(3); // 10, 11, 12
    });

    it('防死循环安全熔断 (超过500次抛出安全异常)', () => {
      const recurringEvent: CalendarEvent = {
        ...baseEvent,
        rrule: 'FREQ=HOURLY;INTERVAL=1' // 1 instance per hour -> > 500 instances in 1 month
      };

      const windowStart = new Date('2026-06-01T00:00:00Z').getTime();
      const windowEnd = new Date('2026-07-01T00:00:00Z').getTime(); // 720 hours

      expect(() =>
        expandOccurrences(recurringEvent, windowStart, windowEnd)
      ).toThrow(RRuleExpansionLimitError);
    });
  });

  describe('CP 2.4 双模排版与空间几何检查', () => {
    it('AABB 包围盒碰撞检测', () => {
      const boxA = { x: 10, y: 10, width: 50, height: 50 };
      const boxB = { x: 40, y: 40, width: 50, height: 50 }; // 重叠
      const boxC = { x: 100, y: 100, width: 20, height: 20 }; // 不重叠

      expect(checkAABBCollision(boxA, boxB)).toBe(true);
      expect(checkAABBCollision(boxA, boxC)).toBe(false);
    });

    it('8px 磁力吸附计算 (CP 2.4)', () => {
      const refBox = { x: 100, y: 100, width: 100, height: 100 };
      // 目标框距离 refBox 右边边缘 6px (100 + 100 + 6 = 206)
      const targetBoxWithinThreshold = { x: 206, y: 100, width: 50, height: 50 };
      const snapResult1 = calculateMagneticSnap(targetBoxWithinThreshold, [refBox], 8);
      expect(snapResult1.snappedX).toBe(true);
      expect(snapResult1.x).toBe(200); // 贴齐 refBox 右侧

      // 距离 12px (超出了 8px 阈值)
      const targetBoxFar = { x: 212, y: 100, width: 50, height: 50 };
      const snapResult2 = calculateMagneticSnap(targetBoxFar, [refBox], 8);
      expect(snapResult2.snappedX).toBe(false);
      expect(snapResult2.x).toBe(212); // 保持原状
    });

    it('48列流式网格自动换行排版折叠', () => {
      const items = [
        { id: '1', colSpan: 24 },
        { id: '2', colSpan: 24 }, // Row 0 is full (24+24=48)
        { id: '3', colSpan: 12 }  // Wraps to Row 1
      ];

      const placed = calculateFlowGridLayout(items, 48);
      expect(placed[0]).toEqual({ id: '1', column: 0, row: 0, colSpan: 24 });
      expect(placed[1]).toEqual({ id: '2', column: 24, row: 0, colSpan: 24 });
      expect(placed[2]).toEqual({ id: '3', column: 0, row: 1, colSpan: 12 });
    });
  });
});
