import { TimelineEventItem } from '@blocko/ui';
import type { EventSlice, SkinManifest } from '@blocko/core';
import { CalendarEvent, TemporalEntity } from '@blocko/core';
import {
  CalendarAppContext,
  CalendarViewType,
  ActivePreviewState,
  calendarTimezone,
  expandCalendarOccurrences,
  getCategoryColor,
  getWeekRange
} from '../calendar-state';
import { getSkinById, defaultLightSkin } from '../../adapters/builtin-skins';

export const TIMELINE_PAD_TOP = 12;

export interface ViewRendererHandlers {
  onSelectDate: (dateKey: string, y: number, m: number, d: number) => void;
  onOpenCreateModal: (dateKey: string, minute?: number) => void;
  onOpenEditModal: (evt: CalendarEvent) => void;
  onRefreshView: () => void;
}

export function getActiveSkinManifest(ctx: CalendarAppContext): SkinManifest {
  if (ctx.activeSkinManifest) return ctx.activeSkinManifest;
  const skinId =
    ctx.activeSkinId ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('blocko_active_skin_id') : null) ||
    'default-light';
  return getSkinById(skinId)?.manifest || defaultLightSkin.manifest;
}

export function createSvgElement<T extends SVGElement = SVGElement>(tag: string): T {
  if (typeof document !== 'undefined' && typeof document.createElementNS === 'function') {
    return document.createElementNS('http://www.w3.org/2000/svg', tag) as T;
  }
  return document.createElement(tag) as unknown as T;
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
      timezone: calendarTimezone,
      rrule: e.rrule,
      reminders: e.reminders,
      notes: e.notes
    }
  };
  if (e.notes) entity.excerpt = e.notes;
  return entity;
}

export function createSingleEventSlice(
  evt: CalendarEvent,
  timeText: string,
  laneIndex = 0,
  laneTotal = 1
): EventSlice {
  return {
    slice_id: `${evt.id}_slice`,
    entity: toTemporalEntity(evt),
    phase: 'single',
    is_main: true,
    tense: 'now',
    progress: '1/1',
    geometry: {
      start_ratio: 0,
      duration_ratio: 1,
      lane_index: laneIndex,
      lane_total: laneTotal,
      time_text: timeText
    }
  };
}

export type TimelineSlicePhase = 'single' | 'start' | 'middle' | 'end';

export interface TimelineTimedItem extends TimelineEventItem {
  event: CalendarEvent;
  phase: TimelineSlicePhase;
  isMultiDay: boolean;
  isZeroDuration: boolean;
}

export interface TimelineAllDayItem {
  id: string;
  title: string;
  event: CalendarEvent;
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
    const occurrences = expandCalendarOccurrences(evt, windowStart, windowEnd);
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
      const occurrence = evt.rrule ? { ...evt, start_timestamp: evStart, end_timestamp: evEnd } : evt;
      const isZeroOrNegative = evEnd <= evStart;

      // Intersection check with [dayStart, nextDayStart)
      if (isZeroOrNegative) {
        if (evStart < dayStart || evStart >= nextDayStart) continue;
      } else {
        // Excludes exact midnight ends (evEnd === dayStart) and next-day starts (evStart === nextDayStart)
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

      if (evt.is_all_day || coversFullDay) {
        allDay.push({
          id: evt.id,
          title: evt.title,
          event: occurrence,
          phase,
          isMultiDay,
          isSpanBanner: !evt.is_all_day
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
        event: occurrence,
        phase,
        isMultiDay,
        isZeroDuration: isZeroOrNegative
      });
    }
  }

  return { allDay, timed };
}

export function buildTimelineItems(dayDate: Date | string, dayEvts: CalendarEvent[]): TimelineTimedItem[];
export function buildTimelineItems(dayEvts: CalendarEvent[]): TimelineTimedItem[];
export function buildTimelineItems(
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
  scrollContainer: HTMLElement | null
): HTMLElement | null {
  let strip = document.getElementById(stripId);
  if (!strip) {
    const parent = headerBar.parentNode;
    if (!parent) return null;
    strip = document.createElement('div');
    strip.id = stripId;
    strip.className = `timeline-allday-strip ${extraClass}`;
    const headerWithAfter = headerBar as HTMLElement & { after?: (...nodes: Node[]) => void };
    if (typeof headerWithAfter.after === 'function') {
      headerWithAfter.after(strip);
    } else if (scrollContainer && typeof parent.insertBefore === 'function') {
      parent.insertBefore(strip, scrollContainer);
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
  chip.className = 'timeline-allday-chip blocko-allday-slice';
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
  chip.style.backgroundColor = 'var(--card-bg, var(--bg-surface, #ffffff))';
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
  badge.className = 'timeline-allday-badge';
  badge.textContent = badgeText;

  const titleEl = document.createElement('span');
  titleEl.className = 'timeline-allday-title';
  titleEl.textContent = item.title;

  chip.appendChild(badge);
  chip.appendChild(titleEl);
  chip.title = `${item.title} (${badgeText})`;
  return chip;
}

interface PreviewSpecConfig {
  enabled?: boolean;
  teleport?: boolean;
  anchor_mode?: string;
  placement?: string;
  offset?: [number, number] | { x?: number; y?: number };
  toggle_on_reclick?: boolean;
  interactive_preview?: {
    toggle_on_reclick?: boolean;
  };
}

interface ViewPreviewRoot extends PreviewSpecConfig {
  day_preview?: PreviewSpecConfig;
  month_preview?: PreviewSpecConfig;
  event_preview?: PreviewSpecConfig;
}

interface ViewConfig {
  preview?: ViewPreviewRoot;
  day_preview?: PreviewSpecConfig;
  month_preview?: PreviewSpecConfig;
  event_preview?: PreviewSpecConfig;
  navigation_jump?: {
    enabled?: boolean;
    trigger?: string;
    target_view?: string;
  };
}

export function getViewConfig(manifest: SkinManifest, view: CalendarViewType): ViewConfig | undefined {
  return (manifest?.views as Record<string, ViewConfig | undefined> | undefined)?.[view];
}

export function getPreviewSpec(
  manifest: SkinManifest,
  view: CalendarViewType,
  level: 'day' | 'month' | 'event'
): PreviewSpecConfig | undefined {
  const viewCfg = getViewConfig(manifest, view);
  if (!viewCfg) return undefined;
  const previewRoot = viewCfg.preview;
  if (level === 'day') {
    return previewRoot?.day_preview ?? viewCfg.day_preview ?? previewRoot?.interactive_preview ?? previewRoot;
  }
  if (level === 'month') {
    return previewRoot?.month_preview ?? viewCfg.month_preview ?? previewRoot?.interactive_preview ?? previewRoot;
  }
  return previewRoot?.event_preview ?? viewCfg.event_preview ?? previewRoot?.interactive_preview ?? previewRoot;
}

export function getToggleOnReclick(manifest: SkinManifest, view: CalendarViewType, level: 'day' | 'month' | 'event'): boolean {
  const viewCfg = getViewConfig(manifest, view);
  const spec = getPreviewSpec(manifest, view, level);
  return (
    spec?.toggle_on_reclick ??
    spec?.interactive_preview?.toggle_on_reclick ??
    viewCfg?.preview?.interactive_preview?.toggle_on_reclick ??
    true
  );
}

export function getNavigationJumpTarget(
  manifest: SkinManifest,
  currentView: CalendarViewType,
  fallback: CalendarViewType
): CalendarViewType | null {
  const jumpConfig = getViewConfig(manifest, currentView)?.navigation_jump;
  if (jumpConfig?.enabled === false || jumpConfig?.trigger === 'none') {
    return null;
  }
  const tv = jumpConfig?.target_view;
  if (tv === 'year' || tv === 'month' || tv === 'week' || tv === 'day') {
    return tv;
  }
  return fallback;
}

export function clearTargetPreviewAttributes() {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('[data-slot-preview-active="true"]').forEach((el) => {
    el.setAttribute('data-slot-preview-active', 'false');
    el.removeAttribute('data-preview-active');
  });
  document.querySelectorAll('[data-month-preview-active="true"]').forEach((el) => {
    el.setAttribute('data-month-preview-active', 'false');
    el.removeAttribute('data-preview-active');
  });
  document.querySelectorAll('.part-inline-preview-mount').forEach((el) => {
    el.replaceChildren();
  });
}

export function syncTargetPreviewAttributes(preview: NonNullable<ActivePreviewState>) {
  clearTargetPreviewAttributes();
  if (typeof document === 'undefined') return;
  if (preview.type === 'day') {
    document.querySelectorAll(`[data-slot-id="${preview.dateKey}"]`).forEach((el) => {
      el.setAttribute('data-slot-preview-active', 'true');
    });
  } else if (preview.type === 'month') {
    document.querySelectorAll(`[data-month="${preview.month}"]`).forEach((el) => {
      el.setAttribute('data-month-preview-active', 'true');
    });
  } else if (preview.type === 'event') {
    document.querySelectorAll(`[data-entity-id="${preview.eventId}"]`).forEach((el) => {
      el.setAttribute('data-preview-active', 'true');
    });
  }
}

export function applyAnchorMetadata(
  previewHost: HTMLElement,
  manifest: SkinManifest,
  view: CalendarViewType,
  level: 'day' | 'month' | 'event',
  anchorEl?: HTMLElement | null
) {
  const cfg = getPreviewSpec(manifest, view, level);
  const anchorMode = cfg?.anchor_mode || 'viewport_dock';
  const placement = cfg?.placement || 'right';
  const offsetX =
    Array.isArray(cfg?.offset) && typeof cfg.offset[0] === 'number'
      ? cfg.offset[0]
      : !Array.isArray(cfg?.offset) && typeof cfg?.offset?.x === 'number'
        ? cfg.offset.x
        : 0;
  const offsetY =
    Array.isArray(cfg?.offset) && typeof cfg.offset[1] === 'number'
      ? cfg.offset[1]
      : !Array.isArray(cfg?.offset) && typeof cfg?.offset?.y === 'number'
        ? cfg.offset.y
        : 0;

  previewHost.setAttribute('data-anchor-mode', anchorMode);
  previewHost.setAttribute('data-anchor-placement', placement);

  if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') {
    const rect = anchorEl.getBoundingClientRect();
    previewHost.style.setProperty('--anchor-x', `${Math.round(rect.left + offsetX)}px`);
    previewHost.style.setProperty('--anchor-y', `${Math.round(rect.top + offsetY)}px`);
    previewHost.style.setProperty('--anchor-width', `${Math.round(rect.width)}px`);
    previewHost.style.setProperty('--anchor-height', `${Math.round(rect.height)}px`);
  }
}

type AttrElement = Element & {
  attributes?: NamedNodeMap | Record<string, string | undefined>;
  dataset?: DOMStringMap;
};

function getElementAttr(el: AttrElement, attr: string, datasetKey: string): string | null | undefined {
  if (typeof el.getAttribute === 'function') {
    return el.getAttribute(attr);
  }
  const attrs = el.attributes as Record<string, string | undefined> | undefined;
  return attrs?.[attr] ?? el.dataset?.[datasetKey];
}

function setSelectedClass(el: Element, isSelected: boolean) {
  if (isSelected) {
    el.classList.add('selected');
  } else {
    el.classList.remove('selected');
  }
}

/**
 * DOM Selection Outline Updaters
 * Ensures the focus/selection ring ("光框指引") is immediately updated with 0ms delay on click
 */
export function updateActiveSelectionDOM(dateKey: string) {
  const monthGrid = document.getElementById('calendar-month-grid');
  if (monthGrid) {
    monthGrid.querySelectorAll('.calendar-cell').forEach((c) => {
      setSelectedClass(c, getElementAttr(c, 'data-slot-id', 'slotId') === dateKey);
    });
    monthGrid.querySelectorAll('.blocko-slot').forEach((c) => {
      setSelectedClass(c, getElementAttr(c, 'data-slot-id', 'slotId') === dateKey);
    });
  }

  const weekHeaderBar = document.getElementById('week-header-bar');
  if (weekHeaderBar) {
    weekHeaderBar.querySelectorAll('.week-header-item').forEach((h) => {
      setSelectedClass(h, getElementAttr(h, 'data-date-key', 'dateKey') === dateKey);
    });
  }
}

export function updateActiveMonthSelectionDOM(month: number | null) {
  const container = document.getElementById('year-months-grid');
  if (!container) return;
  container.querySelectorAll('.year-month-card').forEach((c) => {
    const m = getElementAttr(c, 'data-month', 'month');
    setSelectedClass(c, month !== null && m === String(month));
  });
}

export function updatePeriodLabel(ctx: CalendarAppContext) {
  const label = document.getElementById('current-period-label');
  if (!label) return;

  if (ctx.currentView === 'year') {
    label.textContent = `${ctx.currentYear}年`;
  } else if (ctx.currentView === 'month') {
    label.textContent = `${ctx.currentYear}年 ${String(ctx.currentMonth).padStart(2, '0')}月`;
  } else if (ctx.currentView === 'week') {
    const [startD, endD] = getWeekRange(ctx.currentYear, ctx.currentMonth, ctx.currentDay);
    const sStr = `${startD.getMonth() + 1}/${startD.getDate()}`;
    const eStr = `${endD.getMonth() + 1}/${endD.getDate()}`;
    label.textContent = startD.getFullYear() === endD.getFullYear()
      ? `${startD.getFullYear()}年 ${sStr} - ${eStr}`
      : `${startD.getFullYear()}/${sStr} – ${endD.getFullYear()}/${eStr}`;
  } else if (ctx.currentView === 'day') {
    label.textContent = `${ctx.currentYear}年${ctx.currentMonth}月${ctx.currentDay}日`;
  }
}
