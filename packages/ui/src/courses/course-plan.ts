import { formatZonedDateTime, parseIsoDateComponents, zonedComponentsToTimestamp } from '@blocko/core';

export const COURSE_SETTINGS_KEY = 'blocko_teaching_schedule_v1';
export interface Period { number: number; start: string; end: string }
export interface TeachingSettings { firstDay: string; periods: Period[] }
export interface CourseRequest {
  title: string; weekday: number; firstWeek: number; lastWeek: number;
  frequency: 'all' | 'odd' | 'even'; firstPeriod: number; lastPeriod: number;
}

function positive(n: number) { return Number.isSafeInteger(n) && n > 0; }
const clock = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export function validateTeachingSettings(settings: TeachingSettings): void {
  if (!parseIsoDateComponents(settings.firstDay)) throw new Error('请设置第 1 周起始日期。');
  if (!settings.periods.length) throw new Error('请至少设置一节课的起止时间。');
  let previous: Period | undefined;
  for (const period of [...settings.periods].sort((a, b) => a.number - b.number)) {
    if (!positive(period.number)) throw new Error('节次编号须为正整数。');
    if (!clock.test(period.start) || !clock.test(period.end) || period.start >= period.end)
      throw new Error(`请填写第 ${period.number} 节的有效起止时间，结束须晚于开始。`);
    if (previous?.number === period.number) throw new Error(`第 ${period.number} 节编号重复。`);
    if (previous && previous.end > period.start) throw new Error(`第 ${period.number} 节须在第 ${previous.number} 节结束后开始。`);
    previous = period;
  }
}

export function buildCoursePlan(settings: TeachingSettings, course: CourseRequest, timezone: string) {
  validateTeachingSettings(settings);
  const title = course.title.trim();
  if (!title || title.length > 100) throw new Error('请输入 1 至 100 字的课程名。');
  if (!positive(course.weekday) || course.weekday > 7) throw new Error('请选择上课星期。');
  if (!['all', 'odd', 'even'].includes(course.frequency)) throw new Error('请选择每周、单周或双周。');
  if (!positive(course.firstWeek) || !positive(course.lastWeek) || course.firstWeek > course.lastWeek)
    throw new Error('起止教学周须为正整数，结束周不能早于开始周。');
  if (!positive(course.firstPeriod) || !positive(course.lastPeriod) || course.firstPeriod > course.lastPeriod)
    throw new Error('请检查起止节次，结束节不能早于开始节。');
  const periods = settings.periods.filter(p => p.number >= course.firstPeriod && p.number <= course.lastPeriod)
    .sort((a, b) => a.number - b.number);
  if (periods.length !== course.lastPeriod - course.firstPeriod + 1)
    throw new Error('所选节次尚未全部设置，请在「学期与节次」补齐时间。');

  const interval = course.frequency === 'all' ? 1 : 2;
  const skipFirst = interval === 2 && course.firstWeek % 2 !== (course.frequency === 'odd' ? 1 : 0);
  const firstWeek = course.firstWeek + Number(skipFirst);
  if (firstWeek > course.lastWeek) throw new Error('所选周次范围内没有符合单双周条件的课程。');
  const count = 1 + Math.floor((course.lastWeek - firstWeek) / interval);
  const anchor = new Date(settings.firstDay + 'T00:00:00Z');
  const offset = (course.weekday - anchor.getUTCDay() + 7) % 7;
  function dateFor(week: number) {
    const date = new Date(anchor.getTime() + ((week - 1) * 7 + offset) * 86400000);
    if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() > 9999) throw new Error('教学周超出了日历日期范围。');
    return date.toISOString().slice(0, 10);
  }
  const firstDate = dateFor(firstWeek);
  const lastDate = dateFor(firstWeek + (count - 1) * interval);
  const start = periods[0]!.start;
  const end = periods[periods.length - 1]!.end;
  function timestamp(time: string) {
    const date = parseIsoDateComponents(firstDate)!;
    const [hour, minute] = time.split(':').map(Number);
    const stamp = zonedComponentsToTimestamp(date.year, date.month, date.day, hour, minute, 0, 0, timezone);
    if (formatZonedDateTime(stamp, timezone) !== firstDate + ' ' + time) throw new Error('首场节次钟点在当前时区不存在。');
    return stamp;
  }
  return { title, firstDate, lastDate, start, end, count, start_timestamp: timestamp(start), end_timestamp: timestamp(end),
    rrule: `FREQ=WEEKLY;INTERVAL=${interval};COUNT=${count}` };
}

export function readTeachingSettings(): TeachingSettings | null {
  try {
    const saved = JSON.parse(localStorage.getItem(COURSE_SETTINGS_KEY) ?? 'null') as TeachingSettings | null;
    if (saved) validateTeachingSettings(saved);
    return saved;
  } catch { return null; }
}
