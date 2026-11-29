import {
  renderDayPreviewDOM,
  renderMonthPreviewDOM,
  renderEventPreviewDOM,
  type DayPreviewContext,
  type MonthPreviewContext
} from '@blocko/ui';
import type { CalendarEvent, EventSlice, SkinManifest } from '@blocko/core';
import {
  getLunarDateInfo,
  getHolidayStatus,
  buildSlotSlices,
  expandOccurrences
} from '@blocko/core';
import {
  CalendarAppContext,
  ActivePreviewState
} from '../calendar-state';
import { saveStoredEvents } from '../event-store';
import { mobileScheduler } from '../services';
import { MobileViewHandlers, getActiveSkinManifest, toTemporalEntity } from './shared';

let mobilePreviewOpenTimer: ReturnType<typeof setTimeout> | null = null;
let mobilePreviewCloseTimer: ReturnType<typeof setTimeout> | null = null;

export function retractMobilePreview(
  ctx: CalendarAppContext,
  handlers: MobileViewHandlers,
  options?: { immediate?: boolean }
) {
  if (mobilePreviewOpenTimer) {
    clearTimeout(mobilePreviewOpenTimer);
    mobilePreviewOpenTimer = null;
  }
  const host = typeof document !== 'undefined' ? document.getElementById('blocko-global-preview-host') : null;
  if (typeof document !== 'undefined') {
    document.querySelectorAll('[data-slot-preview-active="true"]').forEach((el) => {
      el.setAttribute('data-slot-preview-active', 'false');
    });
    document.querySelectorAll('[data-month-preview-active="true"]').forEach((el) => {
      el.setAttribute('data-month-preview-active', 'false');
    });
  }
  if (options?.immediate || !host || !ctx.activePreview) {
    if (mobilePreviewCloseTimer) {
      clearTimeout(mobilePreviewCloseTimer);
      mobilePreviewCloseTimer = null;
    }
    ctx.activePreview = null;
    if (host) {
      host.setAttribute('data-preview-active', 'false');
      host.setAttribute('data-preview-state', 'closed');
      host.removeAttribute('data-preview-level');
      host.removeAttribute('data-anchor-mode');
      host.replaceChildren();
    }
    return;
  }

  host.setAttribute('data-preview-state', 'closing');
  if (mobilePreviewCloseTimer) clearTimeout(mobilePreviewCloseTimer);
  mobilePreviewCloseTimer = setTimeout(() => {
    ctx.activePreview = null;
    host.setAttribute('data-preview-active', 'false');
    host.setAttribute('data-preview-state', 'closed');
    host.removeAttribute('data-preview-level');
    host.removeAttribute('data-anchor-mode');
    host.replaceChildren();
    mobilePreviewCloseTimer = null;
    handlers.onRefreshView();
  }, 210);
}

interface MobilePreviewSpec {
  enabled?: boolean;
  anchor_mode?: string;
  offset?: [number, number] | { x?: number; y?: number };
}

interface MobileViewPreviewConfig {
  preview?: {
    day_preview?: MobilePreviewSpec;
    month_preview?: MobilePreviewSpec;
    event_preview?: MobilePreviewSpec;
    interactive_preview?: MobilePreviewSpec;
  } & MobilePreviewSpec;
  day_preview?: MobilePreviewSpec;
  month_preview?: MobilePreviewSpec;
  event_preview?: MobilePreviewSpec;
}

function getMobilePreviewSpec(
  manifest: SkinManifest,
  view: CalendarAppContext['currentView'],
  level: 'day' | 'month' | 'event'
): MobilePreviewSpec | undefined {
  const viewCfg = manifest.views?.[view] as MobileViewPreviewConfig | undefined;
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

export function openMobilePreview(
  ctx: CalendarAppContext,
  preview: NonNullable<ActivePreviewState>,
  handlers: MobileViewHandlers
) {
  const host = typeof document !== 'undefined' ? document.getElementById('blocko-global-preview-host') : null;
  if (!host) return;
  const manifest = getActiveSkinManifest(ctx);
  const cfg = getMobilePreviewSpec(manifest, ctx.currentView, preview.type);
  if (cfg?.enabled === false) return;

  if (mobilePreviewOpenTimer) clearTimeout(mobilePreviewOpenTimer);
  if (mobilePreviewCloseTimer) clearTimeout(mobilePreviewCloseTimer);

  ctx.activePreview = preview;
  const anchorMode = cfg?.anchor_mode || 'drawer_bottom';
  const offset = cfg?.offset;
  const offsetX = Array.isArray(offset)
    ? typeof offset[0] === 'number'
      ? offset[0]
      : 0
    : typeof offset?.x === 'number'
      ? offset.x
      : 0;
  const offsetY = Array.isArray(offset)
    ? typeof offset[1] === 'number'
      ? offset[1]
      : 0
    : typeof offset?.y === 'number'
      ? offset.y
      : 0;

  host.setAttribute('data-preview-active', 'true');
  host.setAttribute('data-preview-state', 'opening');
  host.setAttribute('data-preview-level', preview.type);
  host.setAttribute('data-anchor-mode', anchorMode);
  host.style.setProperty('--anchor-offset-x', `${offsetX}px`);
  host.style.setProperty('--anchor-offset-y', `${offsetY}px`);

  if (preview.type === 'day') {
    document.querySelectorAll(`[data-slot-id="${preview.dateKey}"]`).forEach((el) => {
      el.setAttribute('data-slot-preview-active', 'true');
    });
  } else if (preview.type === 'month') {
    document.querySelectorAll(`[data-month="${preview.month}"]`).forEach((el) => {
      el.setAttribute('data-month-preview-active', 'true');
    });
  }

  mobilePreviewOpenTimer = setTimeout(() => {
    if (ctx.activePreview && host.getAttribute('data-preview-state') === 'opening') {
      host.setAttribute('data-preview-state', 'active');
    }
    mobilePreviewOpenTimer = null;
  }, 16);

  renderMobilePreviewHost(ctx, handlers);
}

interface ExpandedEventOccurrence {
  event: CalendarEvent;
  start_timestamp: number;
  end_timestamp: number;
  is_recurrence: boolean;
}

function expandEventsInRange(
  events: CalendarEvent[],
  windowStart: number,
  windowEnd: number
): ExpandedEventOccurrence[] {
  const expanded: ExpandedEventOccurrence[] = [];

  for (const evt of events) {
    if (evt.is_deleted === 1) continue;
    try {
      const occurrences = expandOccurrences(evt, windowStart, windowEnd);
      for (const occ of occurrences) {
        expanded.push({
          event: evt,
          start_timestamp: occ.start_timestamp,
          end_timestamp: occ.end_timestamp,
          is_recurrence: occ.is_recurrence
        });
      }
    } catch {
      if (evt.start_timestamp <= windowEnd && evt.end_timestamp >= windowStart) {
        expanded.push({
          event: evt,
          start_timestamp: evt.start_timestamp,
          end_timestamp: evt.end_timestamp,
          is_recurrence: false
        });
      }
    }
  }

  expanded.sort((a, b) => a.start_timestamp - b.start_timestamp || a.end_timestamp - b.end_timestamp);
  return expanded;
}

function cancelEventReminders(evt: CalendarEvent) {
  mobileScheduler.cancel(`remind-${evt.id}`).catch(() => {});
  if (evt.reminders && evt.reminders.length > 0) {
    for (const r of evt.reminders) {
      mobileScheduler.cancel(`remind-${evt.id}-${r.minutes_before}`).catch(() => {});
    }
  }
}

function getNextReminderStartTimestamp(evt: CalendarEvent, now: number): number {
  if (!evt.rrule || evt.start_timestamp > now) {
    return evt.start_timestamp;
  }
  try {
    const upcoming = expandOccurrences(evt, now, now + 31 * 86_400_000);
    if (upcoming.length > 0 && upcoming[0]) {
      return upcoming[0].start_timestamp;
    }
  } catch {
    // Fallback to base event start timestamp
  }
  return evt.start_timestamp;
}

function syncEventReminders(evt: CalendarEvent) {
  cancelEventReminders(evt);
  if (evt.is_deleted === 1 || evt.status !== 'CONFIRMED' || !evt.reminders || evt.reminders.length === 0) {
    return;
  }
  const now = Date.now();
  const nextStart = getNextReminderStartTimestamp(evt, now);
  for (const r of evt.reminders) {
    let triggerTime = nextStart - r.minutes_before * 60 * 1000;
    if (triggerTime <= now && nextStart > now) {
      triggerTime = nextStart;
    }
    if (triggerTime > now) {
      mobileScheduler
        .schedule({
          id: `remind-${evt.id}-${r.minutes_before}`,
          title: `日程提醒: ${evt.title}`,
          body:
            triggerTime === nextStart
              ? '您的日程时间已到'
              : `即将于 ${new Date(nextStart).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} 开始`,
          triggerTimestamp: triggerTime
        })
        .catch(() => {});
    }
  }
}

function toggleEventStatus(
  ctx: CalendarAppContext,
  eventId: string,
  handlers: MobileViewHandlers
) {
  const targetEvt = ctx.events.find((x) => x.id === eventId && x.is_deleted !== 1);
  if (!targetEvt || targetEvt.status === 'CANCELLED') return;

  targetEvt.status = targetEvt.status === 'COMPLETED' ? 'CONFIRMED' : 'COMPLETED';
  targetEvt.updated_at = Date.now();
  saveStoredEvents(ctx.events);
  syncEventReminders(targetEvt);
  renderMobilePreviewHost(ctx, handlers);
  handlers.onRefreshView();
}

function postponeEvent(
  ctx: CalendarAppContext,
  eventId: string,
  minutes: number,
  handlers: MobileViewHandlers
) {
  if (!Number.isFinite(minutes) || minutes <= 0) return;
  const targetEvt = ctx.events.find((x) => x.id === eventId && x.is_deleted !== 1);
  if (!targetEvt) return;

  const duration = Math.max(0, targetEvt.end_timestamp - targetEvt.start_timestamp);
  const shiftMs = Math.round(minutes) * 60 * 1000;
  targetEvt.start_timestamp += shiftMs;
  targetEvt.end_timestamp = targetEvt.start_timestamp + duration;
  targetEvt.updated_at = Date.now();
  saveStoredEvents(ctx.events);
  syncEventReminders(targetEvt);
  renderMobilePreviewHost(ctx, handlers);
  handlers.onRefreshView();
}

export function renderMobilePreviewHost(ctx: CalendarAppContext, handlers: MobileViewHandlers) {
  const host = typeof document !== 'undefined' ? document.getElementById('blocko-global-preview-host') : null;
  if (!host) return;
  if (!ctx.activePreview) {
    if (host.getAttribute('data-preview-state') !== 'closing') {
      host.setAttribute('data-preview-active', 'false');
      host.setAttribute('data-preview-state', 'closed');
      host.removeAttribute('data-preview-level');
      host.replaceChildren();
    }
    return;
  }

  if (ctx.activePreview.type === 'event') {
    const evt = ctx.events.find(
      (x) => x.id === (ctx.activePreview as { type: 'event'; eventId: string }).eventId && x.is_deleted !== 1
    );
    if (!evt) {
      retractMobilePreview(ctx, handlers, { immediate: true });
      return;
    }
    const sDate = new Date(evt.start_timestamp);
    const eDate = new Date(evt.end_timestamp);
    const timeStr = evt.is_all_day
      ? `${sDate.getFullYear()}-${String(sDate.getMonth() + 1).padStart(2, '0')}-${String(sDate.getDate()).padStart(2, '0')} 全天`
      : `${sDate.getFullYear()}-${String(sDate.getMonth() + 1).padStart(2, '0')}-${String(sDate.getDate()).padStart(2, '0')} ${String(sDate.getHours()).padStart(2, '0')}:${String(sDate.getMinutes()).padStart(2, '0')} - ${String(eDate.getHours()).padStart(2, '0')}:${String(eDate.getMinutes()).padStart(2, '0')}`;

    const slice: EventSlice = {
      slice_id: `${evt.id}_slice`,
      entity: toTemporalEntity(evt),
      phase: 'single',
      is_main: true,
      tense: 'now',
      progress: '1/1',
      geometry: {
        start_ratio: 0,
        duration_ratio: 1,
        lane_index: 0,
        lane_total: 1,
        time_text: timeStr
      }
    };

    const dom = renderEventPreviewDOM(slice, {
      onClose: () => retractMobilePreview(ctx, handlers),
      onOpenEdit: () => {
        retractMobilePreview(ctx, handlers, { immediate: true });
        handlers.onOpenEditModal(evt);
      },
      onToggleStatus: (clickedSlice) => {
        toggleEventStatus(ctx, clickedSlice.entity.id || evt.id, handlers);
      },
      onPostpone: (clickedSlice, minutes) => {
        postponeEvent(ctx, clickedSlice.entity.id || evt.id, minutes, handlers);
      },
      onDelete: () => {
        cancelEventReminders(evt);
        ctx.events = ctx.events.filter((x) => x.id !== evt.id);
        saveStoredEvents(ctx.events);
        retractMobilePreview(ctx, handlers);
      }
    });
    host.replaceChildren(dom);
  } else if (ctx.activePreview.type === 'month') {
    const { year, month } = ctx.activePreview;
    const monthId = `${year}-${String(month).padStart(2, '0')}`;
    const startOfMonth = new Date(year, month - 1, 1).getTime();
    const endOfMonth = new Date(year, month, 0, 23, 59, 59, 999).getTime();
    const monthOccurrences = expandEventsInRange(ctx.events, startOfMonth, endOfMonth);
    const completedCount = monthOccurrences.filter((item) => item.event.status === 'COMPLETED').length;
    const slices: EventSlice[] = monthOccurrences.map((item, idx) => {
      const projectedEvt: CalendarEvent = {
        ...item.event,
        start_timestamp: item.start_timestamp,
        end_timestamp: item.end_timestamp
      };
      const sDate = new Date(item.start_timestamp);
      const eDate = new Date(item.end_timestamp);
      const dayPrefix =
        sDate.getFullYear() === year && sDate.getMonth() + 1 === month
          ? `${sDate.getDate()}日`
          : `${sDate.getMonth() + 1}月${sDate.getDate()}日`;
      const timeStr = projectedEvt.is_all_day
        ? `${dayPrefix} 全天`
        : `${dayPrefix} ${String(sDate.getHours()).padStart(2, '0')}:${String(sDate.getMinutes()).padStart(2, '0')} - ${String(eDate.getHours()).padStart(2, '0')}:${String(eDate.getMinutes()).padStart(2, '0')}`;
      return {
        slice_id: `${item.event.id}_${monthId}_${idx}`,
        entity: toTemporalEntity(projectedEvt),
        phase: 'single',
        is_main: true,
        tense: 'now',
        progress: '1/1',
        geometry: { start_ratio: 0, duration_ratio: 1, lane_index: 0, lane_total: 1, time_text: timeStr }
      };
    });
    const monthCtx: MonthPreviewContext = {
      monthId,
      year,
      month,
      totalEvents: monthOccurrences.length,
      completedEvents: completedCount,
      events: slices
    };
    const dom = renderMonthPreviewDOM(monthCtx, {
      onClose: () => retractMobilePreview(ctx, handlers),
      onOpenEdit: (slice) => {
        const raw = ctx.events.find((x) => x.id === slice.entity.id);
        if (raw) {
          retractMobilePreview(ctx, handlers, { immediate: true });
          handlers.onOpenEditModal(raw);
        }
      }
    });
    host.replaceChildren(dom);
  } else if (ctx.activePreview.type === 'day') {
    const [y, m, d] = ctx.activePreview.dateKey.split('-').map(Number);
    if (!y || !m || !d) return;
    const lunar = getLunarDateInfo(y, m, d);
    const holiday = getHolidayStatus(y, m, d);
    const slotStart = new Date(y, m - 1, d, 0, 0, 0).getTime();
    const slotEnd = new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
    const dayOccurrences = expandEventsInRange(ctx.events, slotStart, slotEnd);
    const dayEntities = dayOccurrences.map((occ) =>
      toTemporalEntity({
        ...occ.event,
        start_timestamp: occ.start_timestamp,
        end_timestamp: occ.end_timestamp
      })
    );
    const slotCtx = buildSlotSlices(ctx.activePreview.dateKey, slotStart, slotEnd, dayEntities);
    const dayCtx: DayPreviewContext = {
      slotId: ctx.activePreview.dateKey,
      dateKey: ctx.activePreview.dateKey,
      lunarText: `${lunar.lunarMonthChinese}${lunar.lunarDayChinese}`,
      ganZhiYear: `${lunar.yearGanZhi}年`,
      shengXiao: lunar.yearShengXiao,
      solarTerm: lunar.solarTerm || undefined,
      holidayText: holiday ? `${holiday.name} (${holiday.isWork ? '需调休补班' : '法定公休放假'})` : undefined,
      isWorkAdjust: holiday?.isWork,
      events: slotCtx.events
    };
    const dom = renderDayPreviewDOM(dayCtx, {
      onClose: () => retractMobilePreview(ctx, handlers),
      onOpenEdit: (slice) => {
        const raw = ctx.events.find((x) => x.id === slice.entity.id);
        if (raw) {
          retractMobilePreview(ctx, handlers, { immediate: true });
          handlers.onOpenEditModal(raw);
        }
      },
      onToggleStatus: (slice) => {
        toggleEventStatus(ctx, slice.entity.id, handlers);
      }
    });
    host.replaceChildren(dom);
  }
}
