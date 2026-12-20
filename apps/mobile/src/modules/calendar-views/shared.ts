import {
  TimelineEventItem,
  PolarGeometryEngine
} from '@blocko/ui';
import type { SkinManifest, TopologyMode } from '@blocko/core';
import {
  CalendarEvent,
  TemporalEntity,
  expandOccurrences
} from '@blocko/core';
import {
  calendarTimezone,
  CalendarAppContext,
  getCategoryColor,
  getWeekRange
} from '../calendar-state';
import { getSkinById, defaultLightSkin } from '../../adapters/builtin-skins';
import { resolveViewTopology } from '../skin-settings';

export interface MobileViewHandlers {
  onSelectDate: (dateKey: string, y: number, m: number, d: number) => void;
  onOpenCreateModal: (dateKey: string, minute?: number) => void;
  onOpenEditModal: (evt: CalendarEvent) => void;
  onRefreshView: () => void;
}

export function updatePeriodLabel(ctx: CalendarAppContext) {
  const label = document.getElementById('m-period-label');
  if (!label) return;

  if (ctx.currentView === 'year') {
    label.textContent = `${ctx.currentYear}年`;
  } else if (ctx.currentView === 'month') {
    label.textContent = `${ctx.currentYear}年 ${String(ctx.currentMonth).padStart(2, '0')}月`;
  } else if (ctx.currentView === 'week') {
    const [startD, endD] = getWeekRange(ctx.currentYear, ctx.currentMonth, ctx.currentDay);
    label.textContent = `${startD.getMonth() + 1}/${startD.getDate()} - ${endD.getMonth() + 1}/${endD.getDate()}`;
  } else if (ctx.currentView === 'day') {
    label.textContent = `${ctx.currentMonth}月${ctx.currentDay}日`;
  }
}

export function createSvgElement<T extends SVGElement = SVGElement>(tag: string): T {
  if (typeof document !== 'undefined' && typeof document.createElementNS === 'function') {
    return document.createElementNS('http://www.w3.org/2000/svg', tag) as T;
  }
  return (typeof document !== 'undefined' ? document.createElement(tag) : {}) as unknown as T;
}

export function toTemporalEntity(e: CalendarEvent): TemporalEntity {
  const catColor = getCategoryColor(e.category_id || 'work');
  const entity: TemporalEntity = {
    id: e.id,
    title: e.title,
    start_at: e.start_timestamp,
    end_at: e.end_timestamp,
    is_all_day: e.is_all_day,
    status: e.status === 'COMPLETED' ? 'completed' : e.status === 'CANCELLED' ? 'cancelled' : 'pending',
    priority: 0,
    color: catColor.border,
    tags: [e.category_id || 'work'],
    metadata: {
      rrule: e.rrule,
      reminders: e.reminders,
      notes: e.notes
    }
  };
  if (e.notes) entity.excerpt = e.notes;
  return entity;
}

export function getActiveSkinManifest(ctx: CalendarAppContext): SkinManifest {
  if (ctx.activeSkinManifest) return ctx.activeSkinManifest;
  const domSkinId =
    typeof document !== 'undefined' ? document?.documentElement?.getAttribute?.('data-skin') : null;
  const skinId =
    ctx.activeSkinId ||
    domSkinId ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('blocko_mobile_skin_id') : null) ||
    'default-light';
  return getSkinById(skinId)?.manifest || defaultLightSkin.manifest;
}

export function getActiveViewTopology(ctx: CalendarAppContext, view = ctx.currentView): TopologyMode {
  return resolveViewTopology(getActiveSkinManifest(ctx), view || 'month');
}

export function isRadialRingSkin(ctx: CalendarAppContext): boolean {
  return getActiveViewTopology(ctx, ctx.currentView || 'month') === 'radial_ring';
}

export type TimelineSlicePhase = 'single' | 'start' | 'middle' | 'end';

export interface TimelineTimedItem extends TimelineEventItem {
  event: CalendarEvent;
  occurrenceStart: number;
  phase: TimelineSlicePhase;
  isMultiDay: boolean;
  isZeroDuration: boolean;
}

export interface TimelineAllDayItem {
  id: string;
  title: string;
  event: CalendarEvent;
  occurrenceStart: number;
  phase: TimelineSlicePhase;
  isMultiDay: boolean;
  /** True when rendered in the all-day banner because a timed multi-day/24h event covers the entire day */
  isSpanBanner: boolean;
}

export interface PartitionedDayTimeline {
  allDay: TimelineAllDayItem[];
  timed: TimelineTimedItem[];
}

export function parseDayWindow(dayDate: Date | string): { dayStart: number; nextDayStart: number } {
  let y: number;
  let m: number;
  let d: number;
  if (typeof dayDate === 'string') {
    const parts = dayDate.split('-').map(Number);
    y = parts[0] || 1970;
    m = parts[1] || 1;
    d = parts[2] || 1;
  } else {
    y = dayDate.getFullYear();
    m = dayDate.getMonth() + 1;
    d = dayDate.getDate();
  }
  const dayStart = new Date(y, m - 1, d, 0, 0, 0, 0).getTime();
  const nextDayStart = new Date(y, m - 1, d + 1, 0, 0, 0, 0).getTime();
  return { dayStart, nextDayStart };
}

function resolveEventIntervalsForDay(
  evt: CalendarEvent,
  dayStart: number,
  nextDayStart: number
): Array<{ start: number; end: number }> {
  if (!evt.rrule || evt.rrule.trim() === '') {
    return [{ start: evt.start_timestamp, end: evt.end_timestamp }];
  }

  const duration = Math.max(0, evt.end_timestamp - evt.start_timestamp);
  const lookback = Math.min(duration, 31 * 86400000);
  const windowStart = dayStart - lookback;
  const windowEnd = nextDayStart - 1;

  try {
    const occurrences = expandOccurrences(evt, windowStart, windowEnd, calendarTimezone);
    const seen = new Set<string>();
    const result: Array<{ start: number; end: number }> = [];
    for (const occ of occurrences) {
      const key = `${occ.start_timestamp}:${occ.end_timestamp}`;
      if (!seen.has(key)) {
        seen.add(key);
        result.push({ start: occ.start_timestamp, end: occ.end_timestamp });
      }
    }
    return result;
  } catch {
    return [{ start: evt.start_timestamp, end: evt.end_timestamp }];
  }
}

/**
 * Partition events for a target calendar day into:
 * - `allDay`: explicit all-day events (`is_all_day === true`) plus full-day (24h / middle multi-day) spans
 * - `timed`: day-window-clipped timed slices for the 24h vertical timeline
 *
 * Rules:
 * - Exact midnight endings from a prior day (`evEnd === dayStart` when `evStart < evEnd`) produce no phantom block.
 * - Multi-day timed events clip cleanly to `[startMin..1440]` on the first day, all-day banner on full middle days,
 *   and `[0..endMin]` on the final day.
 * - The 30-minute minimum visual fallback applies ONLY to true single-day zero-duration point events (`evEnd <= evStart`).
 */
export function partitionDayTimelineEvents(
  dayDate: Date | string,
  dayEvts: CalendarEvent[]
): PartitionedDayTimeline {
  const { dayStart, nextDayStart } = parseDayWindow(dayDate);
  const allDay: TimelineAllDayItem[] = [];
  const timed: TimelineTimedItem[] = [];

  for (const evt of dayEvts) {
    if (evt.is_deleted === 1) continue;

    const intervals = resolveEventIntervalsForDay(evt, dayStart, nextDayStart);
    for (const { start: evStart, end: evEnd } of intervals) {
      const isZeroOrNegative = evEnd <= evStart;

      if (isZeroOrNegative) {
        if (evStart < dayStart || evStart >= nextDayStart) continue;
      } else {
        if (evStart >= nextDayStart || evEnd <= dayStart) continue;
      }

      const startsBeforeDay = evStart < dayStart;
      const endsAfterDay = evEnd > nextDayStart;
      const coversFullDay = !isZeroOrNegative && evStart <= dayStart && evEnd >= nextDayStart - 1000;
      const isMultiDay = startsBeforeDay || endsAfterDay;
      const phase: TimelineSlicePhase =
        startsBeforeDay && endsAfterDay
          ? 'middle'
          : startsBeforeDay
            ? 'end'
            : endsAfterDay
              ? 'start'
              : 'single';

      const isExplicitAllDay = Boolean(evt.is_all_day);
      if (isExplicitAllDay || coversFullDay) {
        allDay.push({
          id: evt.id,
          title: evt.title,
          event: evt,
          occurrenceStart: evStart,
          phase,
          isMultiDay,
          isSpanBanner: !isExplicitAllDay
        });
        continue;
      }

      const clippedStart = Math.max(evStart, dayStart);
      const clippedEnd = Math.min(evEnd, nextDayStart);

      let startMin: number;
      if (clippedStart <= dayStart) {
        startMin = 0;
      } else {
        const sDate = new Date(clippedStart);
        startMin = sDate.getHours() * 60 + sDate.getMinutes();
      }

      let endMin: number;
      if (isZeroOrNegative) {
        endMin = Math.min(1440, startMin + 30);
      } else if (clippedEnd >= nextDayStart) {
        endMin = 1440;
      } else {
        const eDate = new Date(clippedEnd);
        endMin = eDate.getHours() * 60 + eDate.getMinutes();
        if ((eDate.getSeconds() > 0 || eDate.getMilliseconds() > 0) && endMin < 1440) {
          endMin = Math.min(1440, endMin + 1);
        }
        if (endMin <= startMin) {
          endMin = Math.min(1440, startMin + 1);
        }
      }

      timed.push({
        id: evt.id,
        title: evt.title,
        startMinute: startMin,
        endMinute: endMin,
        event: evt,
        occurrenceStart: evStart,
        phase,
        isMultiDay,
        isZeroDuration: isZeroOrNegative
      });
    }
  }

  return { allDay, timed };
}

export function eventsToTimelineItems(dayDate: Date | string, dayEvts: CalendarEvent[]): TimelineTimedItem[];
export function eventsToTimelineItems(dayEvts: CalendarEvent[]): TimelineTimedItem[];
export function eventsToTimelineItems(
  dayDateOrEvents: Date | string | CalendarEvent[],
  maybeEvents?: CalendarEvent[]
): TimelineTimedItem[] {
  if (Array.isArray(dayDateOrEvents)) {
    const items: TimelineTimedItem[] = [];
    for (const evt of dayDateOrEvents) {
      const refDate = new Date(evt.start_timestamp);
      items.push(...partitionDayTimelineEvents(refDate, [evt]).timed);
    }
    return items;
  }
  return partitionDayTimelineEvents(dayDateOrEvents, maybeEvents ?? []).timed;
}

export function ensureAllDayStripElement(
  stripId: string,
  extraClass: string,
  headerBar: HTMLElement,
  nextSiblingEl: HTMLElement | null
): HTMLElement | null {
  let strip = document.getElementById(stripId);
  if (!strip) {
    const parent = headerBar.parentNode;
    if (!parent) return null;
    strip = document.createElement('div');
    strip.id = stripId;
    strip.className = `m-timeline-allday-strip ${extraClass}`;
    const headerWithAfter = headerBar as HTMLElement & { after?: (...nodes: Node[]) => void };
    if (typeof headerWithAfter.after === 'function') {
      headerWithAfter.after(strip);
    } else if (nextSiblingEl && typeof parent.insertBefore === 'function') {
      parent.insertBefore(strip, nextSiblingEl);
    } else {
      parent.appendChild(strip);
    }
  }
  return strip;
}

export function hideAllDayStripElement(stripId: string) {
  const strip = document.getElementById(stripId);
  if (!strip) return;
  strip.replaceChildren();
  strip.style.display = 'none';
  strip.setAttribute('data-has-events', 'false');
}

export function createAllDayChipElement(item: TimelineAllDayItem, dateKey: string): HTMLElement {
  const catColor = getCategoryColor(item.event.category_id || 'work');
  const chip = document.createElement('div');
  chip.className = 'm-timeline-allday-chip blocko-allday-slice';
  chip.setAttribute('data-entity-id', item.event.id);
  chip.setAttribute('data-slice-id', `${item.event.id}_allday_${dateKey}`);
  chip.setAttribute('data-phase', item.phase);
  chip.setAttribute('data-allday-kind', item.isSpanBanner ? 'multiday-span' : 'allday');
  chip.setAttribute(
    'data-status',
    item.event.status === 'COMPLETED' ? 'completed' : item.event.status === 'CANCELLED' ? 'cancelled' : 'pending'
  );
  chip.setAttribute('data-preview-active', 'false');
  chip.style.borderLeftColor = catColor.border;
  chip.style.backgroundColor = 'var(--m-card, var(--card-bg, #ffffff))';
  chip.style.backgroundImage = `linear-gradient(${catColor.bg}, ${catColor.bg})`;
  chip.style.backgroundRepeat = 'no-repeat';

  const badgeText = item.isSpanBanner
    ? '跨天'
    : item.isMultiDay
      ? item.phase === 'start'
        ? '全天·起'
        : item.phase === 'end'
          ? '全天·止'
          : '全天·续'
      : '全天';

  const badge = document.createElement('span');
  badge.className = 'm-timeline-allday-badge';
  badge.textContent = badgeText;

  const titleEl = document.createElement('span');
  titleEl.className = 'm-timeline-allday-title';
  titleEl.textContent = item.title;

  chip.appendChild(badge);
  chip.appendChild(titleEl);
  chip.title = `${item.title} (${badgeText})`;
  return chip;
}

export function createTimeTokenElement(timeStr: string, timeHtml: string): HTMLElement {
  const timeDiv = document.createElement('div');
  timeDiv.className = 'm-evt-time';
  const tokenMatches = timeHtml.match(/<div class="m-time-token">([^<]*)<\/div>/g);
  if (tokenMatches) {
    tokenMatches.forEach((rawTok) => {
      const tokText = rawTok.replace(/<\/?div[^>]*>/g, '');
      const tokEl = document.createElement('div');
      tokEl.className = 'm-time-token';
      tokEl.textContent = tokText;
      timeDiv.appendChild(tokEl);
    });
  } else {
    timeDiv.textContent = timeStr;
  }
  return timeDiv;
}

export function formatDateKeyFromDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export { PolarGeometryEngine };
