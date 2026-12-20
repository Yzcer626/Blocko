export const DEFAULT_TIMEZONE = 'Asia/Shanghai' as const;

export interface ZonedDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  /** ISO 8601 weekday: Monday = 1 ... Sunday = 7 */
  weekday: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function getFormatter(timezone: string): Intl.DateTimeFormat {
  let fmt = formatterCache.get(timezone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    });
    formatterCache.set(timezone, fmt);
  }
  return fmt;
}

/**
 * Extract calendar and wall-clock parts of a UTC timestamp in an IANA timezone.
 */
export function getZonedParts(
  timestamp: number,
  timezone: string = DEFAULT_TIMEZONE
): ZonedDateTimeParts {
  const parts = getFormatter(timezone).formatToParts(new Date(timestamp));
  let year = 0;
  let month = 1;
  let day = 1;
  let hour = 0;
  let minute = 0;
  let second = 0;

  for (const part of parts) {
    switch (part.type) {
      case 'year':
        year = Number(part.value);
        break;
      case 'month':
        month = Number(part.value);
        break;
      case 'day':
        day = Number(part.value);
        break;
      case 'hour':
        hour = Number(part.value) % 24;
        break;
      case 'minute':
        minute = Number(part.value);
        break;
      case 'second':
        second = Number(part.value);
        break;
    }
  }

  const utcDay = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  const weekday = utcDay === 0 ? 7 : utcDay;

  return { year, month, day, hour, minute, second, weekday };
}

/**
 * Shift a real UTC timestamp into pseudo-UTC milliseconds matching the target timezone's wall clock.
 * Useful for libraries like `rrule` that interpret Date UTC fields as wall-clock values.
 */
export function toZonedWallClockMs(
  timestamp: number,
  timezone: string = DEFAULT_TIMEZONE
): number {
  const p = getZonedParts(timestamp, timezone);
  const ms = ((timestamp % 1000) + 1000) % 1000;
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, ms);
}

/**
 * Convert pseudo-UTC wall-clock milliseconds in `timezone` back into a real UTC timestamp.
 */
export function fromZonedWallClockMs(
  wallClockMs: number,
  timezone: string = DEFAULT_TIMEZONE
): number {
  const ms = ((wallClockMs % 1000) + 1000) % 1000;
  const targetWithoutMs = wallClockMs - ms;
  let candidate = wallClockMs;

  for (let i = 0; i < 3; i++) {
    const p = getZonedParts(candidate, timezone);
    const actualWithoutMs = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, 0);
    const diff = targetWithoutMs - actualWithoutMs;
    if (diff === 0) {
      break;
    }
    candidate += diff;
  }

  return candidate;
}

/**
 * Convert explicit wall-clock date/time components in `timezone` into a real UTC timestamp.
 */
export function zonedComponentsToTimestamp(
  year: number,
  month: number,
  day: number,
  hour: number = 0,
  minute: number = 0,
  second: number = 0,
  millisecond: number = 0,
  timezone: string = DEFAULT_TIMEZONE
): number {
  return fromZonedWallClockMs(
    Date.UTC(year, month - 1, day, hour, minute, second, millisecond),
    timezone
  );
}

/**
 * Validate and parse a `YYYY-MM-DD` string into numeric calendar components.
 */
export function parseIsoDateComponents(dateStr: string): {
  year: number;
  month: number;
  day: number;
} | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() + 1 !== month ||
    probe.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/**
 * Return half-open `[start, end)` UTC bounds for the local calendar day in `timezone`.
 */
export function getLocalDayBounds(
  timestampOrDateStr: number | string,
  timezone: string = DEFAULT_TIMEZONE
): { start: number; end: number } {
  let year: number;
  let month: number;
  let day: number;

  if (typeof timestampOrDateStr === 'string') {
    const parsed = parseIsoDateComponents(timestampOrDateStr);
    if (!parsed) {
      throw new Error(`Invalid ISO calendar date: ${timestampOrDateStr}`);
    }
    year = parsed.year;
    month = parsed.month;
    day = parsed.day;
  } else {
    const parts = getZonedParts(timestampOrDateStr, timezone);
    year = parts.year;
    month = parts.month;
    day = parts.day;
  }

  const start = zonedComponentsToTimestamp(year, month, day, 0, 0, 0, 0, timezone);
  const end = zonedComponentsToTimestamp(year, month, day + 1, 0, 0, 0, 0, timezone);
  return { start, end };
}

/**
 * Format a UTC timestamp as `YYYY-MM-DD` in `timezone`.
 */
export function formatZonedDate(
  timestamp: number,
  timezone: string = DEFAULT_TIMEZONE
): string {
  const p = getZonedParts(timestamp, timezone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(p.year).padStart(4, '0')}-${pad(p.month)}-${pad(p.day)}`;
}

/**
 * Format a UTC timestamp as `YYYY-MM-DD HH:mm` in `timezone`.
 */
export function formatZonedDateTime(
  timestamp: number,
  timezone: string = DEFAULT_TIMEZONE
): string {
  const p = getZonedParts(timestamp, timezone);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(p.year).padStart(4, '0')}-${pad(p.month)}-${pad(p.day)} ${pad(p.hour)}:${pad(p.minute)}`;
}
