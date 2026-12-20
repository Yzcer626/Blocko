/**
 * Year View Matrix Generator
 * Generates 12 months with day density, lunar info, and optional MonthClusterContext aggregation
 */
import { buildMonthCluster } from '@blocko/core';
import type { MonthClusterContext, TemporalEntity } from '@blocko/core';
import { generateMonthMatrix, MonthMatrixCell } from './monthMatrix';

/** Keep each mini calendar to one Tab stop; arrows move between its date buttons. */
export function enableMiniMonthKeyboard(grid: HTMLElement, initialIndex: number): void {
  const days = Array.from(grid.children) as HTMLButtonElement[];
  days.forEach((day, i) => { day.tabIndex = i === initialIndex ? 0 : -1; });
  grid.addEventListener('focusin', (event) => {
    days.forEach((day) => { day.tabIndex = day === event.target ? 0 : -1; });
  });
  grid.addEventListener('keydown', (event) => {
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const index = days.indexOf(event.target as HTMLButtonElement);
    const offset = offsets[event.key];
    if (index < 0 || !offset) return;
    event.preventDefault();
    days[index + offset]?.focus();
  });
}

export interface YearMonthSummary {
  year: number;
  month: number;
  cells: MonthMatrixCell[];
  cluster?: MonthClusterContext;
}

export interface YearViewData {
  year: number;
  months: YearMonthSummary[];
}

export interface GenerateYearDataOptions {
  startOnMonday?: boolean;
  referenceDate?: Date;
  dynamicRows?: boolean;
  entities?: TemporalEntity[];
  nowTimestamp?: number;
}

export function generateYearData(year: number, options?: GenerateYearDataOptions): YearViewData {
  const startOnMonday = options?.startOnMonday ?? true;
  const months: YearMonthSummary[] = [];
  for (let m = 1; m <= 12; m++) {
    const matrixOpts = {
      startOnMonday,
      ...(options?.referenceDate !== undefined ? { referenceDate: options.referenceDate } : {}),
      ...(options?.dynamicRows !== undefined ? { dynamicRows: options.dynamicRows } : {})
    };
    const summary: YearMonthSummary = {
      year,
      month: m,
      cells: generateMonthMatrix(year, m, matrixOpts)
    };
    if (options?.entities !== undefined) {
      summary.cluster = buildMonthCluster(year, m, options.entities, options.nowTimestamp);
    }
    months.push(summary);
  }
  return { year, months };
}
