import { generateUUID, type CalendarEvent } from '../models/event';

export function getRecurringSeries(events: CalendarEvent[], event: CalendarEvent) {
  const seriesId = event.recurrence?.parent_id ?? event.id;
  return events.find(e => e.id === seriesId && e.rrule && !e.is_deleted);
}

export function excludeOccurrence(series: CalendarEvent, start: number) {
  const excluded = series.recurrence?.excluded_starts ?? [];
  if (!excluded.includes(start)) {
    series.recurrence = { ...series.recurrence, excluded_starts: [...excluded, start] };
    series.updated_at = Date.now();
  }
}

/** Materialize an occurrence on first edit. A detached occurrence keeps its own ID on later edits. */
export function materializeOccurrence(events: CalendarEvent[], event: CalendarEvent, onChange: (event: CalendarEvent) => void): CalendarEvent {
  const stored = events.find(e => e.id === event.id && !e.is_deleted);
  if (!stored) throw new Error('日程已删除');
  if (!stored.rrule) return stored;
  const start = event.start_timestamp;
  const existing = events.find(e => !e.is_deleted && e.recurrence?.parent_id === stored.id && e.recurrence?.original_start === start);
  if (existing) return existing;
  excludeOccurrence(stored, start);
  const detached = {
    ...event, id: generateUUID(), rrule: undefined,
    recurrence: { parent_id: stored.id, original_start: start },
    created_at: Date.now(), updated_at: Date.now()
  };
  events.push(detached);
  onChange(stored);
  return detached;
}

/** Change a single calendar instance, including one already detached from its series. */
export function changeSingleOccurrence(
  events: CalendarEvent[], before: CalendarEvent, newStart: number | undefined, onChange: (event: CalendarEvent) => void
) {
  const series = getRecurringSeries(events, before);
  if (!series) throw new Error('重复日程已变更，请重新选择。');
  let after: CalendarEvent | null = null;
  if (newStart === undefined && before.id === series.id) {
    excludeOccurrence(series, before.start_timestamp);
    onChange(series);
  } else {
    const target = materializeOccurrence(events, before, onChange);
    if (newStart === undefined) target.is_deleted = 1;
    else {
      target.start_timestamp = newStart;
      target.end_timestamp = newStart + before.end_timestamp - before.start_timestamp;
    }
    target.updated_at = Date.now();
    onChange(target);
    after = structuredClone(target);
  }
  return { before, after, seriesAfter: structuredClone(series) };
}

export function undoSingleOccurrence(
  events: CalendarEvent[], before: CalendarEvent, after: CalendarEvent | null, onChange: (event: CalendarEvent) => void
) {
  const series = getRecurringSeries(events, before);
  if (!series) throw new Error('重复日程已变更，请重新选择。');
  if (before.id === series.id) {
    const excluded = series.recurrence?.excluded_starts ?? [];
    series.recurrence = { ...series.recurrence, excluded_starts: excluded.filter(start => start !== before.start_timestamp) };
    series.updated_at = Date.now();
    onChange(series);
  }
  if (after) {
    const target = events.find(e => e.id === after.id)!;
    if (before.id === series.id) target.is_deleted = 1;
    else Object.assign(target, before);
    target.updated_at = Date.now();
    onChange(target);
  }
}
