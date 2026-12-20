import { getNextOccurrenceStart, type CalendarEvent } from '@blocko/core';
import { notificationAdapter } from './services';

function isEventActive(event: CalendarEvent): boolean {
  return event.status !== 'CANCELLED' && event.status !== 'COMPLETED' && event.is_deleted !== 1;
}

let reminderUpdates = Promise.resolve();
export function syncOccurrenceReminders(event: CalendarEvent, previous: CalendarEvent = event): void {
  const snapshot = structuredClone(event);
  const previousSnapshot = structuredClone(previous);
  reminderUpdates = reminderUpdates.then(async () => {
    await cancelEventReminders(previousSnapshot);
    await scheduleEventReminders(snapshot);
  }).catch(err => console.warn('[Desktop] Occurrence reminder update failed:', err));
}

export async function scheduleEventReminders(event: CalendarEvent): Promise<void> {
  if (!isEventActive(event) || !event.reminders || event.reminders.length === 0) return;
  const now = Date.now();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  for (const [index, reminder] of event.reminders.entries()) {
    const offset = reminder.minutes_before * 60_000;
    const start = getNextOccurrenceStart(event, now + offset, timezone);
    if (start === undefined) continue;
    try {
      await notificationAdapter.schedule({
        id: index === 0 ? `remind-${event.id}` : `remind-${event.id}-${reminder.minutes_before}`,
        title: `日程提醒: ${event.title}`,
        body: `即将于 ${new Date(start).toLocaleTimeString()} 开始`,
        triggerTimestamp: start - offset,
        extra: { eventId: event.id, occurrenceStart: start }
      });
    } catch (err) {
      console.warn('[Desktop] Notification schedule failed:', err);
    }
  }
}

export async function cancelEventReminders(event: CalendarEvent): Promise<void> {
  const reminders = event.reminders ?? [];
  const ids = [`remind-${event.id}`, ...reminders.slice(1).map(r => `remind-${event.id}-${r.minutes_before}`)];
  for (const id of ids) {
    try { await notificationAdapter.cancel(id); }
    catch (err) { console.warn('[Desktop] Notification cancellation failed:', err); }
  }
}
