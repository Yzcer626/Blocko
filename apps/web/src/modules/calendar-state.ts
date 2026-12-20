import { CalendarEvent, expandOccurrences } from '@blocko/core';
import type { SkinManifest } from '@blocko/core';

export type CalendarViewType = 'day' | 'week' | 'month' | 'year';

export type ActivePreviewState =
  | { type: 'day'; dateKey: string }
  | { type: 'month'; year: number; month: number }
  | { type: 'event'; eventId: string; occurrenceStart?: number | undefined }
  | null;

export function eventPreview(event: CalendarEvent): Extract<ActivePreviewState, { type: 'event' }> {
  return { type: 'event', eventId: event.id, ...(event.rrule && { occurrenceStart: event.start_timestamp }) };
}

export interface CalendarAppContext {
  currentYear: number;
  currentMonth: number;
  currentDay: number;
  currentView: CalendarViewType;
  selectedDateKey: string;
  expandedWeekDayKey: string | null;
  events: CalendarEvent[];
  editingEventId: string | null;
  activePreview: ActivePreviewState;
  activeSkinId?: string | undefined;
  activeSkinManifest?: SkinManifest | undefined;
}

export const calendarTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

export function expandCalendarOccurrences(event: CalendarEvent, from: number, through: number) {
  return expandOccurrences(event, from, through, calendarTimezone);
}

export function getEventsForDay(events: CalendarEvent[], dateKey: string): CalendarEvent[] {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return [];
  const dayStart = new Date(y, m - 1, d, 0, 0, 0).getTime();
  const dayEnd = new Date(y, m - 1, d, 23, 59, 59, 999).getTime();

  const activeEvents = events.filter((e) => e.is_deleted !== 1);
  const dayMatches: CalendarEvent[] = [];

  for (const evt of activeEvents) {
    if (!evt.rrule) {
      if (evt.start_timestamp <= dayEnd && evt.end_timestamp >= dayStart) {
        dayMatches.push(evt);
      }
    } else {
      const occurrences = expandCalendarOccurrences(evt, dayStart, dayEnd);
      for (const occurrence of occurrences) {
        dayMatches.push({ ...evt, start_timestamp: occurrence.start_timestamp, end_timestamp: occurrence.end_timestamp });
      }
    }
  }
  return dayMatches;
}

export function formatMinutesToTime(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getCategoryColor(cat: string): { bg: string; border: string } {
  switch (cat) {
    case 'work':
      return { bg: 'var(--cat-work-bg, rgba(37, 99, 235, 0.12))', border: 'var(--cat-work-border, #2563eb)' };
    case 'life':
      return { bg: 'var(--cat-life-bg, rgba(16, 185, 129, 0.12))', border: 'var(--cat-life-border, #10b981)' };
    case 'dev':
      return { bg: 'var(--cat-dev-bg, rgba(139, 92, 246, 0.12))', border: 'var(--cat-dev-border, #8b5cf6)' };
    case 'health':
      return { bg: 'var(--cat-health-bg, rgba(245, 158, 11, 0.12))', border: 'var(--cat-health-border, #f59e0b)' };
    default:
      return { bg: 'var(--slice-bg, rgba(100, 116, 139, 0.12))', border: 'var(--primary, #64748b)' };
  }
}

export function getWeekRange(year: number, month: number, day: number): [Date, Date] {
  const d = new Date(year, month - 1, day);
  const dayOfWeek = d.getDay(); // 0 is Sun
  const diffToMonday = (dayOfWeek + 6) % 7;
  const monday = new Date(year, month - 1, day - diffToMonday);
  const sunday = new Date(monday.getTime() + 6 * 86400000);
  return [monday, sunday];
}
