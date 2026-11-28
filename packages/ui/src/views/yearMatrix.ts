/**
 * Year View Matrix Generator
 * Generates 12 months with day density, lunar info, and optional MonthClusterContext aggregation
 */
import { buildMonthCluster } from '@blocko/core';
import type { MonthClusterContext, TemporalEntity } from '@blocko/core';
import { generateMonthMatrix, MonthMatrixCell } from './monthMatrix';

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
