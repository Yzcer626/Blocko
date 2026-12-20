import { fromZonedWallClockMs, toZonedWallClockMs } from '../calendar/timezone';
import { CalendarEventSchema, generateUUID, type CalendarEvent } from '../models/event';
import { getLastStartBeforeUntil, getNextOccurrenceStart } from './expander';
import { previewSeriesEnd, seriesEndEdits, seriesEndState, type SeriesEndPreview } from './seriesEnd';

interface SeriesShift {
  successorId: string;
  start: number;
  rule: string;
  timezone: string;
  minutes: number;
  firstRegular?: { original: number; shifted: number };
  originalExclusions?: number[];
  hadRecurrence: boolean;
  slots: { original: number; shifted: number }[];
}

export type SeriesRangePreview = SeriesEndPreview & { shift?: SeriesShift };

export function seriesRangeState(events: CalendarEvent[], preview: SeriesRangePreview): string {
  const parent = seriesEndState(events, preview.parentId);
  if (!preview.shift) return parent;
  const id = preview.shift.successorId;
  const successor = events.find(e => e.id === id);
  // Undo retires the successor. Preserve even a later notes/reminder change on it.
  return JSON.stringify([parent, seriesEndState(events, id), successor && CalendarEventSchema.parse(successor)]);
}

const weekdays = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const dayMs = 86400000;

export function previewSeriesShift(events: CalendarEvent[], parent: CalendarEvent, boundary: number,
  timezone: string, minutes: number): SeriesRangePreview | undefined {
  const base = previewSeriesEnd(events, parent, boundary, timezone);
  if (!base) return;
  if (parent.is_all_day || !Number.isSafeInteger(minutes) || !minutes || Math.abs(minutes) >= 1440) {
    throw new Error('请指定一天以内的时分调整。全天日程可在日历中逐场编辑。');
  }
  const fields = new Map(base.oldRule.replace(/^RRULE:/i, '').split(';').map(f => {
    const [key, value] = f.split('=');
    return [key!, value!] as const;
  }));
  const freq = fields.get('FREQ');
  if ((freq !== 'DAILY' && freq !== 'WEEKLY') ||
      [...fields.keys()].some(k => !['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'WKST'].includes(k)) ||
      (fields.has('BYDAY') && (freq !== 'WEEKLY' || !weekdays.includes(fields.get('BYDAY')!)))) {
    throw new Error('目前可调整按天或按单一星期几重复的系列。请在日历中逐场调整这条规则。');
  }
  const original = { ...parent, recurrence: undefined };
  const wall = (t: number) => toZonedWallClockMs(t, timezone);
  const clock = wall(parent.start_timestamp) % dayMs;
  const move = (t: number) => {
    const local = wall(t);
    const desired = local + minutes * 60000;
    const target = fromZonedWallClockMs(desired, timezone);
    if (local % dayMs !== clock || wall(target) !== desired) {
      throw new Error('此场次位于时区跳时区间，无法安全映射。请在日历中逐场核对时间。');
    }
    return target;
  };
  const start = move(base.firstOriginal);
  if (fields.has('BYDAY')) fields.set('BYDAY', weekdays[new Date(wall(start)).getUTCDay()]!);
  if (fields.has('COUNT')) {
    const first = getNextOccurrenceStart(original, parent.start_timestamp - 1, timezone)!;
    const step = Number(fields.get('INTERVAL') ?? 1) * (freq === 'WEEKLY' ? 7 : 1);
    const consumed = (wall(base.firstOriginal) - wall(first)) / (step * dayMs);
    const remaining = Number(fields.get('COUNT')) - consumed;
    if (!Number.isSafeInteger(remaining) || remaining <= 0) throw new Error('无法核对剩余次数，请逐场调整。');
    fields.set('COUNT', String(remaining));
  }
  if (fields.has('UNTIL')) {
    const last = getLastStartBeforeUntil(original, timezone);
    if (last === undefined) throw new Error('无法核对原截止场次，请先检查重复规则。');
    fields.set('UNTIL', new Date(move(last)).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, ''));
  }
  const rule = (base.oldRule.startsWith('RRULE:') ? 'RRULE:' : '') +
    [...fields].map(([k, v]) => k + '=' + v).join(';');
  const successor = { ...original, rrule: rule, start_timestamp: start, end_timestamp: start + parent.end_timestamp - parent.start_timestamp };
  const excluded = parent.recurrence?.excluded_starts;
  const slots = (excluded ?? []).filter(t => t >= boundary).map(t => {
    const shifted = move(t);
    if (getNextOccurrenceStart(original, t - 1, timezone) !== t ||
        getNextOccurrenceStart(successor, shifted - 1, timezone) !== shifted) {
      throw new Error('一条排除日期无法对应新规则。请先在日历核对该系列，或逐场调整。');
    }
    return { original: t, shifted };
  });
  const firstRegular = getNextOccurrenceStart(parent, boundary - 1, timezone);
  const preview: SeriesRangePreview = { ...base, shift: { successorId: generateUUID(), start, rule, timezone, minutes,
    ...(firstRegular !== undefined && { firstRegular: { original: firstRegular, shifted: move(firstRegular) } }),
    hadRecurrence: !!parent.recurrence, ...(excluded && { originalExclusions: [...excluded] }), slots } };
  for (const e of events.filter(e => e.recurrence?.parent_id === parent.id)) {
    const t = e.recurrence?.original_start;
    if (t === undefined || (t >= boundary && !slots.some(s => s.original === t))) {
      // A previously undone single-occurrence edit can leave an unlinked tombstone.
      if (e.is_deleted && t !== undefined) continue;
      preview.blocked = '例外记录缺少可对应的原场，请在日历逐场核对。';
    }
  }
  if (preview.blocked) preview.blocked = '此范围含跨回生效日前、已完成或无法核对原场的例外。请另选生效日或在日历逐场调整。';
  if (!preview.blocked && firstRegular === undefined) preview.blocked = '后续各场均已跳过或另行改期，实际安排保持原样。';
  preview.before = seriesRangeState(events, preview);
  return preview;
}

export function seriesRangeEdits(events: CalendarEvent[], preview: SeriesRangePreview, undo = false): CalendarEvent[] {
  const shift = preview.shift;
  if (preview.blocked) throw new Error(preview.blocked);
  if (!shift) return seriesEndEdits(events, preview, undo);
  if (!undo && events.some(e => e.id === shift.successorId)) throw new Error('后续系列已存在，请重新预览。');
  const parent = events.find(e => e.id === preview.parentId)!;
  const prefix = seriesEndEdits([parent], preview, undo)[0]!;
  const now = prefix.updated_at;
  if (shift.originalExclusions) {
    prefix.recurrence = { excluded_starts: undo ? [...shift.originalExclusions] :
      shift.originalExclusions.filter(t => t < preview.boundary) };
  } else prefix.recurrence = shift.hadRecurrence ? {} : undefined;
  if (parent.recurrence?.predecessor_id) {
    prefix.recurrence = { ...prefix.recurrence, predecessor_id: parent.recurrence.predecessor_id };
  }
  const successor: CalendarEvent = undo
    ? { ...events.find(e => e.id === shift.successorId)!, is_deleted: 1, updated_at: now }
    : { ...parent, id: shift.successorId, start_timestamp: shift.start, end_timestamp: shift.start + parent.end_timestamp - parent.start_timestamp,
      rrule: shift.rule, recurrence: { predecessor_id: parent.id,
        ...(shift.slots.length && { excluded_starts: shift.slots.map(s => s.shifted) }) },
      created_at: now, updated_at: now };
  const rows = [prefix, successor];
  const from = undo ? successor.id : parent.id;
  const to = undo ? parent.id : successor.id;
  for (const e of events) {
    if (e.recurrence?.parent_id !== from) continue;
    const slot = shift.slots.find(s => (undo ? s.shifted : s.original) === e.recurrence?.original_start);
    if (slot) rows.push({ ...e, recurrence: { ...e.recurrence, parent_id: to, original_start: undo ? slot.original : slot.shifted }, updated_at: now });
  }
  return rows;
}
