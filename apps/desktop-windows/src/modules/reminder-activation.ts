import { expandOccurrences } from '@blocko/core';
import type { ActivePreviewState, CalendarAppContext } from './calendar-state';

interface ReminderTarget {
  eventId: string;
  occurrenceStart: number;
}

export function bindReminderActivation(
  state: CalendarAppContext,
  storageReady: Promise<void>,
  open: (preview: NonNullable<ActivePreviewState>) => void
) {
  const native = (window as Window & {
    __TAURI_INTERNALS__?: { invoke<T>(command: string): Promise<T> }
  }).__TAURI_INTERNALS__;
  if (!native) return;
  const consume = async () => {
    await storageReady;
    const target = await native.invoke<ReminderTarget | null>('take_reminder_activation');
    if (!target) return;
    const event = state.events.find(e =>
      e.id === target.eventId && !e.is_deleted && e.status !== 'CANCELLED' && e.status !== 'COMPLETED'
    );
    if (!event) return;
    const start = target.occurrenceStart;
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const occurrence = expandOccurrences(event, start, start, timezone).find(item => item.start_timestamp === start);
    if (!occurrence) return;
    const date = new Date(start);
    state.currentYear = date.getFullYear();
    state.currentMonth = date.getMonth() + 1;
    state.currentDay = date.getDate();
    state.selectedDateKey = [state.currentYear, String(state.currentMonth).padStart(2, '0'), String(state.currentDay).padStart(2, '0')].join('-');
    state.currentView = 'month';
    open({ type: 'event', eventId: event.id, occurrence });
  };
  const onActivation = () => { void consume().catch(err => console.warn('[Desktop] Reminder activation failed:', err)); };
  window.addEventListener('blocko-reminder-open', onActivation);
  onActivation();
}
