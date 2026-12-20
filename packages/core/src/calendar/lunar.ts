// @ts-expect-error lunar-javascript provides js bundle
import { Solar, HolidayUtil } from 'lunar-javascript';
import { parseIsoDateComponents } from './timezone';

export interface LunarDateInfo {
  lunarYear: number;
  lunarMonth: number;
  lunarDay: number;
  isLeapMonth: boolean;
  lunarMonthChinese: string;
  lunarDayChinese: string;
  yearGanZhi: string;
  yearGanZhiExact: string;
  yearShengXiao: string;
  solarTerm?: string;
  festivals: string[];
}

export interface HolidayStatus {
  isHoliday: boolean;
  isWork: boolean;
  name: string;
}

export interface SolarTermMatch {
  name: string;
  date: string;
  daysUntil: number;
}

// In-memory dynamic hot-patch store for statutory holidays
const customHolidayOverrides = new Map<string, HolidayStatus>();

/**
 * Public function to register or hot-patch statutory holidays
 * e.g. date: "2026-10-01" -> { isHoliday: true, isWork: false, name: "国庆节" }
 */
export function applyHolidayOverridePatch(patch: Record<string, HolidayStatus>): void {
  for (const [dateStr, status] of Object.entries(patch)) {
    customHolidayOverrides.set(dateStr, status);
  }
}

export function clearHolidayOverrides(): void {
  customHolidayOverrides.clear();
}

/**
 * Get Lunar calendar details for a Gregorian date
 */
export function getLunarDateInfo(solarYear: number, solarMonth: number, solarDay: number): LunarDateInfo {
  const solar = Solar.fromYmd(solarYear, solarMonth, solarDay);
  const lunar = solar.getLunar();

  const festivals: string[] = [];
  const solarFestivals = solar.getFestivals();
  if (solarFestivals && solarFestivals.length > 0) {
    festivals.push(...solarFestivals);
  }
  const lunarFestivals = lunar.getFestivals();
  if (lunarFestivals && lunarFestivals.length > 0) {
    festivals.push(...lunarFestivals);
  }

  const jieQi = lunar.getJieQi();

  return {
    lunarYear: lunar.getYear(),
    lunarMonth: Math.abs(lunar.getMonth()),
    lunarDay: lunar.getDay(),
    isLeapMonth: lunar.getMonth() < 0,
    lunarMonthChinese: lunar.getMonthInChinese() + '月',
    lunarDayChinese: lunar.getDayInChinese(),
    yearGanZhi: lunar.getYearInGanZhi(),
    yearGanZhiExact: lunar.getYearInGanZhiExact(),
    yearShengXiao: lunar.getYearShengXiao(),
    solarTerm: jieQi || undefined,
    festivals
  };
}

/**
 * Get statutory holiday and work/rest status for a Gregorian date
 */
export function getHolidayStatus(solarYear: number, solarMonth: number, solarDay: number): HolidayStatus | null {
  const dateKey = `${solarYear}-${String(solarMonth).padStart(2, '0')}-${String(solarDay).padStart(2, '0')}`;
  
  // 1. First check dynamic hot-patch overrides
  if (customHolidayOverrides.has(dateKey)) {
    return customHolidayOverrides.get(dateKey)!;
  }

  // 2. Query HolidayUtil
  const holiday = HolidayUtil.getHoliday(solarYear, solarMonth, solarDay);
  if (!holiday) {
    return null;
  }

  return {
    isHoliday: !holiday.isWork(),
    isWork: holiday.isWork(),
    name: holiday.getName()
  };
}

/**
 * Find the next (or current-day) solar term on or after `fromDateStr` (`YYYY-MM-DD`).
 */
export function findNextSolarTerm(fromDateStr: string): SolarTermMatch | null {
  const parts = parseIsoDateComponents(fromDateStr);
  if (!parts) {
    return null;
  }

  const solar = Solar.fromYmd(parts.year, parts.month, parts.day);
  const lunar = solar.getLunar();
  const next = lunar.getNextJieQi(false);
  if (!next) {
    return null;
  }

  const targetSolar = next.getSolar();
  const targetDateStr = targetSolar.toYmd();
  const fromUtc = Date.UTC(parts.year, parts.month - 1, parts.day);
  const targetUtc = Date.UTC(
    targetSolar.getYear(),
    targetSolar.getMonth() - 1,
    targetSolar.getDay()
  );
  const daysUntil = Math.round((targetUtc - fromUtc) / 86_400_000);

  return {
    name: next.getName(),
    date: targetDateStr,
    daysUntil
  };
}

/**
 * Find the Gregorian `YYYY-MM-DD` date of a named solar term in `year` (searching `year+1` if needed).
 */
export function findSolarTermDate(termName: string, year: number): string | null {
  const name = termName.trim();
  if (!name || !Number.isInteger(year) || year < 1900 || year > 2100) {
    return null;
  }

  const searchYears = [year, year + 1, year + 2];
  for (const targetYear of [year, year + 1]) {
    for (const probeYear of searchYears) {
      const table = Solar.fromYmd(probeYear, 6, 15).getLunar().getJieQiTable();
      const entry = table?.[name];
      if (entry && entry.getYear() === targetYear) {
        return entry.toYmd();
      }
    }
  }

  return null;
}
