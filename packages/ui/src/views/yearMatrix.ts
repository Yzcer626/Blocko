/**
 * Year View Matrix Generator
 * Generates 12 months with day density and lunar info for heatmap & dots
 */
import { generateMonthMatrix, MonthMatrixCell } from './monthMatrix';

export interface YearMonthSummary {
  year: number;
  month: number;
  cells: MonthMatrixCell[];
}

export interface YearViewData {
  year: number;
  months: YearMonthSummary[];
}

export function generateYearData(year: number): YearViewData {
  const months: YearMonthSummary[] = [];
  for (let m = 1; m <= 12; m++) {
    months.push({
      year,
      month: m,
      cells: generateMonthMatrix(year, m, true)
    });
  }
  return { year, months };
}
