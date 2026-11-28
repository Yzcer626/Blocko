import type { EventSlice, SkinManifest } from '@blocko/core';
import { CalendarEvent, TemporalEntity } from '@blocko/core';
import {
  CalendarAppContext,
  CalendarViewType,
  getCategoryColor,
  getWeekRange
} from '../calendar-state';
import { getSkinById, defaultLightSkin } from '../../adapters/builtin-skins';

export interface DesktopViewHandlers {
  onSelectDate: (dateKey: string, y: number, m: number, d: number) => void;
  onOpenCreateModal: (dateKey: string, minute?: number) => void;
  onOpenEditModal: (evt: CalendarEvent) => void;
  onRefreshView: () => void;
}

export const TIMELINE_PAD_TOP = 12;

export function getActiveSkinManifest(ctx: CalendarAppContext): SkinManifest {
  if (ctx.activeSkinManifest) return ctx.activeSkinManifest;
  const skinId =
    ctx.activeSkinId ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('blocko_active_skin_id') : null) ||
    'default-light';
  return getSkinById(skinId)?.manifest || defaultLightSkin.manifest;
}

export interface PendingClickState {
  targetKey: string;
  timestamp: number;
  timer: ReturnType<typeof setTimeout>;
  onSingleClick: () => void;
  onDoubleClick?: () => void;
}

export const viewRuntimeState: {
  pendingClick: PendingClickState | null;
  lastDoubleClickedTimestamp: number;
  openingAnimationTimer: ReturnType<typeof setTimeout> | null;
  closingAnimationTimer: ReturnType<typeof setTimeout> | null;
  lastPreviewAnchorEl: HTMLElement | null;
} = {
  pendingClick: null,
  lastDoubleClickedTimestamp: 0,
  openingAnimationTimer: null,
  closingAnimationTimer: null,
  lastPreviewAnchorEl: null
};

export function cancelPendingClick() {
  if (viewRuntimeState.pendingClick) {
    clearTimeout(viewRuntimeState.pendingClick.timer);
    viewRuntimeState.pendingClick = null;
  }
}

export function cancelOpeningAnimation() {
  if (viewRuntimeState.openingAnimationTimer) {
    clearTimeout(viewRuntimeState.openingAnimationTimer);
    viewRuntimeState.openingAnimationTimer = null;
  }
}

export function cancelClosingAnimation() {
  if (viewRuntimeState.closingAnimationTimer) {
    clearTimeout(viewRuntimeState.closingAnimationTimer);
    viewRuntimeState.closingAnimationTimer = null;
  }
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
      rrule: e.rrule,
      reminders: e.reminders,
      notes: e.notes
    }
  };
  if (e.notes) entity.excerpt = e.notes;
  return entity;
}

export function buildSingleEventSlice(
  sliceId: string,
  id: string,
  title: string,
  evtRaw: CalendarEvent | undefined,
  timeText: string,
  laneIndex = 0,
  laneTotal = 1
): EventSlice {
  const catColor = getCategoryColor(evtRaw?.category_id || 'work');
  return {
    slice_id: sliceId,
    entity: evtRaw
      ? toTemporalEntity(evtRaw)
      : {
          id,
          title,
          start_at: Date.now(),
          end_at: Date.now() + 1800000,
          is_all_day: false,
          status: 'pending',
          color: catColor.border
        },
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

export type PreviewSpec = {
  enabled?: boolean;
  teleport?: boolean;
  toggle_on_reclick?: boolean;
  anchor_mode?: string;
  placement?: string;
  offset?: number[] | { x?: number; y?: number };
  interactive_preview?: { toggle_on_reclick?: boolean };
};

export function getPreviewSpec(
  manifest: SkinManifest,
  view: CalendarViewType,
  level: 'day' | 'month' | 'event'
): PreviewSpec | undefined {
  const viewCfg = manifest?.views?.[view] as Record<string, unknown> | undefined;
  if (!viewCfg) return undefined;
  const previewRoot = viewCfg.preview as Record<string, unknown> | undefined;
  if (level === 'day') {
    return (previewRoot?.day_preview ??
      viewCfg.day_preview ??
      previewRoot?.interactive_preview ??
      previewRoot) as PreviewSpec | undefined;
  }
  if (level === 'month') {
    return (previewRoot?.month_preview ??
      viewCfg.month_preview ??
      previewRoot?.interactive_preview ??
      previewRoot) as PreviewSpec | undefined;
  }
  return (previewRoot?.event_preview ??
    viewCfg.event_preview ??
    previewRoot?.interactive_preview ??
    previewRoot) as PreviewSpec | undefined;
}

export function getToggleOnReclick(
  manifest: SkinManifest,
  view: CalendarViewType,
  level: 'day' | 'month' | 'event'
): boolean {
  const viewCfg = manifest?.views?.[view] as { preview?: { interactive_preview?: { toggle_on_reclick?: boolean } } } | undefined;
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
  const viewCfg = manifest?.views?.[currentView] as
    | { navigation_jump?: { enabled?: boolean; trigger?: string; target_view?: string } }
    | undefined;
  const jumpConfig = viewCfg?.navigation_jump;
  if (jumpConfig?.enabled === false || jumpConfig?.trigger === 'none') {
    return null;
  }
  const tv = jumpConfig?.target_view;
  if (tv === 'year' || tv === 'month' || tv === 'week' || tv === 'day') {
    return tv;
  }
  return fallback;
}

export function updateActiveSelectionDOM(dateKey: string) {
  const monthGrid = document.getElementById('calendar-month-grid');
  if (monthGrid) {
    monthGrid.querySelectorAll('.calendar-cell, .blocko-slot').forEach((node) => {
      const c = node as HTMLElement;
      const slotId = typeof c.getAttribute === 'function' ? c.getAttribute('data-slot-id') : c.dataset?.slotId;
      c.classList.toggle('selected', slotId === dateKey);
    });
  }
  const weekHeaderBar = document.getElementById('week-header-bar');
  if (weekHeaderBar) {
    weekHeaderBar.querySelectorAll('.week-header-item').forEach((node) => {
      const h = node as HTMLElement;
      const dKey = typeof h.getAttribute === 'function' ? h.getAttribute('data-date-key') : h.dataset?.dateKey;
      h.classList.toggle('selected', dKey === dateKey);
    });
  }
}

export function updateActiveMonthSelectionDOM(month: number | null) {
  const container = document.getElementById('year-months-grid');
  if (!container) return;
  container.querySelectorAll('.year-month-card').forEach((node) => {
    const c = node as HTMLElement;
    const m = typeof c.getAttribute === 'function' ? c.getAttribute('data-month') : c.dataset?.month;
    c.classList.toggle('selected', month !== null && m === String(month));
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
    label.textContent = `${ctx.currentYear}年 ${startD.getMonth() + 1}/${startD.getDate()} - ${endD.getMonth() + 1}/${endD.getDate()}`;
  } else if (ctx.currentView === 'day') {
    label.textContent = `${ctx.currentYear}年${ctx.currentMonth}月${ctx.currentDay}日`;
  }
}
