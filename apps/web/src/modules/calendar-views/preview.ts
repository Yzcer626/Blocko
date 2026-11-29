import {
  renderDayPreviewDOM,
  renderMonthPreviewDOM,
  renderEventPreviewDOM,
  DayPreviewContext,
  MonthPreviewContext
} from '@blocko/ui';
import type { CalendarEvent, EventSlice } from '@blocko/core';
import { getLunarDateInfo, getHolidayStatus, buildSlotSlices, expandOccurrences } from '@blocko/core';
import { CalendarAppContext, CalendarViewType, ActivePreviewState } from '../calendar-state';
import { saveStoredEvents } from '../event-store';
import { notificationScheduler } from '../services';
import {
  ViewRendererHandlers,
  applyAnchorMetadata,
  clearTargetPreviewAttributes,
  createSingleEventSlice,
  getActiveSkinManifest,
  getPreviewSpec,
  getToggleOnReclick,
  getViewConfig,
  syncTargetPreviewAttributes,
  toTemporalEntity,
  updateActiveMonthSelectionDOM,
  updateActiveSelectionDOM
} from './shared';

interface PendingClickState {
  targetKey: string;
  timestamp: number;
  timer: ReturnType<typeof setTimeout>;
  onSingleClick: () => void;
  onDoubleClick?: () => void;
}

let pendingClick: PendingClickState | null = null;
let lastDoubleClickedTimestamp = 0;
let openingAnimationTimer: ReturnType<typeof setTimeout> | null = null;
let closingAnimationTimer: ReturnType<typeof setTimeout> | null = null;
let lastPreviewAnchorEl: HTMLElement | null = null;

export function getLastDoubleClickedTimestamp(): number {
  return lastDoubleClickedTimestamp;
}

export function cancelPendingClick() {
  if (pendingClick) {
    clearTimeout(pendingClick.timer);
    pendingClick = null;
  }
}

export function cancelPendingPreviewRetract() {
  cancelPendingClick();
}

export function cancelOpeningAnimation() {
  if (openingAnimationTimer) {
    clearTimeout(openingAnimationTimer);
    openingAnimationTimer = null;
  }
}

export function cancelClosingAnimation() {
  if (closingAnimationTimer) {
    clearTimeout(closingAnimationTimer);
    closingAnimationTimer = null;
  }
}

export function linearGridOpenPreview(
  ctx: CalendarAppContext,
  preview: NonNullable<ActivePreviewState>,
  handlers: ViewRendererHandlers
) {
  cancelPendingPreviewRetract();
  cancelOpeningAnimation();
  cancelClosingAnimation();

  const manifest = getActiveSkinManifest(ctx);
  const cfg = getPreviewSpec(manifest, ctx.currentView, preview.type);
  if (cfg?.enabled === false) return;

  ctx.activePreview = preview;
  syncTargetPreviewAttributes(preview);

  if (preview.type === 'day') {
    ctx.selectedDateKey = preview.dateKey;
    const [y, m, d] = preview.dateKey.split('-').map(Number);
    if (y && m && d) {
      ctx.currentYear = y;
      ctx.currentMonth = m;
      ctx.currentDay = d;
    }
    updateActiveSelectionDOM(preview.dateKey);
  } else if (preview.type === 'month') {
    updateActiveMonthSelectionDOM(preview.month);
  }

  const teleport = cfg?.teleport ?? true;
  const mainEl = document.getElementById('blocko-main');
  const previewHost = document.getElementById('blocko-global-preview-host');

  if (teleport && mainEl && previewHost) {
    applyAnchorMetadata(previewHost, manifest, ctx.currentView, preview.type, lastPreviewAnchorEl);
    mainEl.setAttribute('data-preview-active', 'true');
    previewHost.setAttribute('data-preview-active', 'true');
    mainEl.setAttribute('data-preview-state', 'opening');
    previewHost.setAttribute('data-preview-state', 'opening');
    openingAnimationTimer = setTimeout(() => {
      if (ctx.activePreview && mainEl.getAttribute('data-preview-state') === 'opening') {
        mainEl.setAttribute('data-preview-state', 'active');
        previewHost.setAttribute('data-preview-state', 'active');
      }
      openingAnimationTimer = null;
    }, 16);
  }

  renderSidebarDetails(ctx, handlers);
}

export function linearGridRetractPreview(
  ctx: CalendarAppContext,
  handlers: ViewRendererHandlers,
  options?: { immediate?: boolean }
) {
  cancelPendingPreviewRetract();
  cancelOpeningAnimation();

  const mainEl = document.getElementById('blocko-main');
  const previewHost = document.getElementById('blocko-global-preview-host');

  if (ctx.activePreview?.type === 'month') {
    updateActiveMonthSelectionDOM(null);
  }
  clearTargetPreviewAttributes();
  lastPreviewAnchorEl = null;

  if (options?.immediate || !mainEl || !previewHost || !ctx.activePreview) {
    cancelClosingAnimation();
    ctx.activePreview = null;
    if (mainEl && previewHost) {
      mainEl.setAttribute('data-preview-active', 'false');
      previewHost.setAttribute('data-preview-active', 'false');
      mainEl.setAttribute('data-preview-state', 'closed');
      previewHost.setAttribute('data-preview-state', 'closed');
      previewHost.removeAttribute('data-preview-level');
      previewHost.removeAttribute('data-anchor-mode');
      previewHost.replaceChildren();
    }
    handlers.onRefreshView();
    return;
  }

  if (mainEl.getAttribute('data-preview-state') === 'closing') {
    return;
  }

  cancelClosingAnimation();
  mainEl.setAttribute('data-preview-state', 'closing');
  previewHost.setAttribute('data-preview-state', 'closing');

  closingAnimationTimer = setTimeout(() => {
    ctx.activePreview = null;
    mainEl.setAttribute('data-preview-active', 'false');
    previewHost.setAttribute('data-preview-active', 'false');
    mainEl.setAttribute('data-preview-state', 'closed');
    previewHost.setAttribute('data-preview-state', 'closed');
    previewHost.removeAttribute('data-preview-level');
    previewHost.removeAttribute('data-anchor-mode');
    previewHost.replaceChildren();
    closingAnimationTimer = null;
    handlers.onRefreshView();
  }, 210);
}

export function linearGridTogglePreview(
  ctx: CalendarAppContext,
  preview: NonNullable<ActivePreviewState>,
  handlers: ViewRendererHandlers,
  targetKey: string,
  e?: MouseEvent,
  allowToggle = true,
  onOpen?: () => void,
  onDoubleClick?: () => void
) {
  const now = Date.now();
  const anchorCandidate = (e?.currentTarget as HTMLElement | null) || null;
  if (anchorCandidate) {
    lastPreviewAnchorEl = anchorCandidate;
  }

  if (pendingClick && pendingClick.targetKey === targetKey && now - pendingClick.timestamp <= 150) {
    const onDbl = pendingClick.onDoubleClick || onDoubleClick;
    clearTimeout(pendingClick.timer);
    pendingClick = null;
    lastDoubleClickedTimestamp = now;
    if (onDbl) {
      onDbl();
    }
    return;
  }

  cancelPendingClick();

  const manifest = getActiveSkinManifest(ctx);
  const viewJump = getViewConfig(manifest, ctx.currentView)?.navigation_jump;
  const effectiveAllowToggle = getToggleOnReclick(manifest, ctx.currentView, preview.type) && allowToggle;

  const executeSingleClick = () => {
    pendingClick = null;
    if (viewJump?.enabled !== false && (viewJump?.trigger === 'click' || viewJump?.trigger === 'single_click') && onDoubleClick) {
      onDoubleClick();
      return;
    }

    const isCurrentActive =
      (preview.type === 'day' && ctx.activePreview?.type === 'day' && ctx.activePreview.dateKey === preview.dateKey) ||
      (preview.type === 'month' && ctx.activePreview?.type === 'month' && ctx.activePreview.year === preview.year && ctx.activePreview.month === preview.month) ||
      (preview.type === 'event' && ctx.activePreview?.type === 'event' && ctx.activePreview.eventId === preview.eventId);

    const mainEl = document.getElementById('blocko-main');
    const isClosing = mainEl?.getAttribute('data-preview-state') === 'closing';

    if (isCurrentActive && !isClosing && effectiveAllowToggle) {
      cancelPendingPreviewRetract();
      linearGridRetractPreview(ctx, handlers);
    } else {
      onOpen?.();
      linearGridOpenPreview(ctx, preview, handlers);
    }
  };

  if (!onDoubleClick) {
    executeSingleClick();
    return;
  }

  const timer = setTimeout(() => {
    executeSingleClick();
  }, 150);

  pendingClick = {
    targetKey,
    timestamp: now,
    timer,
    onSingleClick: executeSingleClick,
    onDoubleClick
  };
}

export function linearGridJumpView(
  ctx: CalendarAppContext,
  targetView: CalendarViewType,
  handlers: ViewRendererHandlers
) {
  cancelPendingClick();
  cancelOpeningAnimation();
  cancelClosingAnimation();
  linearGridRetractPreview(ctx, handlers, { immediate: true });
  ctx.currentView = targetView;
  handlers.onRefreshView();
}

const MAX_SET_TIMEOUT_MS = 2_147_483_647;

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
  notificationScheduler.cancel(`remind-${evt.id}`).catch(() => {});
  if (evt.reminders && evt.reminders.length > 0) {
    for (const r of evt.reminders) {
      notificationScheduler.cancel(`remind-${evt.id}-${r.minutes_before}`).catch(() => {});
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

function toggleEventStatus(
  ctx: CalendarAppContext,
  eventId: string,
  handlers: ViewRendererHandlers
) {
  const targetEvt = ctx.events.find((x) => x.id === eventId && x.is_deleted !== 1);
  if (!targetEvt || targetEvt.status === 'CANCELLED') return;

  targetEvt.status = targetEvt.status === 'COMPLETED' ? 'CONFIRMED' : 'COMPLETED';
  targetEvt.updated_at = Date.now();
  saveStoredEvents(ctx.events);
  syncEventReminders(targetEvt);
  renderSidebarDetails(ctx, handlers);
  handlers.onRefreshView();
}

function postponeEvent(
  ctx: CalendarAppContext,
  eventId: string,
  minutes: number,
  handlers: ViewRendererHandlers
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
  renderSidebarDetails(ctx, handlers);
  handlers.onRefreshView();
}

function buildPreviewElement(
  ctx: CalendarAppContext,
  handlers: ViewRendererHandlers
): { level: 'day' | 'month' | 'event'; dom: HTMLElement } | null {
  if (!ctx.activePreview) return null;

  if (ctx.activePreview.type === 'day') {
    const [y, m, d] = ctx.activePreview.dateKey.split('-').map(Number);
    if (!y || !m || !d) return null;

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
    const holidayDesc = holiday ? `${holiday.name} (${holiday.isWork ? '需调休补班' : '法定公休放假'})` : undefined;

    const dayCtx: DayPreviewContext = {
      slotId: ctx.activePreview.dateKey,
      dateKey: ctx.activePreview.dateKey,
      lunarText: `${lunar.lunarMonthChinese}${lunar.lunarDayChinese}`,
      ganZhiYear: `${lunar.yearGanZhi}年`,
      shengXiao: lunar.yearShengXiao,
      solarTerm: lunar.solarTerm || undefined,
      holidayText: holidayDesc,
      isWorkAdjust: holiday?.isWork,
      events: slotCtx.events
    };

    const dayDom = renderDayPreviewDOM(dayCtx, {
      onClose: () => linearGridRetractPreview(ctx, handlers),
      onOpenEdit: (slice) => {
        const raw = ctx.events.find((x) => x.id === slice.entity.id);
        if (raw) handlers.onOpenEditModal(raw);
      },
      onToggleStatus: (slice) => {
        toggleEventStatus(ctx, slice.entity.id, handlers);
      }
    });
    return { level: 'day', dom: dayDom };
  }

  if (ctx.activePreview.type === 'month') {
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
      const slice = createSingleEventSlice(projectedEvt, timeStr);
      return {
        ...slice,
        slice_id: `${item.event.id}_${monthId}_${idx}`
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

    const monthDom = renderMonthPreviewDOM(monthCtx, {
      onClose: () => linearGridRetractPreview(ctx, handlers),
      onOpenEdit: (slice) => {
        const raw = ctx.events.find((x) => x.id === slice.entity.id);
        if (raw) handlers.onOpenEditModal(raw);
      }
    });
    return { level: 'month', dom: monthDom };
  }

  const activeEventId = ctx.activePreview.eventId;
  const targetEvt = ctx.events.find((x) => x.id === activeEventId && x.is_deleted !== 1);
  if (!targetEvt) return null;

  const sDate = new Date(targetEvt.start_timestamp);
  const eDate = new Date(targetEvt.end_timestamp);
  const timeStr = targetEvt.is_all_day
    ? `${sDate.getFullYear()}-${String(sDate.getMonth() + 1).padStart(2, '0')}-${String(sDate.getDate()).padStart(2, '0')} 全天`
    : `${sDate.getFullYear()}-${String(sDate.getMonth() + 1).padStart(2, '0')}-${String(sDate.getDate()).padStart(2, '0')} ${String(sDate.getHours()).padStart(2, '0')}:${String(sDate.getMinutes()).padStart(2, '0')} - ${String(eDate.getHours()).padStart(2, '0')}:${String(eDate.getMinutes()).padStart(2, '0')}`;

  const slice = createSingleEventSlice(targetEvt, timeStr);
  const eventDom = renderEventPreviewDOM(slice, {
    onClose: () => linearGridRetractPreview(ctx, handlers),
    onOpenEdit: () => handlers.onOpenEditModal(targetEvt),
    onToggleStatus: (clickedSlice) => {
      toggleEventStatus(ctx, clickedSlice.entity.id || targetEvt.id, handlers);
    },
    onPostpone: (clickedSlice, minutes) => {
      postponeEvent(ctx, clickedSlice.entity.id || targetEvt.id, minutes, handlers);
    },
    onDelete: () => {
      cancelEventReminders(targetEvt);
      ctx.events = ctx.events.filter((x) => x.id !== targetEvt.id);
      saveStoredEvents(ctx.events);
      linearGridRetractPreview(ctx, handlers);
    }
  });
  return { level: 'event', dom: eventDom };
}

export function renderSidebarDetails(ctx: CalendarAppContext, handlers: ViewRendererHandlers) {
  const mainEl = document.getElementById('blocko-main');
  const previewHost = document.getElementById('blocko-global-preview-host');
  if (!mainEl || !previewHost) return;

  if (!ctx.activePreview) {
    if (mainEl.getAttribute('data-preview-state') !== 'closing') {
      mainEl.setAttribute('data-preview-active', 'false');
      previewHost.setAttribute('data-preview-active', 'false');
      mainEl.setAttribute('data-preview-state', 'closed');
      previewHost.setAttribute('data-preview-state', 'closed');
      previewHost.removeAttribute('data-preview-level');
      previewHost.replaceChildren();
    }
    return;
  }

  if (mainEl.getAttribute('data-preview-state') === 'closing') {
    return;
  }

  const built = buildPreviewElement(ctx, handlers);
  if (!built) {
    cancelPendingPreviewRetract();
    ctx.activePreview = null;
    renderSidebarDetails(ctx, handlers);
    return;
  }

  const manifest = getActiveSkinManifest(ctx);
  const cfg = getPreviewSpec(manifest, ctx.currentView, built.level);
  const teleport = cfg?.teleport ?? true;

  if (!teleport && lastPreviewAnchorEl) {
    mainEl.setAttribute('data-preview-active', 'false');
    previewHost.setAttribute('data-preview-active', 'false');
    mainEl.setAttribute('data-preview-state', 'closed');
    previewHost.setAttribute('data-preview-state', 'closed');
    previewHost.replaceChildren();

    const mount = lastPreviewAnchorEl.querySelector('.part-inline-preview-mount') || lastPreviewAnchorEl;
    lastPreviewAnchorEl.setAttribute('data-preview-active', 'true');
    mount.replaceChildren(built.dom);
    return;
  }

  previewHost.setAttribute('data-preview-level', built.level);
  applyAnchorMetadata(previewHost, manifest, ctx.currentView, built.level, lastPreviewAnchorEl);
  mainEl.setAttribute('data-preview-active', 'true');
  previewHost.setAttribute('data-preview-active', 'true');
  if (mainEl.getAttribute('data-preview-state') !== 'opening') {
    mainEl.setAttribute('data-preview-state', 'active');
    previewHost.setAttribute('data-preview-state', 'active');
  }
  previewHost.replaceChildren(built.dom);
}
