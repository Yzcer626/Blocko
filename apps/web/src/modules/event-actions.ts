import { excludeOccurrence, getRecurringSeries as getSeries, materializeOccurrence, type CalendarEvent } from '@blocko/core';
import { expandCalendarOccurrences, type CalendarAppContext } from './calendar-state';
import { commitEventChanges } from './event-store';
import { notificationScheduler } from './services';

const MAX_SET_TIMEOUT_MS = 2_147_483_647;
function cancelEventReminders(evt: CalendarEvent) {
  notificationScheduler.cancel(`remind-${evt.id}`).catch(() => {});
  if (evt.reminders && evt.reminders.length > 0) {
    for (const r of evt.reminders) {
      notificationScheduler.cancel(`remind-${evt.id}-${r.minutes_before}`).catch(() => {});
    }
  }
}

function getNextReminderStartTimestamp(evt: CalendarEvent, now: number): number | undefined {
  if (!evt.rrule) return evt.start_timestamp;
  try {
    // The scheduler can only queue timers inside this horizon. Starting at now
    // also avoids resurrecting an excluded first occurrence of a future series.
    const upcoming = expandCalendarOccurrences(evt, now, now + MAX_SET_TIMEOUT_MS + Math.max(0, ...evt.reminders.map(r => r.minutes_before * 60000)));
    return upcoming.find(occ => occ.start_timestamp > now)?.start_timestamp;
  } catch {
    return undefined;
  }
}

export function syncEventReminders(evt: CalendarEvent) {
  cancelEventReminders(evt);
  if (evt.is_deleted === 1 || evt.status !== 'CONFIRMED' || !evt.reminders || evt.reminders.length === 0) {
    return;
  }
  const now = Date.now();
  const nextStart = getNextReminderStartTimestamp(evt, now);
  if (nextStart === undefined) return;
  evt.reminders.forEach((r, idx) => {
    const triggerTime = nextStart - r.minutes_before * 60 * 1000;
    if (triggerTime > now && triggerTime - now <= MAX_SET_TIMEOUT_MS) {
      notificationScheduler
        .schedule({
          id: idx === 0 ? `remind-${evt.id}` : `remind-${evt.id}-${r.minutes_before}`,
          title: `日程提醒: ${evt.title}`,
          body: `即将于 ${new Date(nextStart).toLocaleTimeString()} 开始`,
          triggerTimestamp: triggerTime
        })
        .catch(() => {});
    }
  });
}


export { getSeries };

export function editableOccurrence(events: CalendarEvent[], event: CalendarEvent, remind = syncEventReminders): CalendarEvent {
  return materializeOccurrence(events, event, remind);
}

/** Keep detached instance overrides, while inheriting changed series fields that they never overrode. */
export function updateSeries(events: CalendarEvent[], current: CalendarEvent, next: CalendarEvent, remind = syncEventReminders) {
  const shift = next.start_timestamp - current.start_timestamp;
  const oldDuration = current.end_timestamp - current.start_timestamp;
  const durationDelta = next.end_timestamp - next.start_timestamp - oldDuration;
  if (current.recurrence?.excluded_starts && shift) {
    current.recurrence.excluded_starts = current.recurrence.excluded_starts.map(start => start + shift);
  }
  for (const child of events) {
    const link = child.recurrence;
    if (link?.parent_id !== current.id || link.original_start === undefined || child.is_deleted) continue;
    if (child.title === current.title) child.title = next.title;
    if (child.notes === current.notes) child.notes = next.notes;
    if (child.category_id === current.category_id) child.category_id = next.category_id;
    if (child.is_all_day === current.is_all_day) child.is_all_day = next.is_all_day;
    if (JSON.stringify(child.reminders) === JSON.stringify(current.reminders)) child.reminders = next.reminders;
    const startShift = child.start_timestamp === link.original_start ? shift : 0;
    const inheritsDuration = child.end_timestamp - child.start_timestamp === oldDuration;
    child.start_timestamp += startShift;
    child.end_timestamp += startShift + (inheritsDuration ? durationDelta : 0);
    if (next.rrule) link.original_start += shift;
    else child.recurrence = undefined;
    child.updated_at = Date.now();
    remind(child);
  }
  if (!next.rrule) current.recurrence = undefined;
}

export async function editCalendarEvent(ctx: CalendarAppContext, event: CalendarEvent, refresh: () => void,
  edit: (target: CalendarEvent) => void) {
  const before = ctx.events;
  const edited = structuredClone(before);
  const reminders: CalendarEvent[] = [];
  const target = editableOccurrence(edited, event, row => reminders.push(row));
  edit(target);
  target.updated_at = Date.now();
  if (!await saveCalendarAction(ctx, before, edited, refresh)) return;
  if (ctx.activePreview?.type === 'event') ctx.activePreview = { type: 'event', eventId: target.id };
  reminders.forEach(syncEventReminders);
  syncEventReminders(target);
  refresh();
}

export function toggleOccurrence(ctx: CalendarAppContext, event: CalendarEvent, refresh: () => void) {
  if (event.status === 'CANCELLED') return;
  return editCalendarEvent(ctx, event, refresh, target => {
    target.status = target.status === 'COMPLETED' ? 'CONFIRMED' : 'COMPLETED';
  });
}

async function saveCalendarAction(ctx: CalendarAppContext, before: CalendarEvent[], after: CalendarEvent[], refresh: () => void) {
  try {
    await commitEventChanges(ctx, before, after);
    return true;
  } catch (error) {
    refresh();
    window.alert(error instanceof Error ? error.message : '保存失败，请重试。');
    return false;
  }
}

export async function deleteCalendarEvent(
  ctx: CalendarAppContext, event: CalendarEvent, scope: 'occurrence' | 'series', refresh: () => void,
  before = ctx.events
): Promise<boolean> {
  const edited = structuredClone(before);
  const series = getSeries(edited, event);
  if (series && scope === 'series' && !window.confirm('删除整个系列及其中所有实例？')) return false;
  const wholeSeries = series && scope === 'series';
  const excludedStart = series && !wholeSeries && event.id === series.id ? event.start_timestamp : undefined;
  const removed = edited.filter(e => !e.is_deleted && (
    wholeSeries ? e.id === series.id || e.recurrence?.parent_id === series.id :
    excludedStart === undefined && e.id === event.id
  ));
  if (excludedStart !== undefined && series) {
    excludeOccurrence(series, excludedStart);
  }
  const deletedAt = Date.now();
  for (const item of removed) {
    item.is_deleted = 1;
    item.updated_at = deletedAt;
  }
  if (!await saveCalendarAction(ctx, before, edited, refresh)) return false;
  if (series && excludedStart !== undefined) syncEventReminders(series);
  removed.forEach(cancelEventReminders);
  if (ctx.activePreview?.type === 'event') ctx.activePreview = null;
  refresh();

  const notice = document.getElementById('event-undo-notice');
  if (!notice) return true;
  const undo = document.createElement('button');
  undo.type = 'button';
  undo.className = 'btn btn-ghost';
  undo.textContent = '撤销';
  notice.replaceChildren(document.createTextNode('已删除日程'), undo);
  notice.hidden = false;
  const timer = setTimeout(() => {
    if (notice.contains(undo)) notice.hidden = true;
  }, 10000);
  undo.addEventListener('click', async () => {
    clearTimeout(timer);
    notice.hidden = true;
    const ids = new Set(removed.map(item => item.id));
    if (series && excludedStart !== undefined) ids.add(series.id);
    const restored = before.filter(item => ids.has(item.id)).map(item => ({ ...item, updated_at: Date.now() }));
    if (!await saveCalendarAction(ctx, edited.filter(item => ids.has(item.id)), restored, refresh)) return;
    restored.forEach(syncEventReminders);
    refresh();
  }, { once: true });
  return true;
}
