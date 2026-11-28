import {
  TimelineEventItem,
  PolarGeometryEngine
} from '@blocko/ui';
import type { SkinManifest, TopologyMode } from '@blocko/core';
import {
  CalendarEvent,
  TemporalEntity
} from '@blocko/core';
import {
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

export function eventsToTimelineItems(dayEvts: CalendarEvent[]): TimelineEventItem[] {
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
