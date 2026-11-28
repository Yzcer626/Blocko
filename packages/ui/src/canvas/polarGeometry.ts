/**
 * 极坐标几何计算引擎 (Polar Coordinate Geometry Engine)
 * 为 radial_ring 罗盘拓扑提供角度、半径与 SVG 圆弧路径映射计算
 */

export interface PolarPoint {
  x: number;
  y: number;
  angleDeg: number;
  radius: number;
}

export class PolarGeometryEngine {
  /**
   * 角度转弧度 (以正上方 12 点钟方向为 0 度，顺时针递增)
   */
  static degToRad(degrees: number): number {
    return ((degrees - 90) * Math.PI) / 180.0;
  }

  /**
   * 极坐标映射至笛卡尔坐标 (以 cx, cy 为原点，以正上方 12 点钟方向为 0 度)
   */
  static polarToCartesian(
    cx: number,
    cy: number,
    radius: number,
    angleInDegrees: number
  ): { x: number; y: number } {
    const angleInRadians = this.degToRad(angleInDegrees);
    return {
      x: cx + radius * Math.cos(angleInRadians),
      y: cy + radius * Math.sin(angleInRadians)
    };
  }

  /**
   * 生成顺时针 SVG 圆弧路径 (用于日视图 24 小时日程段和周天星轨弧段)
   * 若半径非正、参数非有限值或起止角度差为 0，则返回空字符串 ""。
   */
  static describeArc(
    cx: number,
    cy: number,
    radius: number,
    startAngle: number,
    endAngle: number
  ): string {
    if (
      !Number.isFinite(cx) ||
      !Number.isFinite(cy) ||
      !Number.isFinite(radius) ||
      !Number.isFinite(startAngle) ||
      !Number.isFinite(endAngle) ||
      radius <= 0
    ) {
      return '';
    }

    const rawDelta = endAngle - startAngle;
    if (Math.abs(rawDelta) < 1e-6) {
      return '';
    }

    let delta = ((rawDelta % 360) + 360) % 360;
    if (delta < 1e-6) {
      // Full 360-degree wrap (when rawDelta is a non-zero multiple of 360)
      delta = 359.99;
    } else if (delta >= 359.99) {
      delta = 359.99;
    }

    const start = this.polarToCartesian(cx, cy, radius, startAngle);
    const end = this.polarToCartesian(cx, cy, radius, startAngle + delta);
    const largeArcFlag = delta <= 180 ? '0' : '1';

    return [
      'M', start.x, start.y,
      'A', radius, radius, 0, largeArcFlag, 1, end.x, end.y
    ].join(' ');
  }

  /**
   * 日视图：24 小时映射为 360 度 (以时钟顺时针顺序排列，0:00 在最上方 0 度，12:00 在最下方 180 度)
   */
  static minuteToDayAngle(minute: number): number {
    if (!Number.isFinite(minute)) return 0;
    const normalizedMin = ((minute % 1440) + 1440) % 1440;
    return (normalizedMin / 1440) * 360;
  }

  /**
   * 周视图：7 天等分为 7 个星曜象限 (各约 51.428 度)
   * 支持任意整数索引（含负数自动归一化到 0~6）
   */
  static dayOfWeekToAngle(dayIndex: number): number {
    if (!Number.isFinite(dayIndex)) return 0;
    const normalized = ((Math.trunc(dayIndex) % 7) + 7) % 7;
    return normalized * (360 / 7);
  }

  /**
   * 月视图：按当月天数 N (28 ~ 31) 均匀环形分布
   */
  static monthDayToAngle(day: number, totalDaysInMonth: number): number {
    if (!Number.isFinite(day) || !Number.isFinite(totalDaysInMonth)) return 0;
    const safeTotal = Math.max(1, Math.trunc(totalDaysInMonth));
    const normalizedDay = (((Math.trunc(day) - 1) % safeTotal) + safeTotal) % safeTotal;
    return (normalizedDay / safeTotal) * 360;
  }

  /**
   * 年视图：12 个月份依十二辰排列 (1 月在 0 度，各占 30 度，支持越界与负数归一化)
   */
  static monthToYearAngle(month: number): number {
    if (!Number.isFinite(month)) return 0;
    const normalized = (((Math.trunc(month) - 1) % 12) + 12) % 12;
    return normalized * 30;
  }
}
