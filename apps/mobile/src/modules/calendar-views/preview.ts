import {
  renderDayPreviewDOM,
  renderMonthPreviewDOM,
  renderEventPreviewDOM,
  type DayPreviewContext,
  type MonthPreviewContext
} from '@blocko/ui';
import type { EventSlice, SkinManifest } from '@blocko/core';
import {
  getLunarDateInfo,
  getHolidayStatus,
  buildSlotSlices
} from '@blocko/core';
import {
  CalendarAppContext,
  ActivePreviewState,
  getEventsForDay
} from '../calendar-state';
import { saveStoredEvents } from '../event-store';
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
    const evt = ctx.events.find((x) => x.id === (ctx.activePreview as { type: 'event'; eventId: string }).eventId);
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
      onToggleStatus: () => {
        evt.status = evt.status === 'COMPLETED' ? 'CONFIRMED' : 'COMPLETED';
        saveStoredEvents(ctx.events);
        handlers.onRefreshView();
      },
      onDelete: () => {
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
    const monthEvents = ctx.events.filter(
      (e) =>
        (e.start_timestamp >= startOfMonth && e.start_timestamp <= endOfMonth) ||
        (e.end_timestamp >= startOfMonth && e.end_timestamp <= endOfMonth)
    );
    const completedCount = monthEvents.filter((e) => e.status === 'COMPLETED').length;
    const slices: EventSlice[] = monthEvents.map((e) => ({
      slice_id: `${e.id}_slice`,
      entity: toTemporalEntity(e),
      phase: 'single',
      is_main: true,
      tense: 'now',
      progress: '1/1',
      geometry: { start_ratio: 0, duration_ratio: 1, lane_index: 0, lane_total: 1, time_text: '' }
    }));
    const monthCtx: MonthPreviewContext = {
      monthId,
      year,
      month,
      totalEvents: monthEvents.length,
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
    const dayEvts = getEventsForDay(ctx.events, ctx.activePreview.dateKey);
    const slotStart = new Date(y, m - 1, d, 0, 0, 0).getTime();
    const slotEnd = new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
    const slotCtx = buildSlotSlices(ctx.activePreview.dateKey, slotStart, slotEnd, dayEvts.map(toTemporalEntity));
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
      }
    });
    host.replaceChildren(dom);
  }
}
