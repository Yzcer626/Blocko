import { expect, it, vi } from 'vitest';
import type { CalendarEvent } from '@blocko/core';

it('expands Web calendar slots in the browser timezone across a DST transition', async () => {
  const original = Intl.DateTimeFormat;
  const clock = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(function (locale, options) {
    return new original(locale, { timeZone: 'America/New_York', ...options });
  });
  try {
    vi.resetModules();
    const { expandCalendarOccurrences } = await import('../src/modules/calendar-state');
    const first = Date.parse('2026-03-05T14:30Z');
    const event: CalendarEvent = { id: 'x', title: '读书会', start_timestamp: first, end_timestamp: first + 3600000,
      rrule: 'FREQ=WEEKLY;COUNT=2', is_all_day: false, category_id: 'work', status: 'CONFIRMED',
      is_deleted: 0, created_at: 1, updated_at: 1, reminders: [] };
    expect(expandCalendarOccurrences(event, first, first + 8 * 86400000).map(o => o.start_timestamp)).toEqual([
      first, Date.parse('2026-03-12T13:30Z')
    ]);
  } finally {
    clock.mockRestore();
  }
});
