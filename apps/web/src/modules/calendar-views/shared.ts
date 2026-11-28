import { TimelineEventItem } from '@blocko/ui';
import type { EventSlice, SkinManifest } from '@blocko/core';
import { CalendarEvent, TemporalEntity } from '@blocko/core';
import {
  CalendarAppContext,
  CalendarViewType,
  ActivePreviewState,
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

export function buildTimelineItems(dayEvts: CalendarEvent[]): TimelineEventItem[] {
  return dayEvts.map((e) => {
    const s = new Date(e.start_timestamp);
    const end = new Date(e.end_timestamp);
    const startMin = e.is_all_day ? 0 : s.getHours() * 60 + s.getMinutes();
    let endMin = e.is_all_day ? 1440 : end.getHours() * 60 + end.getMinutes();
    if (endMin <= startMin) endMin = startMin + 30;
    return {
      id: e.id,
      title: e.title,
      startMinute: startMin,
      endMinute: Math.min(1440, endMin)
    };
  });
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
    label.textContent = `${ctx.currentYear}年 ${sStr} - ${eStr}`;
  } else if (ctx.currentView === 'day') {
    label.textContent = `${ctx.currentYear}年${ctx.currentMonth}月${ctx.currentDay}日`;
  }
}
