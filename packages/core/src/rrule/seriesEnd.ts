import type { CalendarEvent } from '../models/event';
import { expandOccurrences, getNextOccurrenceStart, isRestorableRecurrence } from './expander';

export interface SeriesEndPreview {
  parentId: string;
  title: string;
  boundary: number;
  firstOriginal: number;
  firstActive?: number | undefined;
  oldRule: string;
  shortenedRule?: string;
  removeIds: string[];
  exceptions: { original: number; actual: number; remove: boolean }[];
  before: string;
  blocked?: string;
}

// Only fields affecting membership, visibility and recurrence participate in undo.
// Independent title, notes, category and reminder edits must survive the inverse.
export function seriesEndState(events: CalendarEvent[], id: string): string {
  const members = events.filter(e => e.id === id || e.recurrence?.parent_id === id)
    .sort((a, b) => a.id.localeCompare(b.id));
  return JSON.stringify(members.map(e => [e.id, e.start_timestamp, e.end_timestamp,
    e.is_all_day, e.status, e.is_deleted, e.rrule, e.recurrence?.original_start,
    [...(e.recurrence?.excluded_starts ?? [])].sort((a, b) => a - b)]));
}

export function previewSeriesEnd(events: CalendarEvent[], parent: CalendarEvent, boundary: number,
  timezone: string): SeriesEndPreview | undefined {
  if (!parent.rrule || parent.is_deleted || parent.status === 'CANCELLED' || !Number.isFinite(boundary)) return;
  const original = { ...parent, recurrence: undefined };
  const firstOriginal = getNextOccurrenceStart(original, boundary - 1, timezone);
  if (firstOriginal === undefined) return;
  const first = getNextOccurrenceStart(original, parent.start_timestamp - 1, timezone);
  const preview: SeriesEndPreview = {
    parentId: parent.id, title: parent.title, boundary, firstOriginal, oldRule: parent.rrule,
    firstActive: getNextOccurrenceStart(parent, boundary - 1, timezone),
    removeIds: [], exceptions: [], before: seriesEndState(events, parent.id)
  };
  if (first !== undefined && first < boundary) {
    // Keep the inclusive cutoff in UTC for interoperability with existing readers.
    const until = new Date(Math.floor((boundary - 1) / 1000) * 1000).toISOString().replace(/[-:]/g, '').replace('.000', '');
    const fields = parent.rrule.replace(/^RRULE:/i, '').split(';').filter(f => !/^(COUNT|UNTIL)=/i.test(f));
    preview.shortenedRule = (parent.rrule.startsWith('RRULE:') ? 'RRULE:' : '') + [...fields, 'UNTIL=' + until].join(';');
    // High-frequency imports require a bounded COUNT even after truncation.
    if (!isRestorableRecurrence(preview.shortenedRule)) {
      const count = /(?:^|;)COUNT=(\d+)(?:;|$)/i.exec(parent.rrule.replace(/^RRULE:/i, ''));
      if (count && Number(count[1]) <= 500 && isRestorableRecurrence(parent.rrule)) {
        const kept = expandOccurrences(original, parent.start_timestamp, boundary - 1, timezone).length;
        preview.shortenedRule = parent.rrule.replace(/COUNT=\d+/i, 'COUNT=' + kept);
      } else preview.blocked = '此重复规则无法安全截断，请在日历中逐场处理。';
    }
  }
  for (const e of events) {
    if (e.recurrence?.parent_id !== parent.id || e.is_deleted || e.status === 'CANCELLED') continue;
    const start = e.recurrence.original_start;
    if (start === undefined || !parent.recurrence?.excluded_starts?.includes(start) ||
        getNextOccurrenceStart(original, start - 1, timezone) !== start || e.rrule) {
      preview.blocked = '改期记录缺少可核对的原场，请先在日历核对这一场。';
      continue;
    }
    const remove = start >= boundary;
    if (remove || e.start_timestamp >= boundary) {
      preview.exceptions.push({ original: start, actual: e.start_timestamp, remove });
    }
    if (!remove) continue;
    preview.firstActive = Math.min(preview.firstActive ?? Infinity, start);
    if (e.start_timestamp < boundary || e.status === 'COMPLETED') {
      preview.blocked = '范围包含已提前至生效日前或已完成的场次。请在日历中逐场取消，或另选生效日。';
    }
    preview.removeIds.push(e.id);
  }
  return preview;
}

export function seriesEndEdits(events: CalendarEvent[], preview: SeriesEndPreview, undo = false): CalendarEvent[] {
  const rows: CalendarEvent[] = [];
  const now = Date.now();
  for (const e of events) {
    if (e.id === preview.parentId) {
      rows.push(preview.shortenedRule
        ? { ...e, rrule: undo ? preview.oldRule : preview.shortenedRule, updated_at: now }
        : { ...e, is_deleted: undo ? 0 : 1, updated_at: now });
    } else if (preview.removeIds.includes(e.id)) {
      rows.push({ ...e, is_deleted: undo ? 0 : 1, updated_at: now });
    }
  }
  return rows;
}
