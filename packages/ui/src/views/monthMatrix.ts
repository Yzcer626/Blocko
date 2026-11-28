import { getLunarDateInfo, getHolidayStatus } from '@blocko/core';
import type { LunarDateInfo, HolidayStatus } from '@blocko/core';

export interface MonthMatrixCell {
  year: number;
  month: number;
  day: number;
  dateKey: string; // YYYY-MM-DD
  isCurrentMonth: boolean;
  isToday: boolean;
  dayOfWeek: number; // 0=Sunday, 1=Monday, ...
  lunar: LunarDateInfo;
  holiday: HolidayStatus | null;
  displayLunarText: string; // 节气优先，其次初一显示“X月”，其余显示初几
}

export interface GenerateMonthMatrixOptions {
  startOnMonday?: boolean;
  referenceDate?: Date;
  dynamicRows?: boolean;
}

/**
 * Computes how many 7-day rows a generated month matrix spans (4, 5, or 6)
 */
export function calculateMonthRowCount(cells: readonly MonthMatrixCell[]): number {
  if (cells.length === 0) return 0;
  return Math.ceil(cells.length / 7);
}

/**
 * Generate 42-cell (6 rows x 7 cols) or dynamic 5/6-row calendar grid for a given year and month (1-12).
 * Aligns week starting on Monday (ISO 8601) or Sunday.
 */
export function generateMonthMatrix(
  year: number,
  month: number, // 1-12
  startOnMondayOrOptions: boolean | GenerateMonthMatrixOptions = true
): MonthMatrixCell[] {
  if (!Number.isInteger(year)) {
    throw new RangeError(`Invalid year: ${year}`);
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError(`Month must be an integer between 1 and 12, received ${month}`);
  }

  const options: GenerateMonthMatrixOptions =
    typeof startOnMondayOrOptions === 'boolean'
      ? { startOnMonday: startOnMondayOrOptions }
      : startOnMondayOrOptions;

  const startOnMonday = options.startOnMonday ?? true;
  const today = options.referenceDate ?? new Date();
  const dynamicRows = options.dynamicRows ?? false;

  const cells: MonthMatrixCell[] = [];
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  const firstDayOfMonth = new Date(year, month - 1, 1);
  const daysInCurrentMonth = new Date(year, month, 0).getDate();

  // Day of week: 0=Sun, 1=Mon, ..., 6=Sat
  let startDayOfWeek = firstDayOfMonth.getDay();
  if (startOnMonday) {
    // Convert 0 (Sun) -> 6, 1 (Mon) -> 0, etc.
    startDayOfWeek = (startDayOfWeek + 6) % 7;
  }

  // Preceding month filler
  const daysInPrevMonth = new Date(year, month - 1, 0).getDate();
  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;

  for (let i = startDayOfWeek - 1; i >= 0; i--) {
    const day = daysInPrevMonth - i;
    cells.push(createMatrixCell(prevYear, prevMonth, day, false, todayKey));
  }

  // Current month cells
  for (let d = 1; d <= daysInCurrentMonth; d++) {
    cells.push(createMatrixCell(year, month, d, true, todayKey));
  }

  // Succeeding month filler to complete either dynamic rows (CANVAS_ENGINE_SPEC.md §2.2) or 42 cells
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  const targetLength = dynamicRows
    ? Math.ceil(cells.length / 7) * 7
    : 42;

  let nextDay = 1;
  while (cells.length < targetLength) {
    cells.push(createMatrixCell(nextYear, nextMonth, nextDay, false, todayKey));
    nextDay++;
  }

  return cells;
}

function createMatrixCell(
  year: number,
  month: number,
  day: number,
  isCurrentMonth: boolean,
  todayKey: string
): MonthMatrixCell {
  const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const dayOfWeek = new Date(year, month - 1, day).getDay();
  const lunar = getLunarDateInfo(year, month, day);
  const holiday = getHolidayStatus(year, month, day);

  // Determine display text:
  // 1. Solar term takes highest priority on lunar display line
  // 2. 1st of lunar month shows "X月"
  // 3. Otherwise shows "初X" or "廿X"
  let displayLunarText = lunar.lunarDayChinese;
  if (lunar.solarTerm) {
    displayLunarText = lunar.solarTerm;
  } else if (lunar.lunarDay === 1) {
    displayLunarText = lunar.lunarMonthChinese;
  }

  return {
    year,
    month,
    day,
    dateKey,
    isCurrentMonth,
    isToday: dateKey === todayKey,
    dayOfWeek,
    lunar,
    holiday,
    displayLunarText
  };
}
