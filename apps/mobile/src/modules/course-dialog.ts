import { formatZonedDate } from '@blocko/core';
import { createCourseDialog } from '@blocko/ui/courses';
import '@blocko/ui/course-dialog.css';
import '../styles/course-dialog.css';
import { calendarTimezone, type CalendarAppContext } from './calendar-state';
import { openMobilePreview, type MobileViewHandlers } from './calendar-views';
import { commitEventChanges } from './event-store';
import { ensureNotificationPermission, syncAllEventsToScheduler } from './services';

export function bindMobileCourseDialog(ctx: CalendarAppContext, handlers: MobileViewHandlers, refresh: () => void) {
  const dialog = createCourseDialog({
    timezone: calendarTimezone,
    async save(event) {
      await commitEventChanges(ctx, [], [event]);
      if (event.reminders.length) {
        await syncAllEventsToScheduler(ctx.events);
        void ensureNotificationPermission();
      }
    },
    onSaved(event) {
      const first = new Date(event.start_timestamp);
      ctx.currentView = 'month';
      ctx.currentYear = first.getFullYear();
      ctx.currentMonth = first.getMonth() + 1;
      ctx.currentDay = first.getDate();
      ctx.selectedDateKey = formatZonedDate(event.start_timestamp, calendarTimezone);
      refresh();
      openMobilePreview(ctx, { type: 'event', eventId: event.id, occurrenceStart: event.start_timestamp }, handlers, { explicitNavigation: true });
    }
  });

  const viewport = window.visualViewport;
  function fitViewport() {
    if (!viewport) return;
    const style = document.documentElement.style;
    style.setProperty('--course-height', viewport.height + 'px');
    style.setProperty('--course-center', viewport.offsetTop + viewport.height / 2 + 'px');
  }
  viewport?.addEventListener('resize', () => { if (dialog.isOpen()) fitViewport(); });
  viewport?.addEventListener('scroll', () => { if (dialog.isOpen()) fitViewport(); });
  function open(text?: string) {
    fitViewport();
    dialog.open(text);
  }
  document.getElementById('m-btn-course')!.onclick = () => open();
  return { open, isOpen: dialog.isOpen };
}
