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
   * 角度转弧度 (以正上方 12 点钟方向为 0 度)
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
   * 生成 SVG 圆弧路径 (用于日视图 24 小时日程段和周天星轨弧段)
   */
  static describeArc(
    cx: number,
    cy: number,
    radius: number,
    startAngle: number,
    endAngle: number
  ): string {
    let delta = endAngle - startAngle;
    if (delta <= 0) delta += 360;
    if (delta >= 359.99) delta = 359.99;

    const start = this.polarToCartesian(cx, cy, radius, startAngle + delta);
    const end = this.polarToCartesian(cx, cy, radius, startAngle);
    const largeArcFlag = delta <= 180 ? '0' : '1';

    return [
      'M', start.x, start.y,
      'A', radius, radius, 0, largeArcFlag, 0, end.x, end.y
    ].join(' ');
  }

  /**
   * 日视图：24 小时映射为 360 度 (以时钟顺时针顺序排列，0:00 在最上方 0 度，12:00 在最下方 180 度)
   */
  static minuteToDayAngle(minute: number): number {
    const normalizedMin = ((minute % 1440) + 1440) % 1440;
    return (normalizedMin / 1440) * 360;
  }

  /**
   * 周视图：7 天等分为 7 个星曜象限 (各约 51.428 度)
   * 0 = 周一, 1 = 周二 ... 6 = 周日
   */
  static dayOfWeekToAngle(dayIndex: number): number {
    return (dayIndex % 7) * (360 / 7);
  }

  /**
   * 月视图：按当月天数 N (28 ~ 31) 均匀环形分布
   */
  static monthDayToAngle(day: number, totalDaysInMonth: number): number {
    const fraction = (day - 1) / Math.max(1, totalDaysInMonth);
    return fraction * 360;
  }

  /**
   * 年视图：12 个月份依十二辰排列 (各 30 度)
   */
  static monthToYearAngle(month: number): number {
    return ((month - 1) % 12) * 30;
  }
}
