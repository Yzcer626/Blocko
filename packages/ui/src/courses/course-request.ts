import { readTeachingSettings, type CourseRequest, type TeachingSettings } from './course-plan';

const digit = '[0-9一二三四五六七八九十两]+';
function number(text: string) {
  if (/^\d+$/.test(text)) return Number(text);
  const numerals = '零一二三四五六七八九';
  const [tens, ones] = text.replace(/两/g,'二').split('十');
  if (ones === undefined) return numerals.indexOf(tens!);
  return 10 * (tens ? numerals.indexOf(tens) : 1) + (ones ? numerals.indexOf(ones) : 0);
}

export function courseRequest(text: string): Partial<CourseRequest> | null {
  // Only extract course requests; ignore unrelated calendar changes.
  if (/取消|删除|改期|改到|改为|推迟|调整|查询|查一下|有哪些/.test(text)) return null;
  const explicitCourse = /排课|排一门课|(?:安排|添加|创建|新建|新增)(?:一门)?课程|(?:安排|添加)一门课/.test(text);
  if (!explicitCourse && (!/(?:安排|创建|新建|添加|排在|加一门|节上|上.+课)/.test(text) ||
      !/(?:教学周|第[^，。]{1,12}节|课程.*[单双]周|[单双]周.*课)/.test(text))) return null;
  const seed: Partial<CourseRequest> = {};
  const title = /[「《“]([^」》”]+)[」》”]/.exec(text)?.[1] ?? /把(.+?)排在/.exec(text)?.[1];
  if (title) seed.title = title.trim();
  if (title) text = text.replace(title, '');
  const week = new RegExp(`第(${digit})\\s*(?:周?\\s*[至到–—~-]\\s*第?(${digit}))?\\s*(?:教学)?周`).exec(text);
  if (week) { seed.firstWeek = number(week[1]!); seed.lastWeek = number(week[2] ?? week[1]!); }
  const period = new RegExp(`第(${digit})\\s*(?:节?\\s*([至到、,，–—~-])\\s*第?(${digit}))?\\s*节`).exec(text);
  if (period) {
    const first = number(period[1]!);
    const last = number(period[3] ?? period[1]!);
    if (!/[、,，]/.test(period[2] ?? '') || last === first + 1) {
      seed.firstPeriod = first;
      seed.lastPeriod = last;
    }
  }
  const days = new Set([...text.matchAll(/(?:星期|周)([一二三四五六日天])/g)].map(m => m[1] === '天' ? 7 : '一二三四五六日'.indexOf(m[1]!) + 1));
  if (days.size === 1) seed.weekday = [...days][0]!;
  const parity = /(?:整学期|上课周次|只上|只排|仅上|仅限)\s*([单双])周/.exec(text)?.[1];
  const skipped = /([单双])周(?:不上|停课)/.exec(text)?.[1];
  if (parity) seed.frequency = parity === '单' ? 'odd' : 'even';
  else if (skipped) seed.frequency = skipped === '单' ? 'even' : 'odd';
  else if (/双周/.test(text) !== /单周/.test(text)) seed.frequency = /双周/.test(text) ? 'even' : 'odd';
  else if (/每周/.test(text) && !/[单双]周/.test(text)) seed.frequency = 'all';
  return seed;
}

export function courseGuidance(text: string, settings: TeachingSettings | null = readTeachingSettings()): string | undefined {
  const seed = courseRequest(text);
  if (!seed) return;
  const missing = [];
  if (!settings) missing.push('第 1 周起始日期和节次时间');
  if (!seed.title) missing.push('课程名');
  if (!seed.weekday) missing.push('上课星期');
  if (!seed.firstWeek) missing.push('起止教学周');
  if (!seed.frequency) missing.push('每周、单周或双周');
  if (!seed.firstPeriod) missing.push('起止节次');
  else if (settings && seed.lastPeriod && settings.periods.filter(p=>p.number >= seed.firstPeriod! && p.number <= seed.lastPeriod!).length !== seed.lastPeriod-seed.firstPeriod+1)
    missing.push('所选节次的完整时间');
  return (missing.length ? '还需填写' + missing.join('、') + '。' : '') + '打开课程排课核对首末场和场数，确认后加入日历。';
}
