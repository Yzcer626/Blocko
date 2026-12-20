import { describe, expect, it } from 'vitest';
import { expandOccurrences, previewSeriesEnd, seriesEndEdits, seriesEndState, type CalendarEvent } from '../src';

const tz = 'Asia/Shanghai';
const time = (day: string, hour = '14') => Date.parse('2026-' + day + 'T' + hour + ':00:00+08:00');
const boundary = time('12-10', '00');
const series: CalendarEvent = {
  id: 'series', title: '读书会', start_timestamp: time('11-26'), end_timestamp: time('11-26', '15'),
  rrule: 'FREQ=WEEKLY;COUNT=5', is_all_day: false, status: 'CONFIRMED', category_id: 'work',
  created_at: 1, updated_at: 1, is_deleted: 0, reminders: []
};

describe('end future occurrences by original start', () => {
  it.each(['FREQ=WEEKLY;COUNT=5', 'RRULE:FREQ=WEEKLY;BYDAY=TH',
    'FREQ=WEEKLY;UNTIL=20261224T060000Z'])('truncates and restores %s', rule => {
    const parent = { ...series, rrule: rule };
    const p = previewSeriesEnd([parent], parent, boundary, tz)!;
    expect(p.firstOriginal).toBe(time('12-10'));
    const [edited] = seriesEndEdits([parent], p);
    expect(expandOccurrences(edited!, time('11-25'), time('12-26'), tz).map(e => e.start_timestamp))
      .toEqual([time('11-26'), time('12-03')]);
    const later = { ...edited!, notes: '后续编辑', title: '新标题' };
    expect(seriesEndState([later], parent.id)).toBe(seriesEndState([edited!], parent.id));
    expect(seriesEndEdits([later], p, true)[0]).toMatchObject({ rrule: rule, title: '新标题', notes: '后续编辑' });
  });

  it('handles the first original and a naturally exhausted finite series', () => {
    const p = previewSeriesEnd([series], series, time('11-26', '00'), tz)!;
    const [ended] = seriesEndEdits([series], p);
    expect(ended!.is_deleted).toBe(1);
    expect(seriesEndEdits([ended!], p, true)[0]!.is_deleted).toBe(0);
    expect(previewSeriesEnd([series], series, time('12-25'), tz)).toBeUndefined();
  });

  it('preserves skips and earlier originals, guards earlier actual dates and new exceptions', () => {
    const parent = { ...series, recurrence: { excluded_starts: [time('12-03'), time('12-10'), time('12-17')] } };
    const child = (id: string, original: string, actual: string): CalendarEvent => ({
      ...series, id, rrule: undefined, start_timestamp: time(actual), end_timestamp: time(actual, '15'),
      recurrence: { parent_id: parent.id, original_start: time(original) }
    });
    const early = child('keep', '12-03', '12-11'), late = child('remove', '12-17', '12-18');
    const rows = [parent, early, late];
    const p = previewSeriesEnd(rows, parent, boundary, tz)!;
    expect(p.firstActive).toBe(time('12-17'));
    expect(p.removeIds).toEqual(['remove']);
    expect(p.exceptions.map(e => e.remove)).toEqual([false, true]);
    expect(seriesEndEdits(rows, p).map(e => [e.id, e.is_deleted])).toEqual([['series', 0], ['remove', 1]]);
    expect(seriesEndEdits(rows, p)[0]!.recurrence).toEqual(parent.recurrence);
    const movedEarlier = child('before-cutoff', '12-10', '12-09');
    expect(seriesEndState([...rows, movedEarlier], parent.id)).not.toBe(p.before);
    expect(previewSeriesEnd([...rows, movedEarlier], parent, boundary, tz)?.blocked).toContain('提前');
  });

  it('retains a valid bounded count on high-frequency rules', () => {
    const parent = { ...series, rrule: 'FREQ=HOURLY;COUNT=8' };
    const p = previewSeriesEnd([parent], parent, time('11-26', '17'), tz)!;
    expect(p.shortenedRule).toBe('FREQ=HOURLY;COUNT=3');
  });
});
