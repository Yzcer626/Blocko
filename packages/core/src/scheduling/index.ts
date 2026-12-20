import type { CalendarEvent, EventStatus } from '../models/event';
import {
  DEFAULT_TIMEZONE,
  formatZonedDate,
  getLocalDayBounds,
  getZonedParts,
  parseIsoDateComponents,
  zonedComponentsToTimestamp
} from '../calendar/timezone';
import { expandOccurrences } from '../rrule/expander';

export interface TimeInterval {
  start: number;
  end: number;
}

export interface ExpandedEventOccurrence {
  event: CalendarEvent;
  start_timestamp: number;
  end_timestamp: number;
  is_recurrence: boolean;
}

export interface ConflictDetail {
  event: CalendarEvent;
  occurrenceStart: number;
  occurrenceEnd: number;
  overlapStart: number;
  overlapEnd: number;
  overlapMinutes: number;
}

export interface EventConflictPair {
  eventA: CalendarEvent;
  eventB: CalendarEvent;
  occurrenceAStart: number;
  occurrenceAEnd: number;
  occurrenceBStart: number;
  occurrenceBEnd: number;
  overlapStart: number;
  overlapEnd: number;
  overlapMinutes: number;
}

export interface ScheduleSummary {
  totalEvents: number;
  allDayCount: number;
  timedEventCount: number;
  completedCount: number;
  totalBusyMinutes: number;
  conflictPairCount: number;
  busyLoadRatio: number;
  categoryBreakdown: Record<string, { count: number; minutes: number }>;
  busiestDate?: { date: string; minutes: number };
  earliestEvent?: ExpandedEventOccurrence;
  latestEvent?: ExpandedEventOccurrence;
}

export interface SearchEventsOptions {
  startTimestamp?: number;
  endTimestamp?: number;
  keyword?: string;
  categoryId?: string;
  status?: EventStatus;
  limit?: number;
  includeCancelled?: boolean;
  includeDeleted?: boolean;
  timezone?: string;
}

const GENERIC_SEARCH_STOPWORDS = new Set<string>([
  '安排',
  '日程',
  '日程安排',
  '事情',
  '事',
  '事件',
  '活动',
  '计划',
  '任务',
  '内容',
  '行程',
  '事项',
  '东西',
  '全部',
  '所有',
  '全部日程',
  '所有日程',
  '我的日程',
  '工作安排',
  '今日安排',
  '今天安排',
  '有什么',
  '有哪些',
  '什么',
  '哪些'
]);

const CONFLICT_KEYWORD_RE = /^(?:时间)?(?:冲突|重叠|撞车|撞期)(?:日程|安排)?$/;

/**
 * Strip generic filler/stopwords from search keywords.
 * Returns `undefined` when the keyword carries no real filter signal.
 */
export function sanitizeSearchKeyword(keyword?: string): string | undefined {
  if (!keyword) {
    return undefined;
  }
  const cleaned = keyword
    .trim()
    .replace(/^[“"'‘’\s]+|[”"'‘’？?。！!，,、\s]+$/g, '');
  if (!cleaned || GENERIC_SEARCH_STOPWORDS.has(cleaned)) {
    return undefined;
  }
  return cleaned;
}

/**
 * Check whether a search keyword actually represents a schedule-conflict query.
 */
export function isConflictKeyword(keyword?: string): boolean {
  if (!keyword) {
    return false;
  }
  const cleaned = keyword
    .trim()
    .replace(/^[“"'‘’\s]+|[”"'‘’？?。！!，,、\s]+$/g, '');
  return CONFLICT_KEYWORD_RE.test(cleaned);
}

function matchesEventKeyword(event: CalendarEvent, normalizedLowerKeyword: string): boolean {
  const haystack = `${event.title}\n${event.notes ?? ''}`.toLowerCase();
  return haystack.includes(normalizedLowerKeyword);
}

function isLocalMidnight(timestamp: number, timezone: string): boolean {
  const ms = ((timestamp % 1000) + 1000) % 1000;
  if (ms !== 0) {
    return false;
  }
  const p = getZonedParts(timestamp, timezone);
  return p.hour === 0 && p.minute === 0 && p.second === 0;
}

function normalizeAllDayRange(
  startTimestamp: number,
  endTimestamp: number,
  timezone: string
): TimeInterval {
  const startBounds = getLocalDayBounds(startTimestamp, timezone);
  const start = isLocalMidnight(startTimestamp, timezone) ? startTimestamp : startBounds.start;

  if (endTimestamp % 1000 === 999) {
    return { start, end: endTimestamp + 1 };
  }
  if (
    endTimestamp > startTimestamp &&
    isLocalMidnight(startTimestamp, timezone) &&
    isLocalMidnight(endTimestamp, timezone)
  ) {
    return { start: startTimestamp, end: endTimestamp };
  }

  const endProbe =
    endTimestamp > startTimestamp && isLocalMidnight(endTimestamp, timezone)
      ? endTimestamp - 1
      : endTimestamp;
  const endBounds = getLocalDayBounds(Math.max(start, endProbe), timezone);
  return { start, end: endBounds.end };
}

function expandOccurrencesInternal(
  events: CalendarEvent[],
  windowStart: number,
  windowEnd: number,
  options: {
    includeCancelled?: boolean;
    includeDeleted?: boolean;
    timezone?: string;
  } = {}
): ExpandedEventOccurrence[] {
  if (windowStart >= windowEnd) {
    return [];
  }

  const timezone = options.timezone ?? DEFAULT_TIMEZONE;
  const includeCancelled = options.includeCancelled ?? false;
  const includeDeleted = options.includeDeleted ?? false;
  const occurrences: ExpandedEventOccurrence[] = [];

  for (const event of events) {
    if (!includeDeleted && event.is_deleted === 1) {
      continue;
    }
    if (!includeCancelled && event.status === 'CANCELLED') {
      continue;
    }

    const normalizedEvent = event.is_all_day
      ? (() => {
          const norm = normalizeAllDayRange(
            event.start_timestamp,
            event.end_timestamp,
            timezone
          );
          return {
            ...event,
            start_timestamp: norm.start,
            end_timestamp: norm.end
          };
        })()
      : event;

    const rawOccs = expandOccurrences(normalizedEvent, windowStart, windowEnd, timezone);
    for (const occ of rawOccs) {
      if (occ.start_timestamp < windowEnd && occ.end_timestamp > windowStart) {
        occurrences.push({
          event,
          start_timestamp: occ.start_timestamp,
          end_timestamp: occ.end_timestamp,
          is_recurrence: occ.is_recurrence
        });
      }
    }
  }

  occurrences.sort(
    (a, b) =>
      a.start_timestamp - b.start_timestamp ||
      a.end_timestamp - b.end_timestamp ||
      a.event.id.localeCompare(b.event.id)
  );
  return occurrences;
}

/**
 * Expand all active (non-deleted, non-CANCELLED) event occurrences overlapping `[windowStart, windowEnd)`.
 */
export function expandActiveOccurrences(
  events: CalendarEvent[],
  windowStart: number,
  windowEnd: number,
  timezone: string = DEFAULT_TIMEZONE
): ExpandedEventOccurrence[] {
  return expandOccurrencesInternal(events, windowStart, windowEnd, {
    includeCancelled: false,
    includeDeleted: false,
    timezone
  });
}

/**
 * Sort and merge overlapping or adjacent (`next.start <= cur.end`) half-open intervals.
 */
export function mergeIntervals(intervals: TimeInterval[]): TimeInterval[] {
  const valid = intervals
    .filter(interval => interval.end > interval.start)
    .map(interval => ({ start: interval.start, end: interval.end }))
    .sort((a, b) => a.start - b.start || a.end - b.end);

  if (valid.length === 0) {
    return [];
  }

  const merged: TimeInterval[] = [valid[0]!];
  for (let i = 1; i < valid.length; i++) {
    const next = valid[i]!;
    const cur = merged[merged.length - 1]!;
    if (next.start <= cur.end) {
      cur.end = Math.max(cur.end, next.end);
    } else {
      merged.push(next);
    }
  }
  return merged;
}

/**
 * Compute free intervals within `[rangeStart, rangeEnd)` of duration `>= minDurationMs`.
 */
export function findFreeIntervals(
  events: CalendarEvent[],
  rangeStart: number,
  rangeEnd: number,
  minDurationMs: number = 0,
  timezone: string = DEFAULT_TIMEZONE
): TimeInterval[] {
  if (rangeEnd <= rangeStart) {
    return [];
  }

  const active = expandActiveOccurrences(events, rangeStart, rangeEnd, timezone);
  const clippedBusy = active
    .map(occ => ({
      start: Math.max(occ.start_timestamp, rangeStart),
      end: Math.min(occ.end_timestamp, rangeEnd)
    }))
    .filter(interval => interval.end > interval.start);

  const mergedBusy = mergeIntervals(clippedBusy);
  const free: TimeInterval[] = [];
  let cursor = rangeStart;

  for (const busy of mergedBusy) {
    if (busy.start > cursor) {
      free.push({ start: cursor, end: busy.start });
    }
    cursor = Math.max(cursor, busy.end);
  }

  if (cursor < rangeEnd) {
    free.push({ start: cursor, end: rangeEnd });
  }

  const minMs = Math.max(0, minDurationMs);
  return free.filter(slot => slot.end - slot.start >= minMs);
}

/**
 * Collect free intervals across every day in `[startDate..endDate]` within daily `[dailyStartTime, dailyEndTime]`.
 */
export function findFreeIntervalsAcrossDays(
  events: CalendarEvent[],
  startDate: string,
  endDate: string,
  dailyStartTime: string,
  dailyEndTime: string,
  minDurationMs: number = 0,
  timezone: string = DEFAULT_TIMEZONE
): TimeInterval[] {
  const startParts = parseIsoDateComponents(startDate);
  const endParts = parseIsoDateComponents(endDate);
  if (!startParts || !endParts || endDate < startDate) {
    return [];
  }

  const sMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(dailyStartTime.trim());
  const eMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(dailyEndTime.trim());
  if (!sMatch || !eMatch) {
    return [];
  }
  const sh = Number(sMatch[1]);
  const sm = Number(sMatch[2]);
  const eh = Number(eMatch[1]);
  const em = Number(eMatch[2]);

  const results: TimeInterval[] = [];
  const startUtc = Date.UTC(startParts.year, startParts.month - 1, startParts.day);
  const endUtc = Date.UTC(endParts.year, endParts.month - 1, endParts.day);
  const totalDays = Math.min(366, Math.round((endUtc - startUtc) / 86_400_000) + 1);

  for (let offset = 0; offset < totalDays; offset++) {
    const d = new Date(startUtc + offset * 86_400_000);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const day = d.getUTCDate();

    const dayStart = zonedComponentsToTimestamp(y, m, day, sh, sm, 0, 0, timezone);
    const dayEnd = zonedComponentsToTimestamp(y, m, day, eh, em, 0, 0, timezone);
    if (dayEnd > dayStart) {
      const slots = findFreeIntervals(events, dayStart, dayEnd, minDurationMs, timezone);
      results.push(...slots);
    }
  }

  results.sort((a, b) => a.start - b.start || a.end - b.end);
  return results;
}

/**
 * Detect active event occurrences overlapping `[candidateStart, candidateEnd)`.
 */
export function detectConflicts(
  events: CalendarEvent[],
  candidateStart: number,
  candidateEnd: number,
  excludeEventId?: string,
  timezone: string = DEFAULT_TIMEZONE
): ConflictDetail[] {
  if (candidateEnd <= candidateStart) {
    return [];
  }

  const candidateEvents = excludeEventId
    ? events.filter(event => event.id !== excludeEventId)
    : events;
  const active = expandActiveOccurrences(
    candidateEvents,
    candidateStart,
    candidateEnd,
    timezone
  );

  const conflicts: ConflictDetail[] = [];
  for (const occ of active) {
    const overlapStart = Math.max(occ.start_timestamp, candidateStart);
    const overlapEnd = Math.min(occ.end_timestamp, candidateEnd);
    if (overlapEnd > overlapStart) {
      conflicts.push({
        event: occ.event,
        occurrenceStart: occ.start_timestamp,
        occurrenceEnd: occ.end_timestamp,
        overlapStart,
        overlapEnd,
        overlapMinutes: Math.round((overlapEnd - overlapStart) / 60_000)
      });
    }
  }

  conflicts.sort((a, b) => a.overlapStart - b.overlapStart || a.overlapEnd - b.overlapEnd);
  return conflicts;
}

/**
 * Find all pairwise conflicts among active events inside `[rangeStart, rangeEnd)`.
 */
export function findConflictsInRange(
  events: CalendarEvent[],
  rangeStart: number,
  rangeEnd: number,
  timezone: string = DEFAULT_TIMEZONE,
  keyword?: string
): EventConflictPair[] {
  if (rangeEnd <= rangeStart) {
    return [];
  }

  const active = expandActiveOccurrences(events, rangeStart, rangeEnd, timezone);
  const sanitized = sanitizeSearchKeyword(keyword)?.toLowerCase();
  const pairs: EventConflictPair[] = [];

  for (let i = 0; i < active.length; i++) {
    const a = active[i]!;
    for (let j = i + 1; j < active.length; j++) {
      const b = active[j]!;
      if (b.start_timestamp >= a.end_timestamp) {
        break;
      }

      const sameEventSameInstance =
        a.event.id === b.event.id &&
        a.start_timestamp === b.start_timestamp &&
        a.end_timestamp === b.end_timestamp;
      if (sameEventSameInstance) {
        continue;
      }

      const overlapStart = Math.max(a.start_timestamp, b.start_timestamp);
      const overlapEnd = Math.min(a.end_timestamp, b.end_timestamp);
      if (overlapEnd <= overlapStart) {
        continue;
      }

      if (
        sanitized &&
        !matchesEventKeyword(a.event, sanitized) &&
        !matchesEventKeyword(b.event, sanitized)
      ) {
        continue;
      }

      pairs.push({
        eventA: a.event,
        eventB: b.event,
        occurrenceAStart: a.start_timestamp,
        occurrenceAEnd: a.end_timestamp,
        occurrenceBStart: b.start_timestamp,
        occurrenceBEnd: b.end_timestamp,
        overlapStart,
        overlapEnd,
        overlapMinutes: Math.round((overlapEnd - overlapStart) / 60_000)
      });
    }
  }

  pairs.sort(
    (a, b) =>
      a.overlapStart - b.overlapStart ||
      a.overlapEnd - b.overlapEnd ||
      a.eventA.id.localeCompare(b.eventA.id)
  );
  return pairs;
}

/**
 * Compute workload, category breakdown, conflict count, and busiest day summary over `[rangeStart, rangeEnd)`.
 */
export function summarizeSchedule(
  events: CalendarEvent[],
  rangeStart: number,
  rangeEnd: number,
  timezone: string = DEFAULT_TIMEZONE,
  categoryId?: string
): ScheduleSummary {
  if (rangeEnd <= rangeStart) {
    return {
      totalEvents: 0,
      allDayCount: 0,
      timedEventCount: 0,
      completedCount: 0,
      totalBusyMinutes: 0,
      conflictPairCount: 0,
      busyLoadRatio: 0,
      categoryBreakdown: {}
    };
  }

  const scopedEvents = categoryId
    ? events.filter(event => event.category_id === categoryId)
    : events;
  const active = expandActiveOccurrences(scopedEvents, rangeStart, rangeEnd, timezone);

  let allDayCount = 0;
  let timedEventCount = 0;
  let completedCount = 0;
  const categoryBreakdown: Record<string, { count: number; minutes: number }> = {};
  const dailyMinutes = new Map<string, number>();
  const busyIntervals: TimeInterval[] = [];
  let latestEvent: ExpandedEventOccurrence | undefined;

  for (const occ of active) {
    if (occ.event.is_all_day) {
      allDayCount += 1;
    } else {
      timedEventCount += 1;
    }
    if (occ.event.status === 'COMPLETED') {
      completedCount += 1;
    }

    const clippedStart = Math.max(occ.start_timestamp, rangeStart);
    const clippedEnd = Math.min(occ.end_timestamp, rangeEnd);
    const clippedMinutes = Math.max(0, Math.round((clippedEnd - clippedStart) / 60_000));

    if (clippedEnd > clippedStart) {
      busyIntervals.push({ start: clippedStart, end: clippedEnd });
    }

    const catKey = occ.event.category_id;
    const prev = categoryBreakdown[catKey];
    if (prev) {
      prev.count += 1;
      prev.minutes += clippedMinutes;
    } else {
      categoryBreakdown[catKey] = { count: 1, minutes: clippedMinutes };
    }

    if (
      !latestEvent ||
      occ.end_timestamp > latestEvent.end_timestamp ||
      (occ.end_timestamp === latestEvent.end_timestamp &&
        occ.start_timestamp > latestEvent.start_timestamp)
    ) {
      latestEvent = occ;
    }
  }

  const mergedBusy = mergeIntervals(busyIntervals);
  for (const busy of mergedBusy) {
    let cursor = busy.start;
    while (cursor < busy.end) {
      const dayBounds = getLocalDayBounds(cursor, timezone);
      const segEnd = Math.min(busy.end, dayBounds.end);
      const segMinutes = Math.max(0, Math.round((segEnd - cursor) / 60_000));
      const dateKey = formatZonedDate(cursor, timezone);
      dailyMinutes.set(dateKey, (dailyMinutes.get(dateKey) ?? 0) + segMinutes);
      cursor = segEnd;
    }
  }
  const totalBusyMinutes = Math.round(
    mergedBusy.reduce((acc, slot) => acc + (slot.end - slot.start), 0) / 60_000
  );
  const totalRangeMinutes = Math.max(1, (rangeEnd - rangeStart) / 60_000);
  const busyLoadRatio = Math.round((totalBusyMinutes / totalRangeMinutes) * 10_000) / 10_000;
  const conflictPairCount = findConflictsInRange(
    scopedEvents,
    rangeStart,
    rangeEnd,
    timezone
  ).length;

  let busiestDate: { date: string; minutes: number } | undefined;
  for (const [date, minutes] of dailyMinutes.entries()) {
    if (
      !busiestDate ||
      minutes > busiestDate.minutes ||
      (minutes === busiestDate.minutes && date < busiestDate.date)
    ) {
      busiestDate = { date, minutes };
    }
  }

  const earliestEvent = active[0];

  return {
    totalEvents: active.length,
    allDayCount,
    timedEventCount,
    completedCount,
    totalBusyMinutes,
    conflictPairCount,
    busyLoadRatio,
    categoryBreakdown,
    ...(busiestDate ? { busiestDate } : {}),
    ...(earliestEvent ? { earliestEvent } : {}),
    ...(latestEvent ? { latestEvent } : {})
  };
}

/**
 * Search events and expanded occurrences matching time bounds, category, status, and sanitized keyword.
 */
export function searchEvents(
  events: CalendarEvent[],
  options: SearchEventsOptions
): ExpandedEventOccurrence[] {
  const timezone = options.timezone ?? DEFAULT_TIMEZONE;
  const includeCancelled =
    options.includeCancelled ?? options.status === 'CANCELLED';
  const includeDeleted = options.includeDeleted ?? false;
  const sanitizedKeyword = sanitizeSearchKeyword(options.keyword);
  const keywordLower = sanitizedKeyword?.toLowerCase() ?? '';

  const filteredByMeta = events.filter(event => {
    if (!includeDeleted && event.is_deleted === 1) {
      return false;
    }
    if (!includeCancelled && event.status === 'CANCELLED') {
      return false;
    }
    if (options.categoryId && event.category_id !== options.categoryId) {
      return false;
    }
    if (options.status && event.status !== options.status) {
      return false;
    }
    if (keywordLower.length > 0 && !matchesEventKeyword(event, keywordLower)) {
      return false;
    }
    return true;
  });

  let results: ExpandedEventOccurrence[] = [];

  if (options.startTimestamp !== undefined && options.endTimestamp !== undefined) {
    results = expandOccurrencesInternal(
      filteredByMeta,
      options.startTimestamp,
      options.endTimestamp,
      {
        includeCancelled,
        includeDeleted,
        timezone
      }
    );
  } else {
    for (const event of filteredByMeta) {
      const range = event.is_all_day
        ? normalizeAllDayRange(event.start_timestamp, event.end_timestamp, timezone)
        : { start: event.start_timestamp, end: event.end_timestamp };

      if (options.startTimestamp !== undefined && range.end <= options.startTimestamp) {
        continue;
      }
      if (options.endTimestamp !== undefined && range.start >= options.endTimestamp) {
        continue;
      }
      results.push({
        event,
        start_timestamp: range.start,
        end_timestamp: range.end,
        is_recurrence: false
      });
    }

    results.sort(
      (a, b) =>
        a.start_timestamp - b.start_timestamp ||
        a.end_timestamp - b.end_timestamp ||
        a.event.id.localeCompare(b.event.id)
    );
  }

  if (options.limit !== undefined && options.limit >= 0) {
    return results.slice(0, options.limit);
  }
  return results;
}
