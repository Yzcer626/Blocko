import { CalendarEvent, expandOccurrences } from '@blocko/core';

export type CalendarViewType = 'day' | 'week' | 'month' | 'year';

export interface CalendarAppContext {
  currentYear: number;
  currentMonth: number;
  currentDay: number;
  currentView: CalendarViewType;
  selectedDateKey: string;
  expandedWeekDayKey: string | null;
  events: CalendarEvent[];
  editingEventId: string | null;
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
      const occurrences = expandOccurrences(evt, dayStart, dayEnd);
      if (occurrences.length > 0) {
        dayMatches.push(evt);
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
      return { bg: '#eff6ff', border: '#2563eb' };
    case 'life':
      return { bg: '#f0fdf4', border: '#10b981' };
    case 'dev':
      return { bg: '#faf5ff', border: '#8b5cf6' };
    case 'health':
      return { bg: '#fffbeb', border: '#f59e0b' };
    default:
      return { bg: '#f1f5f9', border: '#64748b' };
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
