import { describe, expect, it } from 'vitest';
import { buildCoursePlan, type CourseRequest, type TeachingSettings } from '@blocko/ui/courses';
import { expandOccurrences } from '@blocko/core';
import { courseGuidance, courseRequest } from '@blocko/ui/courses';

const term: TeachingSettings = { firstDay: '2026-11-30', periods: [
  { number: 3, start: '10:10', end: '10:55' }, { number: 4, start: '11:00', end: '11:45' }
] };
const course: CourseRequest = { title: '潮汐观测实验', weekday: 4, firstWeek: 2, lastWeek: 8,
  frequency: 'even', firstPeriod: 3, lastPeriod: 4 };
const plan = (change: Partial<CourseRequest> = {}, settings = term) => buildCoursePlan(settings, { ...course, ...change }, 'Asia/Shanghai');
describe('teaching weeks', () => {
  it('prefills explicit teaching requests and leaves ordinary biweekly scheduling and changes alone', () => {
    const text = '请安排「潮汐观测实验」：第2至8周，只上双周、单周不上，每周四第3至4节。';
    expect(courseRequest(text)).toEqual(course);
    expect(courseGuidance(text, null)).toContain('第 1 周起始日期和节次时间');
    expect(courseGuidance(text, term)).not.toContain('还需');
    expect(courseGuidance('请安排一门双周的课程。', null)).toContain('课程名、上课星期、起止教学周');
    expect(courseRequest('帮我安排双周例会')).toBeNull();
    expect(courseGuidance('帮我排课', null)).toContain('还需填写第 1 周起始日期和节次时间、课程名、上课星期、起止教学周、每周、单周或双周、起止节次');
    expect(courseRequest('排课：周一和周四上物理第3、5节')).not.toHaveProperty('firstPeriod');
    expect(courseRequest('排课：周一和周四上物理第3、5节')).not.toHaveProperty('weekday');
    expect(courseRequest('取消第2周周四第3节的课程')).toBeNull();
    expect(courseRequest('请安排「周一讲堂」在第四至六周每周三第三至四节')).toMatchObject({ weekday:3, firstWeek:4, lastWeek:6, firstPeriod:3, lastPeriod:4 });
  });
  it('saves the preview as one calendar series with the expected four 95-minute occurrences', () => {
    const p = plan();
    expect(p).toMatchObject({ firstDate: '2026-12-10', lastDate: '2027-01-21', count: 4 });
    const event = { ...p, id: 'course', is_all_day: false, category_id: 'study', is_deleted: 0 as const,
      status: 'CONFIRMED' as const, reminders: [], created_at: 1, updated_at: 1 };
    const rows = expandOccurrences(event, Date.parse('2026-11-29'), Date.parse('2027-02-20'), 'Asia/Shanghai');
    expect(rows.map(r => new Date(r.start_timestamp).toISOString())).toEqual(
      ['2026-12-10','2026-12-24','2027-01-07','2027-01-21'].map(d => d + 'T02:10:00.000Z'));
    expect(rows.every(r => r.end_timestamp - r.start_timestamp === 95 * 60000)).toBe(true);
  });
  it('uses semester parity, inclusive bounds and the actual start weekday', () => {
    expect(plan({frequency:'odd'})).toMatchObject({ firstDate:'2026-12-17', lastDate:'2027-01-14', count:3 });
    expect(plan({frequency:'all'})).toMatchObject({ count:7 });
    expect(plan({firstWeek:3,lastWeek:3,frequency:'odd'})).toMatchObject({count:1});
    expect(plan({firstWeek:3,lastWeek:3,frequency:'all',weekday:1}, {...term,firstDay:'2026-12-01'})).toMatchObject({firstDate:'2026-12-21'});
    expect(() => plan({firstWeek:3,lastWeek:3})).toThrow('没有符合');
  });
  it('rejects missing intermediate periods, overlaps, duplicate numbers and reversed limits', () => {
    expect(() => plan({firstPeriod:2})).toThrow('尚未全部设置');
    expect(() => plan({lastPeriod:5}, {...term, periods:[term.periods[0]!, {number:5,start:'12:00',end:'13:00'}]})).toThrow('尚未全部设置');
    expect(() => plan({}, {...term, periods:[term.periods[0]!,term.periods[0]!]})).toThrow('编号重复');
    expect(() => plan({}, {...term, periods:[...term.periods, {number:5,start:'11:30',end:'12:00'}]})).toThrow('结束后');
    expect(() => plan({firstWeek:9})).toThrow('结束周');
  });
});
