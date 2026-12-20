import { tzlib_get_ical_block } from 'timezones-ical-library';
import { fromZonedWallClockMs, toZonedWallClockMs } from '../calendar/timezone';
import type { CalendarEvent } from '../models/event';

function escapeIcsText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\r\n|\r|\n/g, '\\n').replace(/[;,]/g, '\\$&');
}

function exportZone(timezone?: string): { name: string; parameter: string; component: string } | undefined {
  if (!timezone) return;
  try {
    const name = new Intl.DateTimeFormat('en', { timeZone: timezone }).resolvedOptions().timeZone;
    if (name === 'UTC' || name === 'Etc/UTC') return;
    const block = tzlib_get_ical_block(name);
    if (Array.isArray(block) && block[0] && block[1]) {
      return { name, parameter: ';' + block[1], component: block[0] };
    }
  } catch {
    // Unknown or unavailable source zone: retain the original absolute timestamps.
  }
}

// Zoned DTSTART requires a UTC UNTIL. Older rules can contain a wall-clock
// cutoff; the expander interprets a bare date as local midnight.
function exportRule(rule: string, timezone?: string): string {
  const value = rule.replace(/^RRULE:/i, '');
  if (!timezone) return value;
  return value.replace(/(^|;)UNTIL=(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2}))?(?=;|$)/i,
    (_, prefix: string, y: string, m: string, d: string, h = '00', min = '00', s = '00') => {
      const wall = Date.UTC(+y, +m - 1, +d, +h, +min, +s);
      return prefix + 'UNTIL=' + CalendarExporter.formatIcsDateTime(fromZonedWallClockMs(wall, timezone));
    });
}

export class CalendarExporter {
  /**
   * Formats UTC timestamp into RFC 5545 iCalendar UTC string format: YYYYMMDDTHHMMSSZ
   */
  static formatIcsDateTime(timestamp: number): string {
    const d = new Date(timestamp);
    const pad = (n: number) => String(n).padStart(2, '0');
    return (
      d.getUTCFullYear() +
      pad(d.getUTCMonth() + 1) +
      pad(d.getUTCDate()) +
      'T' +
      pad(d.getUTCHours()) +
      pad(d.getUTCMinutes()) +
      pad(d.getUTCSeconds()) +
      'Z'
    );
  }

  /**
   * Exports an array of CalendarEvent items into standard RFC 5545 iCalendar (.ics) string.
   */
  static exportToIcs(events: CalendarEvent[], timezone?: string): string {
    const lines: string[] = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//FlexCal Studio//Blocko Calendar//CN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH'
    ];

    const activeEvents = events.filter(event => !event.is_deleted);
    const overridesBySeries = new Map<string, Set<number>>();
    for (const event of activeEvents) {
      if (event.rrule && !event.recurrence?.parent_id) overridesBySeries.set(event.id, new Set());
    }

    const overrides = new Map<string, { parentId: string; originalStart: number }>();
    for (const event of activeEvents) {
      const { parent_id: parentId, original_start: originalStart } = event.recurrence ?? {};
      if (!parentId || typeof originalStart !== 'number' || !Number.isFinite(new Date(originalStart).getTime())) continue;
      const starts = overridesBySeries.get(parentId);
      if (starts) {
        starts.add(originalStart);
        overrides.set(event.id, { parentId, originalStart });
      }
    }

    const timedSeries = new Set(activeEvents.filter(e => e.rrule && !e.is_all_day && !e.recurrence?.parent_id).map(e => e.id));
    const zone = timedSeries.size ? exportZone(timezone) : undefined;
    if (zone) lines.push(zone.component);
    for (const ev of activeEvents) {
      const override = overrides.get(ev.id);
      const zoned = zone && timedSeries.has(override?.parentId ?? ev.id) ? zone : undefined;
      const parameter = zoned?.parameter ?? '';
      const stamp = (t: number) => zoned
        ? this.formatIcsDateTime(toZonedWallClockMs(t, zoned.name)).slice(0, -1)
        : this.formatIcsDateTime(t);
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${override?.parentId ?? ev.id}`);
      if (override) lines.push(`RECURRENCE-ID${parameter}:${stamp(override.originalStart)}`);
      lines.push(`DTSTAMP:${this.formatIcsDateTime(ev.updated_at || ev.created_at)}`);
      lines.push(`DTSTART${parameter}:${stamp(ev.start_timestamp)}`);
      lines.push(`DTEND${parameter}:${stamp(ev.end_timestamp)}`);
      lines.push(`SUMMARY:${escapeIcsText(ev.title)}`);

      if (ev.notes) {
        lines.push(`DESCRIPTION:${escapeIcsText(ev.notes)}`);
      }

      if (ev.rrule && !override) {
        lines.push(`RRULE:${exportRule(ev.rrule, zoned?.name)}`);
        // A live replacement claims its original slot via RECURRENCE-ID. EXDATE is for skips.
        const replaced = overridesBySeries.get(ev.id);
        const skipped = ev.recurrence?.excluded_starts?.filter(start => !replaced?.has(start));
        if (skipped?.length) {
          lines.push(`EXDATE${parameter}:${skipped.map(stamp).join(',')}`);
        }
      }

      lines.push(`STATUS:${ev.status}`);
      for (const reminder of ev.reminders) {
        lines.push('BEGIN:VALARM', 'ACTION:DISPLAY',
          `DESCRIPTION:${escapeIcsText(ev.title)}`,
          `TRIGGER:${reminder.minutes_before ? '-' : ''}PT${reminder.minutes_before}M`, 'END:VALARM');
      }
      lines.push('END:VEVENT');
    }

    lines.push('END:VCALENDAR');
    return lines.join('\r\n') + '\r\n';
  }

  /**
   * Exports full data to portable GDPR JSON format.
   */
  static exportToJson(data: { events: CalendarEvent[]; categories?: unknown[]; blocks?: unknown[] }): string {
    return JSON.stringify(
      {
        version: '1.0.0',
        exportedAt: new Date().toISOString(),
        ...data
      },
      null,
      2
    );
  }
}
