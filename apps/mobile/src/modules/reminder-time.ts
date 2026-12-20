import { getNextOccurrenceStart, type CalendarEvent } from '@blocko/core';
import type { NotificationItem } from '@blocko/pal';
import { MobileSlidingWindowScheduler } from '../adapters/mobile-sliding-scheduler';

export function nextConfiguredReminder(
  event: CalendarEvent, minutesBefore: number, now: number, timezone: string
): NotificationItem | undefined {
  const offset = minutesBefore * 60000;
  // The trigger, not just the occurrence, must still be in the future.
  const start = getNextOccurrenceStart(event, now + offset, timezone);
  if (start === undefined) return;
  const bodyAt = (time: number) => minutesBefore === 0 ? '您的日程时间已到' :
    `即将于 ${new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} 开始`;
  const following = [];
  let cursor = start;
  while (event.rrule && following.length < MobileSlidingWindowScheduler.MAX_SLOTS - 1) {
    const later = getNextOccurrenceStart(event, cursor, timezone);
    if (later === undefined) break;
    following.push({ triggerTimestamp: later - offset, body: bodyAt(later) });
    cursor = later;
  }
  return {
    id: `remind-${event.id}-${minutesBefore}`,
    title: `日程提醒: ${event.title}`,
    body: bodyAt(start),
    ...(following.length && { extra: { following } }),
    triggerTimestamp: start - offset
  };
}
