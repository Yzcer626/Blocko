import { RRule } from 'rrule';
import type { CalendarEvent } from '../models/event';
import {
  DEFAULT_TIMEZONE,
  fromZonedWallClockMs,
  toZonedWallClockMs
} from '../calendar/timezone';

export interface OccurrenceResult {
  start_timestamp: number;
  end_timestamp: number;
  is_recurrence: boolean;
  original_event_id: string;
}

const MAX_OCCURRENCES_LIMIT = 500;

/** Validate imported recurrence rules before they can reach a calendar view. */
export function isRestorableRecurrence(value: string): boolean {
  try {
    const rule = value.trim().replace(/^RRULE:/i, '');
    if (!/(?:^|;)FREQ=/.test(rule) || /[\r\n]/.test(rule)) return false;
    const options = new RRule(RRule.parseString(rule)).options;
    if (options.bymonth?.some((month) => !Number.isInteger(month) || month < 1 || month > 12)) return false;
    if (options.byhour?.some((hour) => !Number.isInteger(hour) || hour < 0 || hour > 23)) return false;
    if (options.byminute?.some((minute) => !Number.isInteger(minute) || minute < 0 || minute > 59)) return false;
    if (options.bysecond?.some((second) => !Number.isInteger(second) || second < 0 || second > 59)) return false;
    if (!Number.isSafeInteger(options.interval) || options.interval <= 0) return false;
    if (options.count !== null && (!Number.isSafeInteger(options.count) || options.count <= 0)) return false;
    const until = /(?:^|;)UNTIL=([^;]+)/.exec(rule)?.[1];
    if (until) {
      const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?$/.exec(until);
      if (!match) return false;
      const [, year, month, day, hour = '00', minute = '00', second = '00'] = match;
      const iso = `${year}-${month}-${day}T${hour}:${minute}:${second}.000Z`;
      if (new Date(iso).toISOString() !== iso) return false;
    }
    // The calendar expands date ranges on the UI thread. Only bounded rules may
    // produce several occurrences per day, to preserve the expansion limit.
    const highFrequency = options.freq > RRule.DAILY ||
      options.byhour.length * options.byminute.length * options.bysecond.length > 1;
    return !highFrequency || (options.count !== null && options.count <= MAX_OCCURRENCES_LIMIT);
  } catch {
    return false;
  }
}

export class RRuleExpansionLimitError extends Error {
  constructor(limit: number) {
    super(`RRULE 推演实例超出安全熔断上限 (${limit}次)，已强制终止以防主线程假死`);
    this.name = 'RRuleExpansionLimitError';
  }
}

function zonedRule(rrule: string, baseStart: number, timezone: string): RRule {
  // Parse RRULE in target timezone wall-clock space so BYDAY/dtstart stay consistent
  // regardless of host OS timezone.

  try {
    const ruleString = rrule.trim();
    const rawRule = ruleString.startsWith('RRULE:') ? ruleString.substring(6) : ruleString;
    const parsedOptions = RRule.parseString(rawRule);
    parsedOptions.dtstart = new Date(toZonedWallClockMs(baseStart, timezone));
    if (parsedOptions.until instanceof Date && /UNTIL=\d{8}T\d{6}Z/i.test(rawRule)) {
      parsedOptions.until = new Date(
        toZonedWallClockMs(parsedOptions.until.getTime(), timezone)
      );
    }
    return new RRule(parsedOptions);
  } catch (err) {
    throw new Error(`无法解析 RRULE: ${(err as Error).message}`);
  }
}

// The original last scheduled start of an UNTIL rule, including excluded slots.
export function getLastStartBeforeUntil(event: CalendarEvent, timezone: string): number | undefined {
  if (!event.rrule) return;
  const rule = zonedRule(event.rrule, event.start_timestamp, timezone);
  const until = rule.options.until;
  const last = until && rule.before(until, true);
  return last ? fromZonedWallClockMs(last.getTime(), timezone) : undefined;
}

/** Find the next active start for a reminder, skipping individual exclusions. */
export function getNextOccurrenceStart(event: CalendarEvent, after: number, timezone: string = DEFAULT_TIMEZONE): number | undefined {
  if (!event.rrule) return event.start_timestamp > after ? event.start_timestamp : undefined;
  let rule: RRule;
  try {
    rule = zonedRule(event.rrule, event.start_timestamp, timezone);
  } catch {
    // A malformed legacy rule cannot produce a reliable reminder time.
    return undefined;
  }
  const excluded = new Set(event.recurrence?.excluded_starts);
  let cursor = new Date(toZonedWallClockMs(after, timezone));
  for (let next = rule.after(cursor); next; next = rule.after(cursor)) {
    const start = fromZonedWallClockMs(next.getTime(), timezone);
    if (!excluded.has(start) && start > after) return start;
    cursor = next;
  }
  return undefined;
}

/**
 * Expand occurrences of a recurring event within [windowStart, windowEnd]
 * Enforces a strict upper bound of 500 instances to prevent infinite loops.
 */
export function expandOccurrences(
  event: CalendarEvent,
  windowStart: number,
  windowEnd: number,
  timezone: string = DEFAULT_TIMEZONE
): OccurrenceResult[] {
  if (windowStart > windowEnd) {
    throw new Error('windowStart 不能大于 windowEnd');
  }

  const duration = Math.max(0, event.end_timestamp - event.start_timestamp);

  // Non-recurring event
  if (!event.rrule || event.rrule.trim() === '') {
    if (event.start_timestamp <= windowEnd && event.end_timestamp >= windowStart) {
      return [
        {
          start_timestamp: event.start_timestamp,
          end_timestamp: event.end_timestamp,
          is_recurrence: false,
          original_event_id: event.id
        }
      ];
    }
    return [];
  }

  const rule = zonedRule(event.rrule, event.start_timestamp, timezone);

  // Query from (windowStart - duration) so cross-window occurrences starting before
  // windowStart whose duration overlaps [windowStart, windowEnd] are included.
  const queryStart = Math.max(event.start_timestamp, windowStart - duration);
  const startDate = new Date(toZonedWallClockMs(queryStart, timezone));
  const endDate = new Date(toZonedWallClockMs(windowEnd, timezone));

  const matchedDates = rule.between(startDate, endDate, true);

  if (matchedDates.length > MAX_OCCURRENCES_LIMIT) {
    throw new RRuleExpansionLimitError(MAX_OCCURRENCES_LIMIT);
  }

  const excluded = new Set(event.recurrence?.excluded_starts);
  return matchedDates.map(date => fromZonedWallClockMs(date.getTime(), timezone))
    .filter(start => !excluded.has(start))
    .map(occStart => ({
      start_timestamp: occStart,
      end_timestamp: occStart + duration,
      is_recurrence: occStart !== event.start_timestamp,
      original_event_id: event.id
    }));
}
