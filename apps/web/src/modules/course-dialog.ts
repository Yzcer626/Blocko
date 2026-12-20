import { createCourseDialog } from '@blocko/ui/courses';
import '@blocko/ui/course-dialog.css';
import { calendarTimezone, eventPreview, type CalendarAppContext } from './calendar-state';
import { commitEventChanges } from './event-store';

export function bindCourseDialog(ctx: CalendarAppContext, refresh: () => void) {
  const dialog = createCourseDialog({
    timezone: calendarTimezone,
    save: event => commitEventChanges(ctx, [], [event]),
    onSaved(event) {
      const first = new Date(event.start_timestamp);
      ctx.currentView = 'month';
      ctx.currentYear = first.getFullYear();
      ctx.currentMonth = first.getMonth() + 1;
      ctx.currentDay = first.getDate();
      ctx.selectedDateKey = `${ctx.currentYear}-${String(ctx.currentMonth).padStart(2,'0')}-${String(ctx.currentDay).padStart(2,'0')}`;
      ctx.activePreview = eventPreview(event);
      refresh();
    }
  });
  document.getElementById('btn-course')!.onclick = () => dialog.open();
  return dialog.open;
}
