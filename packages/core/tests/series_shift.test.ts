import { describe, expect, it } from 'vitest';
import { expandOccurrences, zonedComponentsToTimestamp, previewSeriesShift, seriesRangeEdits, seriesRangeState,
  type CalendarEvent } from '../src';

function parseZonedDateTime(day: string, hm: string, zone: string) {
  const [year, month, date] = day.split('-').map(Number);
  const [hour, minute] = hm.split(':').map(Number);
  return zonedComponentsToTimestamp(year!, month!, date!, hour, minute, 0, 0, zone);
}

const cn = 'Asia/Shanghai';
const at = (day: string, hm = '23:45', tz = cn) => parseZonedDateTime('2026-' + day, hm, tz);
const base: CalendarEvent = {
  id: 'ad44b4c1-ea43-4bed-88ed-b48093216219', title: '读书会', rrule: 'FREQ=WEEKLY;BYDAY=TH;COUNT=7',
  start_timestamp: at('11-19'), end_timestamp: at('11-20', '00:45'),
  is_all_day: false, status: 'CONFIRMED', category_id: 'work', is_deleted: 0, reminders: [], created_at: 1, updated_at: 1
};
const boundary = at('12-07', '00:00');
const merge = (rows: CalendarEvent[], changes: CalendarEvent[]) =>
  [...new Map([...rows, ...changes].map(e => [e.id, e])).values()];

describe('shift the tail of a recurring series', () => {
  it.each(['COUNT=7', 'UNTIL=20261231T154500Z', ''])('preserves slots, detached times and identities: %s', limit => {
    const parent = { ...base, rrule: 'RRULE:FREQ=WEEKLY;BYDAY=TH' + (limit ? ';' + limit : ''),
      recurrence: { excluded_starts: [at('11-26'), at('12-17'), at('12-24')] } };
    const child = { ...base, id: 'f5a57465-8b40-41ac-b28f-51083fdcd3e7', rrule: undefined,
      start_timestamp: at('12-26', '10:00'), end_timestamp: at('12-26', '11:00'),
      recurrence: { parent_id: parent.id, original_start: at('12-24') } };
    const rows = [parent, child], p = previewSeriesShift(rows, parent, boundary, cn, 30)!;
    expect(p.blocked).toBeUndefined();
    const applied = merge(rows, seriesRangeEdits(rows, p));
    const next = applied.find(e => e.id === p.shift!.successorId)!;
    expect(next.recurrence?.predecessor_id).toBe(parent.id);
    expect(next.start_timestamp).toBe(at('12-11', '00:15'));
    expect(next.rrule).toMatch(/BYDAY=FR/);
    if (limit.startsWith('COUNT')) expect(next.rrule).toContain('COUNT=4');
    if (limit.startsWith('UNTIL')) expect(next.rrule).toContain('UNTIL=20261231T161500Z');
    const starts = expandOccurrences(next, at('12-01', '00:00'), parseZonedDateTime('2027-01-02', '00:00', cn), cn)
      .map(o => o.start_timestamp);
    expect(starts).toEqual([at('12-11', '00:15'), parseZonedDateTime('2027-01-01', '00:15', cn)]);
    expect(applied[0]!.recurrence?.excluded_starts).toEqual([at('11-26')]);
    expect(applied[1]).toMatchObject({ id: child.id, start_timestamp: child.start_timestamp,
      recurrence: { parent_id: next.id, original_start: at('12-25', '00:15') } });
    expect(next.recurrence?.excluded_starts).toEqual([at('12-18', '00:15'), at('12-25', '00:15')]);
    const edited = applied.map(e => e.id === child.id ? { ...e, notes: '保留的备注' } : e);
    const restored = merge(edited, seriesRangeEdits(edited, p, true));
    expect(restored[0]).toMatchObject({ rrule: parent.rrule, recurrence: parent.recurrence });
    expect(restored[1]).toMatchObject({ recurrence: child.recurrence, notes: '保留的备注' });
    expect(restored.find(e => e.id === next.id)?.is_deleted).toBe(1);
    expect(seriesRangeState(applied, p)).not.toBe(p.before);
    expect(() => seriesRangeEdits(applied, p)).toThrow('已存在');
    expect(seriesRangeState(applied.map(e => e.id === next.id ? { ...e, notes: '后继系列编辑' } : e), p))
      .not.toBe(seriesRangeState(applied, p));
  });

  it.each(['America/New_York', 'Europe/Berlin', 'Asia/Shanghai'])('preserves local time across offset changes in %s', tz => {
    const parent = { ...base, start_timestamp: at('03-01', '09:00', tz), end_timestamp: at('03-01', '10:00', tz),
      rrule: 'FREQ=WEEKLY;INTERVAL=2;COUNT=5' };
    const p = previewSeriesShift([parent], parent, at('03-15', '00:00', tz), tz, 30)!;
    const next = seriesRangeEdits([parent], p)[1]!;
    expect(next.rrule).toContain('COUNT=4');
    expect(expandOccurrences(next, at('03-01', '00:00', tz), at('05-01', '00:00', tz), tz).map(o => o.start_timestamp))
      .toEqual(['03-15', '03-29', '04-12', '04-26'].map(d => at(d, '09:30', tz)));
  });

  it('refuses unsafe clock gaps, unsupported rules and unmatched exceptions', () => {
    const tz = 'America/New_York';
    const parent = { ...base, start_timestamp: at('03-01', '01:45', tz), end_timestamp: at('03-01', '02:45', tz),
      rrule: 'FREQ=WEEKLY' };
    expect(() => previewSeriesShift([parent], parent, at('03-08', '00:00', tz), tz, 30)).toThrow('跳时');
    const monthly = { ...base, rrule: 'FREQ=MONTHLY' };
    expect(() => previewSeriesShift([monthly], monthly, boundary, cn, 30)).toThrow('逐场');
    const bad = { ...base, recurrence: { excluded_starts: [at('12-16')] } };
    expect(() => previewSeriesShift([bad], bad, boundary, cn, 30)).toThrow('排除日期');
  });

  it('shows the first regular slot if the boundary occurrence is skipped', () => {
    const parent = { ...base, recurrence: { excluded_starts: [at('12-10')] } };
    const p = previewSeriesShift([parent], parent, boundary, cn, -30)!;
    expect(p.firstOriginal).toBe(at('12-10'));
    expect(p.shift?.firstRegular).toEqual({ original: at('12-17'), shifted: at('12-17', '23:15') });
  });
});
