import type { CalendarEvent } from '../models/event';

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
  static exportToIcs(events: CalendarEvent[]): string {
    const lines: string[] = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//FlexCal Studio//Blocko Calendar//CN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH'
    ];

    for (const ev of events) {
      if (ev.is_deleted === 1) continue;

      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${ev.id}`);
      lines.push(`DTSTAMP:${this.formatIcsDateTime(ev.updated_at || ev.created_at)}`);
      lines.push(`DTSTART:${this.formatIcsDateTime(ev.start_timestamp)}`);
      lines.push(`DTEND:${this.formatIcsDateTime(ev.end_timestamp)}`);
      lines.push(`SUMMARY:${ev.title.replace(/\n/g, ' ')}`);

      if (ev.notes) {
        lines.push(`DESCRIPTION:${ev.notes.replace(/\n/g, '\\n')}`);
      }

      if (ev.rrule) {
        lines.push(`RRULE:${ev.rrule}`);
      }

      lines.push(`STATUS:${ev.status}`);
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
