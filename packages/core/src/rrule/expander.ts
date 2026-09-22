import { RRule } from 'rrule';
import type { CalendarEvent } from '../models/event';

export interface OccurrenceResult {
  start_timestamp: number;
  end_timestamp: number;
  is_recurrence: boolean;
  original_event_id: string;
}

const MAX_OCCURRENCES_LIMIT = 500;

export class RRuleExpansionLimitError extends Error {
  constructor(limit: number) {
    super(`RRULE 推演实例超出安全熔断上限 (${limit}次)，已强制终止以防主线程假死`);
    this.name = 'RRuleExpansionLimitError';
  }
}

/**
 * Expand occurrences of a recurring event within [windowStart, windowEnd]
 * Enforces a strict upper bound of 500 instances to prevent infinite loops.
 */
export function expandOccurrences(
  event: CalendarEvent,
  windowStart: number,
  windowEnd: number
): OccurrenceResult[] {
  if (windowStart > windowEnd) {
    throw new Error('windowStart 不能大于 windowEnd');
  }

  const duration = event.end_timestamp - event.start_timestamp;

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

  // Parse RRULE
  let rule: RRule;
  try {
    const dtstart = new Date(event.start_timestamp);
    // If rrule string starts with RRULE:, strip or handle properly
    const ruleString = event.rrule.trim();
    const parsedOptions = RRule.parseString(
      ruleString.startsWith('RRULE:') ? ruleString.substring(6) : ruleString
    );
    parsedOptions.dtstart = dtstart;
    rule = new RRule(parsedOptions);
  } catch (err) {
    throw new Error(`无法解析 RRULE: ${(err as Error).message}`);
  }

  const startDate = new Date(windowStart);
  const endDate = new Date(windowEnd);

  // We query occurrences between start and end
  // Defensively count iterations
  const matchedDates = rule.between(startDate, endDate, true);

  if (matchedDates.length > MAX_OCCURRENCES_LIMIT) {
    throw new RRuleExpansionLimitError(MAX_OCCURRENCES_LIMIT);
  }

  return matchedDates.map(date => {
    const occStart = date.getTime();
    return {
      start_timestamp: occStart,
      end_timestamp: occStart + duration,
      is_recurrence: occStart !== event.start_timestamp,
      original_event_id: event.id
    };
  });
}
