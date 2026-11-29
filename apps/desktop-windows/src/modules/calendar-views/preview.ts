import {
  renderDayPreviewDOM,
  renderMonthPreviewDOM,
  renderEventPreviewDOM,
  DayPreviewContext,
  MonthPreviewContext
} from '@blocko/ui';
import type { CalendarEvent, EventSlice, SkinManifest } from '@blocko/core';
import { getLunarDateInfo, getHolidayStatus, buildSlotSlices, expandOccurrences } from '@blocko/core';
import { CalendarAppContext, CalendarViewType, ActivePreviewState } from '../calendar-state';
import { saveStoredEvents } from '../event-store';
import { notificationAdapter } from '../services';
import {
  DesktopViewHandlers,
  getActiveSkinManifest,
  viewRuntimeState,
  cancelPendingClick,
  cancelOpeningAnimation,
  cancelClosingAnimation,
  toTemporalEntity,
  buildSingleEventSlice,
  getPreviewSpec,
  getToggleOnReclick,
  updateActiveSelectionDOM,
  updateActiveMonthSelectionDOM
} from './shared';

function clearTargetPreviewAttributes() {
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

function syncTargetPreviewAttributes(preview: NonNullable<ActivePreviewState>) {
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

function applyAnchorMetadata(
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

export function linearGridOpenPreview(
  ctx: CalendarAppContext,
  preview: NonNullable<ActivePreviewState>,
  handlers: DesktopViewHandlers
) {
  cancelPendingClick();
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
    applyAnchorMetadata(previewHost, manifest, ctx.currentView, preview.type, viewRuntimeState.lastPreviewAnchorEl);
    mainEl.setAttribute('data-preview-active', 'true');
    previewHost.setAttribute('data-preview-active', 'true');
    mainEl.setAttribute('data-preview-state', 'opening');
    previewHost.setAttribute('data-preview-state', 'opening');
    viewRuntimeState.openingAnimationTimer = setTimeout(() => {
      if (ctx.activePreview && mainEl.getAttribute('data-preview-state') === 'opening') {
        mainEl.setAttribute('data-preview-state', 'active');
        previewHost.setAttribute('data-preview-state', 'active');
      }
      viewRuntimeState.openingAnimationTimer = null;
    }, 16);
  }

  renderSidebarDetails(ctx, handlers);
}

export function linearGridRetractPreview(
  ctx: CalendarAppContext,
  handlers: DesktopViewHandlers,
  options?: { immediate?: boolean }
) {
  cancelPendingClick();
  cancelOpeningAnimation();

  const mainEl = document.getElementById('blocko-main');
  const previewHost = document.getElementById('blocko-global-preview-host');

  if (ctx.activePreview?.type === 'month') {
    updateActiveMonthSelectionDOM(null);
  }
  clearTargetPreviewAttributes();
  viewRuntimeState.lastPreviewAnchorEl = null;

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

  viewRuntimeState.closingAnimationTimer = setTimeout(() => {
    ctx.activePreview = null;
    mainEl.setAttribute('data-preview-active', 'false');
    previewHost.setAttribute('data-preview-active', 'false');
    mainEl.setAttribute('data-preview-state', 'closed');
    previewHost.setAttribute('data-preview-state', 'closed');
    previewHost.removeAttribute('data-preview-level');
    previewHost.removeAttribute('data-anchor-mode');
    previewHost.replaceChildren();
    viewRuntimeState.closingAnimationTimer = null;
    handlers.onRefreshView();
  }, 210);
}

export function linearGridTogglePreview(
  ctx: CalendarAppContext,
  preview: NonNullable<ActivePreviewState>,
  handlers: DesktopViewHandlers,
  targetKey: string,
  e?: MouseEvent,
  allowToggle = true,
  onOpen?: () => void,
  onDoubleClick?: () => void
) {
  const now = Date.now();
  const anchorCandidate = (e?.currentTarget as HTMLElement | null) || null;
  if (anchorCandidate) {
    viewRuntimeState.lastPreviewAnchorEl = anchorCandidate;
  }

  const currentPending = viewRuntimeState.pendingClick;
  if (currentPending && currentPending.targetKey === targetKey && now - currentPending.timestamp <= 150) {
    const onDbl = currentPending.onDoubleClick || onDoubleClick;
    clearTimeout(currentPending.timer);
    viewRuntimeState.pendingClick = null;
    viewRuntimeState.lastDoubleClickedTimestamp = now;
    if (onDbl) {
      onDbl();
    }
    return;
  }

  cancelPendingClick();

  const manifest = getActiveSkinManifest(ctx);
  const viewJump = (manifest?.views?.[ctx.currentView] as { navigation_jump?: { enabled?: boolean; trigger?: string } } | undefined)
    ?.navigation_jump;
  const effectiveAllowToggle = getToggleOnReclick(manifest, ctx.currentView, preview.type) && allowToggle;

  const executeSingleClick = () => {
    viewRuntimeState.pendingClick = null;
    if (
      viewJump?.enabled !== false &&
      (viewJump?.trigger === 'click' || viewJump?.trigger === 'single_click') &&
      onDoubleClick
    ) {
      onDoubleClick();
      return;
    }

    const isCurrentActive =
      (preview.type === 'day' && ctx.activePreview?.type === 'day' && ctx.activePreview.dateKey === preview.dateKey) ||
      (preview.type === 'month' &&
        ctx.activePreview?.type === 'month' &&
        ctx.activePreview.year === preview.year &&
        ctx.activePreview.month === preview.month) ||
      (preview.type === 'event' && ctx.activePreview?.type === 'event' && ctx.activePreview.eventId === preview.eventId);

    const mainEl = document.getElementById('blocko-main');
    const isClosing = mainEl?.getAttribute('data-preview-state') === 'closing';

    if (isCurrentActive && !isClosing && effectiveAllowToggle) {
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

  viewRuntimeState.pendingClick = {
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
  handlers: DesktopViewHandlers
) {
  cancelPendingClick();
  cancelOpeningAnimation();
  cancelClosingAnimation();
  linearGridRetractPreview(ctx, handlers, { immediate: true });
  ctx.currentView = targetView;
  handlers.onRefreshView();
}

function markPreviewHostActive(mainEl: HTMLElement, previewHost: HTMLElement, dom: HTMLElement) {
  mainEl.setAttribute('data-preview-active', 'true');
  previewHost.setAttribute('data-preview-active', 'true');
  if (mainEl.getAttribute('data-preview-state') !== 'opening') {
    mainEl.setAttribute('data-preview-state', 'active');
    previewHost.setAttribute('data-preview-state', 'active');
  }
  previewHost.replaceChildren(dom);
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
  notificationAdapter.cancel(`remind-${evt.id}`).catch(() => {});
  if (evt.reminders && evt.reminders.length > 0) {
    for (const r of evt.reminders) {
      notificationAdapter.cancel(`remind-${evt.id}-${r.minutes_before}`).catch(() => {});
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
      notificationAdapter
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
  handlers: DesktopViewHandlers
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
  handlers: DesktopViewHandlers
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

export function renderSidebarDetails(ctx: CalendarAppContext, handlers: DesktopViewHandlers) {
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

  const manifest = getActiveSkinManifest(ctx);

  if (ctx.activePreview.type === 'day') {
    previewHost.setAttribute('data-preview-level', 'day');
    applyAnchorMetadata(previewHost, manifest, ctx.currentView, 'day', viewRuntimeState.lastPreviewAnchorEl);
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
      onClose: () => {
        linearGridRetractPreview(ctx, handlers);
      },
      onOpenEdit: (slice) => {
        const raw = ctx.events.find((x) => x.id === slice.entity.id);
        if (raw) handlers.onOpenEditModal(raw);
      },
      onToggleStatus: (slice) => {
        toggleEventStatus(ctx, slice.entity.id, handlers);
      }
    });

    markPreviewHostActive(mainEl, previewHost, dayDom);
  } else if (ctx.activePreview.type === 'month') {
    previewHost.setAttribute('data-preview-level', 'month');
    applyAnchorMetadata(previewHost, manifest, ctx.currentView, 'month', viewRuntimeState.lastPreviewAnchorEl);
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
      return buildSingleEventSlice(`${item.event.id}_${monthId}_${idx}`, item.event.id, item.event.title, projectedEvt, timeStr);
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
      onClose: () => {
        linearGridRetractPreview(ctx, handlers);
      },
      onOpenEdit: (slice) => {
        const raw = ctx.events.find((x) => x.id === slice.entity.id);
        if (raw) handlers.onOpenEditModal(raw);
      }
    });

    markPreviewHostActive(mainEl, previewHost, monthDom);
  } else if (ctx.activePreview.type === 'event') {
    previewHost.setAttribute('data-preview-level', 'event');
    applyAnchorMetadata(previewHost, manifest, ctx.currentView, 'event', viewRuntimeState.lastPreviewAnchorEl);
    const eventId = ctx.activePreview.eventId;
    const targetEvt = ctx.events.find((x) => x.id === eventId && x.is_deleted !== 1);
    if (!targetEvt) {
      ctx.activePreview = null;
      renderSidebarDetails(ctx, handlers);
      return;
    }

    const sDate = new Date(targetEvt.start_timestamp);
    const eDate = new Date(targetEvt.end_timestamp);
    const timeStr = targetEvt.is_all_day
      ? `${sDate.getFullYear()}-${String(sDate.getMonth() + 1).padStart(2, '0')}-${String(sDate.getDate()).padStart(2, '0')} 全天`
      : `${sDate.getFullYear()}-${String(sDate.getMonth() + 1).padStart(2, '0')}-${String(sDate.getDate()).padStart(2, '0')} ${String(sDate.getHours()).padStart(2, '0')}:${String(sDate.getMinutes()).padStart(2, '0')} - ${String(eDate.getHours()).padStart(2, '0')}:${String(eDate.getMinutes()).padStart(2, '0')}`;

    const slice = buildSingleEventSlice(`${targetEvt.id}_slice`, targetEvt.id, targetEvt.title, targetEvt, timeStr);

    const eventDom = renderEventPreviewDOM(slice, {
      onClose: () => {
        linearGridRetractPreview(ctx, handlers);
      },
      onOpenEdit: () => {
        handlers.onOpenEditModal(targetEvt);
      },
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

    markPreviewHostActive(mainEl, previewHost, eventDom);
  }
}
