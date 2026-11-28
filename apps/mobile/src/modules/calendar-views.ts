import {
  generateMonthMatrix,
  generateYearData,
  layoutOverlappingTimeline,
  TimelineEventItem,
  ColumnAllocatedItem,
  PolarGeometryEngine,
  renderDayPreviewDOM,
  renderMonthPreviewDOM,
  renderEventPreviewDOM,
  renderSliceDOM,
  type DayPreviewContext,
  type MonthPreviewContext,
  type MonthMatrixCell,
  type YearMonthSummary
} from '@blocko/ui';
import type { EventSlice, SkinManifest, TopologyMode } from '@blocko/core';
import {
  CalendarEvent,
  getLunarDateInfo,
  getHolidayStatus,
  buildSlotSlices,
  TemporalEntity
} from '@blocko/core';
import {
  CalendarAppContext,
  ActivePreviewState,
  getEventsForDay,
  formatMinutesToTime,
  getCategoryColor,
  getWeekRange
} from './calendar-state';
import { saveStoredEvents } from './event-store';
import { getSkinById, defaultLightSkin } from '../adapters/builtin-skins';
import { resolveViewTopology } from './skin-settings';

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

export function getMonthMatrix(year: number, month: number): MonthMatrixCell[] {
  const rawCells = generateMonthMatrix(year, month, true);
  const cells: MonthMatrixCell[] = [];
  for (let i = 0; i < rawCells.length; i += 7) {
    const row = rawCells.slice(i, i + 7);
    // 如果一整行为非本月时，该行不显示
    if (row.some((c) => c.isCurrentMonth)) {
      cells.push(...row);
    }
  }
  return cells;
}

export function buildMonthMatrixCell(date: Date, refMonth?: number): MonthMatrixCell {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  const lunar = getLunarDateInfo(year, month, day);
  const holiday = getHolidayStatus(year, month, day);

  let displayLunarText = lunar.solarTerm || lunar.lunarDayChinese;
  if (lunar.lunarDay === 1) {
    displayLunarText = `${lunar.lunarMonthChinese}月`;
  }

  return {
    year,
    month,
    day,
    dateKey,
    isCurrentMonth: refMonth !== undefined ? month === refMonth : true,
    isToday: dateKey === todayKey,
    dayOfWeek: date.getDay(),
    lunar,
    holiday,
    displayLunarText
  };
}

export function createMonthCellElement(
  cell: MonthMatrixCell,
  isSelected: boolean,
  events: CalendarEvent[],
  isCurrent: boolean,
  handlers: MobileViewHandlers
): HTMLElement {
  const cellEl = document.createElement('div');
  cellEl.className = `m-cell blocko-slot ${!cell.isCurrentMonth ? 'other' : ''} ${cell.isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;
  cellEl.setAttribute('data-slot-id', cell.dateKey);

  if (cell.holiday) {
    const badgeEl = document.createElement('span');
    badgeEl.className = `m-badge ${cell.holiday.isWork ? 'work' : 'rest'}`;
    badgeEl.textContent = cell.holiday.isWork ? '班' : '休';
    cellEl.appendChild(badgeEl);
  }

  const dayStrong = document.createElement('strong');
  dayStrong.textContent = String(cell.day);
  cellEl.appendChild(dayStrong);

  const dayEvts = getEventsForDay(events, cell.dateKey);
  const cellFestivals: string[] = cell.lunar.festivals || [];
  const hasFestival = cellFestivals.length > 0;
  const hasTerm = Boolean(cell.lunar.solarTerm);

  const lunarSpan = document.createElement('span');
  if (hasFestival && cellFestivals[0]) {
    lunarSpan.className = 'm-lunar festival';
    const fName = cellFestivals[0];
    if (fName.length > 3) {
      const prefix = document.createElement('span');
      prefix.textContent = fName.slice(0, 3);
      lunarSpan.appendChild(prefix);
      const dots = document.createElement('span');
      dots.className = 'm-dots';
      dots.textContent = '...';
      lunarSpan.appendChild(dots);
    } else {
      lunarSpan.textContent = fName;
    }
  } else {
    lunarSpan.className = hasTerm ? 'm-lunar term' : 'm-lunar';
    lunarSpan.textContent = cell.displayLunarText || '';
  }
  cellEl.appendChild(lunarSpan);

  if (dayEvts.length > 0) {
    const dot = document.createElement('span');
    dot.className = 'm-cell-dot';
    cellEl.appendChild(dot);
  }

  if (isCurrent) {
    cellEl.addEventListener('click', () => {
      document.querySelectorAll('#m-calendar-grid .m-cell').forEach((c) => c.classList.remove('selected'));
      cellEl.classList.add('selected');
      handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
    });
  }

  return cellEl;
}

function renderSingleMonthGrid(
  gridEl: HTMLElement,
  year: number,
  month: number,
  selectedDateKey: string,
  events: CalendarEvent[],
  handlers: MobileViewHandlers,
  isCurrent: boolean
) {
  gridEl.innerHTML = '';
  const cells = getMonthMatrix(year, month);
  const rowCount = Math.ceil(cells.length / 7);
  const selectedIdx = cells.findIndex((c) => c.dateKey === selectedDateKey);
  const selectedRow = selectedIdx >= 0 ? Math.floor(selectedIdx / 7) : 0;

  gridEl.style.setProperty('--month-rows', String(rowCount));
  gridEl.style.setProperty('--grid-rows', String(rowCount));
  gridEl.dataset.rows = String(rowCount);
  gridEl.dataset.year = String(year);
  gridEl.dataset.month = String(month);

  cells.forEach((cell: MonthMatrixCell, idx: number) => {
    const rowIdx = Math.floor(idx / 7);
    const isSelected = isCurrent && cell.dateKey === selectedDateKey;
    const cellEl = createMonthCellElement(cell, isSelected, events, isCurrent, handlers);
    cellEl.dataset.row = String(rowIdx);
    cellEl.dataset.rowSelected = String(rowIdx === selectedRow);
    gridEl.appendChild(cellEl);
  });
}

export function renderCollapsedAdjacentWeekGrids(
  ctx: CalendarAppContext,
  handlers: MobileViewHandlers
) {
  const prevGrid = document.getElementById('m-calendar-grid-prev');
  const nextGrid = document.getElementById('m-calendar-grid-next');
  if (!prevGrid || !nextGrid) return;

  const cells = getMonthMatrix(ctx.currentYear, ctx.currentMonth);
  const rowCount = Math.ceil(cells.length / 7);
  const selectedIdx = cells.findIndex((c) => c.dateKey === ctx.selectedDateKey);
  const selectedRow = selectedIdx >= 0 ? Math.floor(selectedIdx / 7) : 0;

  const [selY, selM, selD] = ctx.selectedDateKey.split('-').map(Number);
  const selDateObj = selY && selM && selD ? new Date(selY, selM - 1, selD) : new Date();
  const dayOfWeek = selDateObj.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const colIdx = dayOfWeek === 0 ? 6 : dayOfWeek - 1; // 0 = Mon ... 6 = Sun
  const currMonDate = new Date(selDateObj.getFullYear(), selDateObj.getMonth(), selDateObj.getDate() - colIdx);

  [prevGrid, nextGrid].forEach((grid) => {
    grid.innerHTML = '';
    grid.style.setProperty('--month-rows', String(rowCount));
    grid.style.setProperty('--grid-rows', String(rowCount));
    grid.dataset.rows = String(rowCount);
  });

  const prevWeekDates: Date[] = [];
  const nextWeekDates: Date[] = [];
  for (let i = 0; i < 7; i++) {
    prevWeekDates.push(new Date(currMonDate.getFullYear(), currMonDate.getMonth(), currMonDate.getDate() - 7 + i));
    nextWeekDates.push(new Date(currMonDate.getFullYear(), currMonDate.getMonth(), currMonDate.getDate() + 7 + i));
  }

  for (let r = 0; r < rowCount; r++) {
    if (r === selectedRow) {
      for (let c = 0; c < 7; c++) {
        const pCellDate = prevWeekDates[c]!;
        const pCellData = buildMonthMatrixCell(pCellDate);
        const isPSelected = c === colIdx;
        const pCellEl = createMonthCellElement(pCellData, isPSelected, ctx.events, false, handlers);
        pCellEl.dataset.row = String(r);
        pCellEl.dataset.rowSelected = 'true';
        prevGrid.appendChild(pCellEl);

        const nCellDate = nextWeekDates[c]!;
        const nCellData = buildMonthMatrixCell(nCellDate);
        const isNSelected = c === colIdx;
        const nCellEl = createMonthCellElement(nCellData, isNSelected, ctx.events, false, handlers);
        nCellEl.dataset.row = String(r);
        nCellEl.dataset.rowSelected = 'true';
        nextGrid.appendChild(nCellEl);
      }
    } else {
      for (let c = 0; c < 7; c++) {
        const emptyCell1 = document.createElement('div');
        emptyCell1.className = 'm-cell empty';
        emptyCell1.dataset.row = String(r);
        emptyCell1.dataset.rowSelected = 'false';
        prevGrid.appendChild(emptyCell1);

        const emptyCell2 = document.createElement('div');
        emptyCell2.className = 'm-cell empty';
        emptyCell2.dataset.row = String(r);
        emptyCell2.dataset.rowSelected = 'false';
        nextGrid.appendChild(emptyCell2);
      }
    }
  }
}

export function restoreFullMonthAdjacentGrids(
  ctx: CalendarAppContext,
  handlers: MobileViewHandlers
) {
  let prevM = ctx.currentMonth - 1;
  let prevY = ctx.currentYear;
  if (prevM < 1) {
    prevM = 12;
    prevY--;
  }

  let nextM = ctx.currentMonth + 1;
  let nextY = ctx.currentYear;
  if (nextM > 12) {
    nextM = 1;
    nextY++;
  }

  const prevGrid = document.getElementById('m-calendar-grid-prev');
  if (prevGrid) {
    renderSingleMonthGrid(prevGrid, prevY, prevM, ctx.selectedDateKey, ctx.events, handlers, false);
  }

  const nextGrid = document.getElementById('m-calendar-grid-next');
  if (nextGrid) {
    renderSingleMonthGrid(nextGrid, nextY, nextM, ctx.selectedDateKey, ctx.events, handlers, false);
  }
}

function createSvgElement<T extends SVGElement = SVGElement>(tag: string): T {
  if (typeof document !== 'undefined' && typeof document.createElementNS === 'function') {
    return document.createElementNS('http://www.w3.org/2000/svg', tag) as T;
  }
  return (typeof document !== 'undefined' ? document.createElement(tag) : {}) as unknown as T;
}

let mobilePreviewOpenTimer: ReturnType<typeof setTimeout> | null = null;
let mobilePreviewCloseTimer: ReturnType<typeof setTimeout> | null = null;

function toTemporalEntity(e: CalendarEvent): TemporalEntity {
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

function getMobilePreviewSpec(manifest: SkinManifest, view: CalendarAppContext['currentView'], level: 'day' | 'month' | 'event') {
  const viewCfg = manifest.views?.[view] as Record<string, any> | undefined;
  if (!viewCfg) return undefined;
  const previewRoot = viewCfg.preview as Record<string, any> | undefined;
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
  const offsetX =
    Array.isArray(cfg?.offset) && typeof cfg.offset[0] === 'number'
      ? cfg.offset[0]
      : typeof cfg?.offset?.x === 'number'
        ? cfg.offset.x
        : 0;
  const offsetY =
    Array.isArray(cfg?.offset) && typeof cfg.offset[1] === 'number'
      ? cfg.offset[1]
      : typeof cfg?.offset?.y === 'number'
        ? cfg.offset.y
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

export function renderAstrolabeAgendaCard(
  cardEl: HTMLElement,
  dateKey: string,
  dateObj: Date,
  titleSuffix: string,
  ctx: CalendarAppContext,
  handlers: MobileViewHandlers
) {
  try {
    cardEl.replaceChildren();
    const [y, m, d] = dateKey.split('-').map(Number);
    const lunar = getLunarDateInfo(y!, m!, d!);
    const holiday = getHolidayStatus(y!, m!, d!);

    const header = document.createElement('div');
    header.className = 'astrolabe-agenda-header';
    const titleWrap = document.createElement('div');
    titleWrap.className = 'astrolabe-agenda-title';

    const star = document.createElement('span');
    star.style.cssText = 'font-size: 13px; color: var(--accent-soft, #38bdf8);';
    star.textContent = '✦';
    const dateSpan = document.createElement('span');
    dateSpan.textContent = `${m}月${d}日${titleSuffix ? ` · ${titleSuffix}` : ''}`;
    titleWrap.appendChild(star);
    titleWrap.appendChild(dateSpan);

    if (holiday) {
      const holBadge = document.createElement('span');
      holBadge.style.cssText = `font-size: 9.5px; padding: 1px 4px; border-radius: 4px; margin-left: 4px; background: ${holiday.isWork ? 'rgba(244, 63, 94, 0.2)' : 'rgba(52, 211, 153, 0.2)'}; color: ${holiday.isWork ? '#fda4af' : '#6ee7b7'};`;
      holBadge.textContent = holiday.isWork ? '班' : '休';
      titleWrap.appendChild(holBadge);
    }

    const subEl = document.createElement('div');
    subEl.className = 'astrolabe-agenda-sub';
    subEl.textContent = `${lunar.lunarMonthChinese}${lunar.lunarDayChinese} · ${lunar.solarTerm || `${lunar.yearGanZhi}年`}`;

    header.appendChild(titleWrap);
    header.appendChild(subEl);
    cardEl.appendChild(header);

    const evts = getEventsForDay(ctx.events, dateKey);
    if (evts.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'astrolabe-agenda-empty';
      emptyEl.textContent = '本日无星轨日程';
      cardEl.appendChild(emptyEl);
    } else {
      const listEl = document.createElement('div');
      listEl.className = 'astrolabe-agenda-list';
      evts.forEach((evt) => {
        const itemEl = document.createElement('div');
        itemEl.className = 'astrolabe-agenda-item';
        const catColor = getCategoryColor(evt.category_id || 'work');
        itemEl.style.borderLeftColor = catColor.border;

        const sD = new Date(evt.start_timestamp);
        const eD = new Date(evt.end_timestamp);
        const sTime = evt.is_all_day ? '全天' : `${String(sD.getHours()).padStart(2, '0')}:${String(sD.getMinutes()).padStart(2, '0')}`;
        const eTime = evt.is_all_day ? '' : ` - ${String(eD.getHours()).padStart(2, '0')}:${String(eD.getMinutes()).padStart(2, '0')}`;

        const metaWrap = document.createElement('div');
        metaWrap.style.cssText = 'flex: 1; min-width: 0;';
        const evtTitle = document.createElement('div');
        evtTitle.className = 'astrolabe-agenda-item-title';
        evtTitle.textContent = evt.title;
        const evtTime = document.createElement('div');
        evtTime.className = 'astrolabe-agenda-item-time';
        evtTime.textContent = `${sTime}${eTime}`;
        metaWrap.appendChild(evtTitle);
        metaWrap.appendChild(evtTime);

        const iconSpan = document.createElement('span');
        iconSpan.style.cssText = `font-size: 11px; color: ${catColor.border}; margin-left: 8px;`;
        iconSpan.textContent = '✦';

        itemEl.appendChild(metaWrap);
        itemEl.appendChild(iconSpan);
        itemEl.addEventListener('click', (e) => {
          e.stopPropagation();
          if (document.getElementById('blocko-global-preview-host')) {
            openMobilePreview(ctx, { type: 'event', eventId: evt.id }, handlers);
          } else {
            handlers.onOpenEditModal(evt);
          }
        });
        listEl.appendChild(itemEl);
      });
      cardEl.appendChild(listEl);
    }

    const addBtn = document.createElement('button');
    addBtn.className = 'astrolabe-agenda-add-btn';
    const plusSpan = document.createElement('span');
    plusSpan.textContent = '+';
    addBtn.appendChild(plusSpan);
    const labelSpan = document.createElement('span');
    labelSpan.textContent = ' 添加当日星轨日程';
    addBtn.appendChild(labelSpan);
    addBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onOpenCreateModal(dateKey, 540);
    });
    cardEl.appendChild(addBtn);
  } catch {
    // Graceful error recovery
  }
}

export function renderRadialMonthView(
  ctx: CalendarAppContext,
  handlers: MobileViewHandlers
) {
  const currGrid = document.getElementById('m-calendar-grid');
  if (!currGrid) return;
  currGrid.innerHTML = '';

  const prevGrid = document.getElementById('m-calendar-grid-prev');
  if (prevGrid) prevGrid.innerHTML = '';
  const nextGrid = document.getElementById('m-calendar-grid-next');
  if (nextGrid) nextGrid.innerHTML = '';

  const matrixWrapper = document.getElementById('m-month-matrix-wrapper');
  if (matrixWrapper) {
    matrixWrapper.classList.add('is-radial-compass');
    matrixWrapper.style.setProperty('--month-rows', '1');
    matrixWrapper.style.setProperty('--selected-row-idx', '0');
    matrixWrapper.style.height = '350px';
    const weekdaysEl = matrixWrapper.querySelector('.m-weekdays') as HTMLElement | null;
    if (weekdaysEl) weekdaysEl.style.display = 'none';
  }

  currGrid.style.display = 'flex';
  currGrid.style.width = '100%';
  currGrid.style.height = '100%';
  currGrid.style.flex = '1 1 100%';
  currGrid.style.gridTemplateColumns = 'none';
  currGrid.style.gridTemplateRows = 'none';
  currGrid.style.gap = '0';
  currGrid.style.padding = '0';
  currGrid.style.alignItems = 'center';
  currGrid.style.justifyContent = 'center';
  currGrid.style.background = 'transparent';

  const container = document.createElement('div');
  container.className = 'astrolabe-dial-container astrolabe-month-dial';

  const availWidth = (typeof window !== 'undefined' ? window.innerWidth : 360);
  const width = currGrid.clientWidth || availWidth;
  const size = Math.min(Math.max(280, width - 24), 340);
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.40;
  const innerRadius = size * 0.22;

  container.style.width = `${size}px`;
  container.style.height = `${size}px`;
  container.style.minHeight = `${size}px`;

  const totalDays = new Date(ctx.currentYear, ctx.currentMonth, 0).getDate();
  const [selY, selM, selD] = ctx.selectedDateKey.split('-').map(Number);
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const svg = createSvgElement('svg');
  svg.setAttribute('class', 'astrolabe-celestial-canvas');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);

  const ringOuter = createSvgElement('circle');
  ringOuter.setAttribute('cx', String(cx));
  ringOuter.setAttribute('cy', String(cy));
  ringOuter.setAttribute('r', String(radius));
  ringOuter.setAttribute('stroke', 'rgba(129, 140, 248, 0.28)');
  ringOuter.setAttribute('stroke-width', '1.5');
  ringOuter.setAttribute('stroke-dasharray', '3 4');
  ringOuter.setAttribute('fill', 'none');
  svg.appendChild(ringOuter);

  const ringInner = createSvgElement('circle');
  ringInner.setAttribute('cx', String(cx));
  ringInner.setAttribute('cy', String(cy));
  ringInner.setAttribute('r', String(innerRadius));
  ringInner.setAttribute('stroke', 'rgba(56, 189, 248, 0.22)');
  ringInner.setAttribute('stroke-width', '1');
  ringInner.setAttribute('fill', 'none');
  svg.appendChild(ringInner);

  for (const deg of [0, 90, 180, 270]) {
    const p1 = PolarGeometryEngine.polarToCartesian(cx, cy, innerRadius, deg);
    const p2 = PolarGeometryEngine.polarToCartesian(cx, cy, radius + 10, deg);
    const line = createSvgElement('line');
    line.setAttribute('x1', String(p1.x));
    line.setAttribute('y1', String(p1.y));
    line.setAttribute('x2', String(p2.x));
    line.setAttribute('y2', String(p2.y));
    line.setAttribute('stroke', 'rgba(99, 102, 241, 0.18)');
    line.setAttribute('stroke-width', '1');
    line.setAttribute('stroke-dasharray', '2 3');
    svg.appendChild(line);
  }

  container.appendChild(svg);

  const hub = document.createElement('div');
  hub.className = 'astrolabe-center-hub';
  const hubSize = innerRadius * 1.6;
  hub.style.width = `${hubSize}px`;
  hub.style.height = `${hubSize}px`;
  hub.style.left = `${cx}px`;
  hub.style.top = `${cy}px`;
  hub.style.transform = 'translate(-50%, -50%)';

  const curSelectedDay = (selY === ctx.currentYear && selM === ctx.currentMonth && selD) ? selD : 1;
  const initialLunar = getLunarDateInfo(ctx.currentYear, ctx.currentMonth, curSelectedDay);
  hub.innerHTML = `
    <div class="astrolabe-center-title">${ctx.currentMonth}月 · 宿</div>
    <div class="astrolabe-center-sub">${curSelectedDay}日 · ${initialLunar.lunarDayChinese}</div>
  `;
  container.appendChild(hub);

  for (let day = 1; day <= totalDays; day++) {
    const angle = PolarGeometryEngine.monthDayToAngle(day, totalDays);
    const pos = PolarGeometryEngine.polarToCartesian(cx, cy, radius, angle);
    const dateKey = `${ctx.currentYear}-${String(ctx.currentMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const isToday = dateKey === todayStr;
    const isSelected = selY === ctx.currentYear && selM === ctx.currentMonth && selD === day;
    const dayEvts = getEventsForDay(ctx.events, dateKey);
    const hasEvents = dayEvts.length > 0;

    const node = document.createElement('div');
    node.className = `astrolabe-node ${isToday ? 'is-today' : ''} ${isSelected ? 'selected' : ''}`;
    const nodeSize = Math.max(22, Math.min(28, (2 * Math.PI * radius) / totalDays * 0.85));
    node.style.width = `${nodeSize}px`;
    node.style.height = `${nodeSize}px`;
    node.style.left = `${pos.x}px`;
    node.style.top = `${pos.y}px`;
    node.style.transform = 'translate(-50%, -50%)';

    node.innerHTML = `
      <span class="astrolabe-node-day">${day}</span>
      ${hasEvents ? '<span class="astrolabe-node-dot"></span>' : ''}
    `;

    node.addEventListener('click', (e) => {
      e.stopPropagation();
      container.querySelectorAll('.astrolabe-node').forEach((n) => n.classList.remove('selected'));
      node.classList.add('selected');
      const dLunar = getLunarDateInfo(ctx.currentYear, ctx.currentMonth, day);
      hub.innerHTML = `
        <div class="astrolabe-center-title">${ctx.currentMonth}月 · 宿</div>
        <div class="astrolabe-center-sub">${day}日 · ${dLunar.lunarDayChinese}</div>
      `;
      handlers.onSelectDate(dateKey, ctx.currentYear, ctx.currentMonth, day);
    });

    container.appendChild(node);
  }

  currGrid.appendChild(container);
}

function renderFreeBoardMobileMonthView(
  ctx: CalendarAppContext,
  handlers: MobileViewHandlers
) {
  const currGrid = document.getElementById('m-calendar-grid');
  if (!currGrid) return;
  currGrid.replaceChildren();
  const matrixWrapper = document.getElementById('m-month-matrix-wrapper');
  if (matrixWrapper) {
    matrixWrapper.classList.remove('is-radial-compass');
    matrixWrapper.classList.add('is-free-board');
    matrixWrapper.style.height = '350px';
    const weekdaysEl = matrixWrapper.querySelector('.m-weekdays') as HTMLElement | null;
    if (weekdaysEl) weekdaysEl.style.display = 'none';
  }
  currGrid.style.display = 'flex';
  currGrid.style.flexWrap = 'wrap';
  currGrid.style.gap = '8px';
  currGrid.style.padding = '8px 10px';
  currGrid.style.alignContent = 'flex-start';

  const cells = getMonthMatrix(ctx.currentYear, ctx.currentMonth).filter((c) => c.isCurrentMonth);
  cells.forEach((cell, idx) => {
    const dayEvts = getEventsForDay(ctx.events, cell.dateKey);
    const card = document.createElement('div');
    card.className = `m-cell m-free-board-card blocko-slot ${cell.isToday ? 'today' : ''} ${cell.dateKey === ctx.selectedDateKey ? 'selected' : ''}`;
    card.setAttribute('data-slot-id', cell.dateKey);
    card.style.transform = `rotate(${((idx % 5) - 2) * 1.1}deg)`;
    const dayEl = document.createElement('strong');
    dayEl.textContent = String(cell.day);
    const lunarEl = document.createElement('span');
    lunarEl.className = 'm-lunar';
    lunarEl.textContent = cell.displayLunarText || '';
    card.appendChild(dayEl);
    card.appendChild(lunarEl);
    if (dayEvts.length > 0) {
      const dot = document.createElement('span');
      dot.className = 'm-cell-dot';
      card.appendChild(dot);
    }
    card.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
      if (document.getElementById('blocko-global-preview-host')) {
        openMobilePreview(ctx, { type: 'day', dateKey: cell.dateKey }, handlers);
      }
    });
    currGrid.appendChild(card);
  });
}

export function renderMonthView(
  ctx: CalendarAppContext,
  handlers: MobileViewHandlers,
  isCollapsed: boolean = false
) {
  const currGrid = document.getElementById('m-calendar-grid');
  if (!currGrid) return;

  const matrixWrapper = document.getElementById('m-month-matrix-wrapper');
  const weekdaysEl = matrixWrapper?.querySelector('.m-weekdays') as HTMLElement | null;
  const topology = getActiveViewTopology(ctx, 'month');

  if (topology === 'radial_ring') {
    renderRadialMonthView(ctx, handlers);
    return;
  }
  if (topology === 'free_board') {
    renderFreeBoardMobileMonthView(ctx, handlers);
    return;
  }

  if (matrixWrapper) {
    matrixWrapper.classList.remove('is-radial-compass', 'is-free-board');
    if (typeof matrixWrapper.style?.removeProperty === 'function') {
      matrixWrapper.style.removeProperty('--month-rows');
      matrixWrapper.style.removeProperty('--selected-row-idx');
    }
    matrixWrapper.style.height = '';
  }
  if (weekdaysEl) {
    weekdaysEl.style.display = '';
  }
  currGrid.style.display = '';
  currGrid.style.flexWrap = '';
  currGrid.style.width = '';
  currGrid.style.height = '';
  currGrid.style.flex = '';
  currGrid.style.gridTemplateColumns = '';
  currGrid.style.gridTemplateRows = '';
  currGrid.style.gap = '';
  currGrid.style.padding = '';
  currGrid.style.alignItems = '';
  currGrid.style.alignContent = '';
  currGrid.style.justifyContent = '';
  currGrid.style.background = '';

  // Render current month
  renderSingleMonthGrid(currGrid, ctx.currentYear, ctx.currentMonth, ctx.selectedDateKey, ctx.events, handlers, true);

  // Render prev and next grids depending on collapsed state
  if (isCollapsed) {
    renderCollapsedAdjacentWeekGrids(ctx, handlers);
  } else {
    restoreFullMonthAdjacentGrids(ctx, handlers);
  }

  // Update selected row index and row height variables for vertical folding
  const cells = getMonthMatrix(ctx.currentYear, ctx.currentMonth);
  const rowCount = Math.ceil(cells.length / 7);
  const selectedIdx = cells.findIndex((c) => c.dateKey === ctx.selectedDateKey);
  const selectedRow = selectedIdx >= 0 ? Math.floor(selectedIdx / 7) : 0;

  if (matrixWrapper) {
    matrixWrapper.style.setProperty('--month-rows', String(rowCount));
    matrixWrapper.style.setProperty('--selected-row-idx', String(selectedRow));
    matrixWrapper.dataset.rows = String(rowCount);
  }
}

export const TIMELINE_PAD_TOP = 10;

/**
 * 计算日程卡片的名称与时间排版：
 * 规则：
 * 1. 日程名称显示的优先级大于日程时间。
 *    如果不显示时间，剩余空间足够让本不能完整显示的日程名称完整显示，则显示名称不显示时间。
 * 2. 如果显示完名称后还有剩余空间，则在卡片最下方显示时间（可多行，空间不足时末尾写省略号）。
 * 3. 极短卡片如果连时间都不显示也无法完整显示名称，则名称占据全部空间并在最后一行写省略号，不显示时间。
 */
export function prioritizeTitleCardLayout(
  title: string,
  timeStr: string,
  cardWidthPx: number,
  cardHeightPx: number
): {
  showTime: boolean;
  maxTitleLines: number;
  timeHtml: string;
} {
  // 单字符平均宽度预估（基于 8.5px 字体，汉字约 8.5px，英文/数字约 4.8px）
  const paddingX = 6;
  const contentWidth = Math.max(20, cardWidthPx - paddingX);

  const getStrWidth = (str: string, charPx: number) => {
    let w = 0;
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      w += (code > 255 || code === 0) ? charPx : charPx * 0.58;
    }
    return w;
  };

  const titleWidth = getStrWidth(title, 8.5);
  const neededTitleLines = Math.max(1, Math.ceil(titleWidth / contentWidth));

  const titleLineHeight = 11.5;
  const timeLineHeight = 10;
  const cardPadY = 4;
  const gapY = 3;

  const totalUsableHeight = Math.max(0, cardHeightPx - cardPadY);
  const maxLinesTotal = Math.max(1, Math.floor(totalUsableHeight / titleLineHeight));

  // 情况 A: 空间极为有限（例如总高度连 28px 都不到），时间直接不显示，留全部空间给标题
  if (totalUsableHeight < 24) {
    return {
      showTime: false,
      maxTitleLines: Math.max(1, Math.floor(totalUsableHeight / titleLineHeight)),
      timeHtml: ''
    };
  }

  // 规则：“若起始时间后有空间写连字符-则写”
  // 时刻宽度估算 (7.5px 字体)：
  // "HH:mm" (5字符) 约 24px
  // "HH:mm -" (7字符含空格) 约 32px
  // "HH:mm - ..." (11字符含空格) 约 46px
  // "HH:mm - HH:mm" (13字符) 约 58px
  const [sPart, ePart] = timeStr.split(' - ');
  const singleTimeWidth = 24;
  const timeWithHyphenWidth = 32;
  const timeWithHyphenDotsWidth = 46;
  const fullRangeWidth = 58;

  let timeHtml = '';
  let showTime = false;

  const canFitFullSingleLine = contentWidth >= fullRangeWidth;
  const canFitSingleTime = contentWidth >= singleTimeWidth;

  // 计算时间显示所需的最小高度 (单行需 10px，双行需 20px)
  const neededTimeHeight = canFitFullSingleLine ? 10 : (canFitSingleTime ? 20 : 10);

  // 检查如果预留时间高度后，标题剩下可用高度
  const titleHeightWithTime = totalUsableHeight - (neededTimeHeight + gapY);
  const titleLinesWithTime = Math.max(0, Math.floor(titleHeightWithTime / titleLineHeight));

  // 如果带上时间后，标题的可用行数不足以完整显示标题（titleLinesWithTime < neededTitleLines）
  // 但如果不带时间，标题完全能够完整展示（maxLinesTotal >= neededTitleLines）
  // 则按用户要求：“如果不显示时间空间足够让本不能完整显示的日程名称完整显示，则显示名称不显示时间”
  if (titleLinesWithTime < neededTitleLines && maxLinesTotal >= neededTitleLines) {
    return {
      showTime: false,
      maxTitleLines: maxLinesTotal,
      timeHtml: ''
    };
  }

  // 如果总高度连容纳标题 1 行 + 时间所需高度都不够（titleLinesWithTime < 1）
  if (titleLinesWithTime < 1) {
    return {
      showTime: false,
      maxTitleLines: maxLinesTotal,
      timeHtml: ''
    };
  }

  // 标题优先：如果标题完整展示需要的行数 neededTitleLines <= titleLinesWithTime
  if (neededTitleLines <= titleLinesWithTime) {
    // 剩余给时间的空间
    // 标题占用 neededTitleLines 行，剩余高度全给时间；如果高度很大，标题也可以用更多行
    const remainingHeightForTime = totalUsableHeight - (neededTitleLines * titleLineHeight + gapY);

    if (remainingHeightForTime >= neededTimeHeight) {
      showTime = true;
      if (canFitFullSingleLine) {
        // 单行完整显示: "17:02 - 21:32"
        timeHtml = `<div class="m-time-token">${timeStr}</div>`;
      } else if (canFitSingleTime && remainingHeightForTime >= 20) {
        // 双行展示：第一行起始时间（若有空间写连字符-则写），第二行结束时间
        // “若起始时间后有空间写连字符-则写”
        const sLine = contentWidth >= timeWithHyphenWidth ? `${sPart} -` : sPart;
        timeHtml = `<div class="m-time-token">${sLine}</div><div class="m-time-token">${ePart || ''}</div>`;
      } else if (canFitSingleTime && remainingHeightForTime < 20) {
        // 只能放下 1 行高度：
        // “若起始时间后有空间写连字符-则写”
        if (contentWidth >= timeWithHyphenDotsWidth) {
          timeHtml = `<div class="m-time-token">${sPart} - ...</div>`;
        } else if (contentWidth >= timeWithHyphenWidth) {
          timeHtml = `<div class="m-time-token">${sPart} -</div>`;
        } else {
          timeHtml = `<div class="m-time-token">${sPart}</div>`;
        }
      } else {
        // 宽度连单个时刻（如 17:02）都无法完整显示在一行，按要求：“要么在一行全部显示，要么就全部换为省略号”
        timeHtml = `<div class="m-time-token">...</div>`;
      }

      // 允许名称利用时间上方所有的剩余空间！
      const maxTitleLines = Math.max(neededTitleLines, Math.floor((totalUsableHeight - neededTimeHeight - gapY) / titleLineHeight));
      return {
        showTime: true,
        maxTitleLines,
        timeHtml
      };
    }
  }

  // 还有一种情况：卡片很大，即使不放时间标题也放不完（例如超长长标题）；或者卡片高度有限，两者都放不全
  // 用户的规则：“日程名称显示的优先级大于日程时间”
  return {
    showTime: false,
    maxTitleLines: maxLinesTotal,
    timeHtml: ''
  };
}

function renderWeekHeaderItemContent(
  hItem: HTMLElement,
  weekdayName: string,
  dateObj: Date,
  isExpanded: boolean
) {
  if (isExpanded) {
    const monthNum = dateObj.getMonth() + 1;
    const dayNum = dateObj.getDate();
    hItem.innerHTML = `
      <span class="m-week-h-name" style="font-weight: 700; font-size: 13px;">周${weekdayName}</span>
      <span class="m-week-h-day" style="font-weight: 700; font-size: 13px; color: var(--m-primary);">${monthNum}月${dayNum}日</span>
      <span class="m-week-h-hint" style="font-size: 11px; color: var(--m-sub); font-weight: 400; margin-left: 6px;">· 点击收起</span>
    `;
  } else {
    hItem.innerHTML = `
      <span>${weekdayName}</span>
      <span class="m-week-h-day">${dateObj.getDate()}</span>
    `;
  }
}

let lastWeekRetractTimestamp = 0;

function setupOutsideDismiss(
  retractFn: () => void,
  hItem: HTMLElement,
  crowdedBlocks: HTMLElement[]
): () => void {
  let active = true;
  const onOutsideClick = (e: MouseEvent) => {
    if (!active) return;
    const target = e.target as HTMLElement | null;
    if (!target) return;
    if (hItem === target || (typeof hItem.contains === 'function' && hItem.contains(target))) {
      return;
    }
    const clickedInside = crowdedBlocks.some(
      (b) => b === target || (typeof b.contains === 'function' && b.contains(target))
    );
    if (!clickedInside) {
      e.stopPropagation();
      e.preventDefault();
      lastWeekRetractTimestamp = Date.now();
      retractFn();
    }
  };

  const timer = setTimeout(() => {
    if (active) {
      document.addEventListener('click', onOutsideClick, true);
    }
  }, 0);

  return () => {
    active = false;
    clearTimeout(timer);
    document.removeEventListener('click', onOutsideClick, true);
  };
}

let currentExpandedMobileWeekCleanup: (() => void) | null = null;
let currentExpandedMobileRetractTimer: ReturnType<typeof setTimeout> | null = null;

export function renderRadialWeekView(
  ctx: CalendarAppContext,
  handlers: MobileViewHandlers
) {
  const headerBar = document.getElementById('m-week-header');
  const columnsGrid = document.getElementById('m-week-columns');
  if (!columnsGrid) return;
  columnsGrid.innerHTML = '';

  const scrollContainer = document.getElementById('m-week-timeline-scroll');
  if (scrollContainer) {
    scrollContainer.scrollTop = 0;
  }

  columnsGrid.style.display = 'flex';
  columnsGrid.style.flexDirection = 'column';
  columnsGrid.style.alignItems = 'center';
  columnsGrid.style.width = '100%';
  columnsGrid.style.height = 'auto';
  columnsGrid.style.minHeight = '100%';
  columnsGrid.style.background = 'transparent';
  columnsGrid.style.backgroundImage = 'none';
  columnsGrid.style.padding = '0 12px 60px';

  const [startD, endD] = getWeekRange(ctx.currentYear, ctx.currentMonth, ctx.currentDay);

  if (headerBar) {
    headerBar.innerHTML = `
      <div style="display: flex; align-items: center; justify-content: space-between; width: 100%; padding: 4px 12px;">
        <span style="font-weight: 700; font-size: 13px; color: #818cf8;">七曜星轨 · 周罗盘</span>
        <span style="font-size: 11px; color: #94a3b8;">${startD.getMonth() + 1}/${startD.getDate()} - ${endD.getMonth() + 1}/${endD.getDate()}</span>
      </div>
    `;
  }

  const container = document.createElement('div');
  container.className = 'astrolabe-dial-container astrolabe-week-dial';

  const availWidth = (typeof window !== 'undefined' ? window.innerWidth : 360);
  const width = columnsGrid.clientWidth || availWidth;
  const size = Math.min(Math.max(280, width - 24), 340);
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.38;
  const innerRadius = size * 0.22;

  container.style.width = `${size}px`;
  container.style.height = `${size}px`;
  container.style.minHeight = `${size}px`;

  const svg = createSvgElement('svg');
  svg.setAttribute('class', 'astrolabe-celestial-canvas');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);

  const ringOuter = createSvgElement('circle');
  ringOuter.setAttribute('cx', String(cx));
  ringOuter.setAttribute('cy', String(cy));
  ringOuter.setAttribute('r', String(radius));
  ringOuter.setAttribute('stroke', 'rgba(129, 140, 248, 0.3)');
  ringOuter.setAttribute('stroke-width', '1.5');
  ringOuter.setAttribute('stroke-dasharray', '4 4');
  ringOuter.setAttribute('fill', 'none');
  svg.appendChild(ringOuter);

  const ringInner = createSvgElement('circle');
  ringInner.setAttribute('cx', String(cx));
  ringInner.setAttribute('cy', String(cy));
  ringInner.setAttribute('r', String(innerRadius));
  ringInner.setAttribute('stroke', 'rgba(56, 189, 248, 0.25)');
  ringInner.setAttribute('stroke-width', '1');
  ringInner.setAttribute('fill', 'none');
  svg.appendChild(ringInner);

  const sevenDaysNames = [
    { name: '周一', yao: '月曜' },
    { name: '周二', yao: '火曜' },
    { name: '周三', yao: '水曜' },
    { name: '周四', yao: '木曜' },
    { name: '周五', yao: '金曜' },
    { name: '周六', yao: '土曜' },
    { name: '周日', yao: '日曜' }
  ];

  const weekDates: Date[] = [];
  const baseDate = new Date(startD);
  for (let i = 0; i < 7; i++) {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + i);
    weekDates.push(d);
  }

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  for (let i = 0; i < 7; i++) {
    const angle = PolarGeometryEngine.dayOfWeekToAngle(i);
    const p1 = PolarGeometryEngine.polarToCartesian(cx, cy, innerRadius, angle);
    const p2 = PolarGeometryEngine.polarToCartesian(cx, cy, radius + 15, angle);

    const ray = createSvgElement('line');
    ray.setAttribute('x1', String(p1.x));
    ray.setAttribute('y1', String(p1.y));
    ray.setAttribute('x2', String(p2.x));
    ray.setAttribute('y2', String(p2.y));
    ray.setAttribute('stroke', 'rgba(129, 140, 248, 0.2)');
    ray.setAttribute('stroke-width', '1');
    ray.setAttribute('stroke-dasharray', '2 3');
    svg.appendChild(ray);

    const curD = weekDates[i]!;
    const dKey = `${curD.getFullYear()}-${String(curD.getMonth() + 1).padStart(2, '0')}-${String(curD.getDate()).padStart(2, '0')}`;
    const dayEvts = getEventsForDay(ctx.events, dKey);

    if (dayEvts.length > 0) {
      const stepHalf = (360 / 14) * 0.7;
      const arcD = PolarGeometryEngine.describeArc(cx, cy, radius * 0.75, angle - stepHalf, angle + stepHalf);
      const arcPath = createSvgElement('path');
      arcPath.setAttribute('d', arcD);
      arcPath.setAttribute('stroke', 'rgba(56, 189, 248, 0.65)');
      arcPath.setAttribute('stroke-width', '4');
      arcPath.setAttribute('stroke-linecap', 'round');
      arcPath.setAttribute('fill', 'none');
      svg.appendChild(arcPath);
    }
  }

  container.appendChild(svg);

  // Determine active selected day within week
  let activeIndex = weekDates.findIndex(
    (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` === ctx.selectedDateKey
  );
  if (activeIndex === -1) {
    activeIndex = weekDates.findIndex(
      (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` === todayStr
    );
    if (activeIndex === -1) activeIndex = 0;
  }

  const selDateObj = weekDates[activeIndex]!;
  const selDateKey = `${selDateObj.getFullYear()}-${String(selDateObj.getMonth() + 1).padStart(2, '0')}-${String(selDateObj.getDate()).padStart(2, '0')}`;

  const hub = document.createElement('div');
  hub.className = 'astrolabe-center-hub';
  const hubSize = innerRadius * 1.6;
  hub.style.width = `${hubSize}px`;
  hub.style.height = `${hubSize}px`;
  hub.style.left = `${cx}px`;
  hub.style.top = `${cy}px`;
  hub.style.transform = 'translate(-50%, -50%)';

  hub.innerHTML = `
    <div class="astrolabe-center-title">七曜罗盘</div>
    <div class="astrolabe-center-sub">${selDateObj.getMonth() + 1}月${selDateObj.getDate()}日 · ${sevenDaysNames[activeIndex]?.yao}</div>
  `;
  container.appendChild(hub);

  const agendaCard = document.createElement('div');
  agendaCard.className = 'astrolabe-agenda-card';

  for (let i = 0; i < 7; i++) {
    const angle = PolarGeometryEngine.dayOfWeekToAngle(i);
    const pos = PolarGeometryEngine.polarToCartesian(cx, cy, radius, angle);
    const curD = weekDates[i]!;
    const dKey = `${curD.getFullYear()}-${String(curD.getMonth() + 1).padStart(2, '0')}-${String(curD.getDate()).padStart(2, '0')}`;
    const isToday = dKey === todayStr;
    const isSelected = i === activeIndex;
    const dayEvts = getEventsForDay(ctx.events, dKey);

    const node = document.createElement('div');
    node.className = `astrolabe-node ${isToday ? 'is-today' : ''} ${isSelected ? 'selected' : ''}`;
    node.style.width = '38px';
    node.style.height = '38px';
    node.style.left = `${pos.x}px`;
    node.style.top = `${pos.y}px`;
    node.style.transform = 'translate(-50%, -50%)';

    node.innerHTML = `
      <span class="astrolabe-node-day">${curD.getDate()}</span>
      <span class="astrolabe-node-lunar">${sevenDaysNames[i]?.yao || ''}</span>
      ${dayEvts.length > 0 ? '<span class="astrolabe-node-dot"></span>' : ''}
    `;

    node.addEventListener('click', (e) => {
      e.stopPropagation();
      container.querySelectorAll('.astrolabe-node').forEach((n) => n.classList.remove('selected'));
      node.classList.add('selected');
      hub.innerHTML = `
        <div class="astrolabe-center-title">七曜罗盘</div>
        <div class="astrolabe-center-sub">${curD.getMonth() + 1}月${curD.getDate()}日 · ${sevenDaysNames[i]?.yao}</div>
      `;
      handlers.onSelectDate(dKey, curD.getFullYear(), curD.getMonth() + 1, curD.getDate());
      renderAstrolabeAgendaCard(agendaCard, dKey, curD, sevenDaysNames[i]?.yao || '', ctx, handlers);
    });

    container.appendChild(node);
  }

  columnsGrid.appendChild(container);

  renderAstrolabeAgendaCard(agendaCard, selDateKey, selDateObj, sevenDaysNames[activeIndex]?.yao || '', ctx, handlers);
  columnsGrid.appendChild(agendaCard);
}

export function renderWeekView(ctx: CalendarAppContext, handlers: MobileViewHandlers) {
  const headerBar = document.getElementById('m-week-header');
  const hoursCol = document.getElementById('m-week-hours-col');
  const columnsGrid = document.getElementById('m-week-columns');
  if (!headerBar || !hoursCol || !columnsGrid) return;

  if (isRadialRingSkin(ctx)) {
    hoursCol.style.display = 'none';
    renderRadialWeekView(ctx, handlers);
    return;
  } else {
    hoursCol.style.display = '';
    columnsGrid.style.display = '';
    columnsGrid.style.flexDirection = '';
    columnsGrid.style.alignItems = '';
    columnsGrid.style.width = '';
    columnsGrid.style.height = '';
    columnsGrid.style.minHeight = '';
    columnsGrid.style.background = '';
    columnsGrid.style.backgroundImage = '';
    columnsGrid.style.padding = '';
  }

  if (currentExpandedMobileRetractTimer) {
    clearTimeout(currentExpandedMobileRetractTimer);
    currentExpandedMobileRetractTimer = null;
  }
  columnsGrid.classList.remove('is-retracting');

  if (currentExpandedMobileWeekCleanup) {
    currentExpandedMobileWeekCleanup();
    currentExpandedMobileWeekCleanup = null;
  }

  const now = new Date();
  headerBar.innerHTML = '';
  const spacerLeft = document.createElement('div');
  spacerLeft.className = 'm-week-h-spacer-l';
  spacerLeft.style.width = '33px';
  spacerLeft.style.flex = '0 0 33px';
  spacerLeft.style.pointerEvents = 'none';
  spacerLeft.style.boxSizing = 'border-box';
  headerBar.appendChild(spacerLeft);

  const spacerRight = document.createElement('div');
  spacerRight.className = `m-week-h-spacer-r ${ctx.expandedWeekDayKey ? 'expanded' : ''}`;
  spacerRight.style.width = ctx.expandedWeekDayKey ? '33px' : '0px';
  spacerRight.style.flex = ctx.expandedWeekDayKey ? '0 0 33px' : '0 0 0px';
  spacerRight.style.pointerEvents = 'none';
  spacerRight.style.boxSizing = 'border-box';

  hoursCol.innerHTML = '';
  columnsGrid.innerHTML = '';

  for (let h = 0; h < 24; h++) {
    const hLabel = document.createElement('div');
    hLabel.className = 'm-hour-label';
    hLabel.textContent = `${h}:00`;
    hoursCol.appendChild(hLabel);
  }

  // 24:00 ending label
  const h24Label = document.createElement('div');
  h24Label.className = 'm-hour-label h24-label';
  h24Label.textContent = '24:00';
  hoursCol.appendChild(h24Label);

  const [monday] = getWeekRange(ctx.currentYear, ctx.currentMonth, ctx.currentDay);
  const weekDays: Date[] = [];
  for (let i = 0; i < 7; i++) {
    weekDays.push(new Date(monday.getTime() + i * 86400000));
  }

  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const weekDayNames = ['一', '二', '三', '四', '五', '六', '日'];

  const allDayCols: {
    dKey: string;
    colEl: HTMLElement;
    hItem: HTMLElement;
    weekdayName: string;
    dateObj: Date;
    crowdedBlocks: HTMLElement[];
  }[] = [];

  weekDays.forEach((dateObj, idx) => {
    const dKey = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
    const weekdayName = weekDayNames[idx] ?? '';
    const isToday = dKey === todayStr;
    const isSelected = dKey === ctx.selectedDateKey;
    const isExpanded = ctx.expandedWeekDayKey === dKey;
    const hasExpandedDay = Boolean(ctx.expandedWeekDayKey);

    const dayEvts = getEventsForDay(ctx.events, dKey);
    const timelineItems: TimelineEventItem[] = dayEvts.map((e) => {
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

    const allocated: ColumnAllocatedItem[] = layoutOverlappingTimeline(timelineItems);

    const hItem = document.createElement('div');
    hItem.className = `m-week-h-item ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''} ${isExpanded ? 'day-expanded' : ''} ${hasExpandedDay && !isExpanded ? 'is-collapsed-sibling' : ''}`;
    hItem.setAttribute('data-date-key', dKey);
    renderWeekHeaderItemContent(hItem, weekdayName, dateObj, isExpanded);

    const colEl = document.createElement('div');
    colEl.className = `m-week-c ${isExpanded ? 'day-expanded' : ''} ${hasExpandedDay && !isExpanded ? 'is-collapsed-sibling' : ''}`;
    colEl.setAttribute('data-date-key', dKey);

    if (hasExpandedDay) {
      if (isExpanded) {
        hItem.style.display = '';
        hItem.style.flex = '1 1 100%';
        hItem.style.width = '100%';
        hItem.style.minWidth = '100%';
        hItem.style.maxWidth = '100%';

        colEl.style.display = '';
        colEl.style.flex = '1 1 100%';
        colEl.style.width = '100%';
        colEl.style.minWidth = '100%';
        colEl.style.maxWidth = '100%';
      } else {
        hItem.style.display = '';
        hItem.style.flex = '0 0 0%';
        hItem.style.width = '0px';
        hItem.style.minWidth = '0px';
        hItem.style.maxWidth = '0px';

        colEl.style.display = '';
        colEl.style.flex = '0 0 0%';
        colEl.style.width = '0px';
        colEl.style.minWidth = '0px';
        colEl.style.maxWidth = '0px';
      }
    } else {
      hItem.style.display = '';
      hItem.style.flex = '1 1 0%';
      hItem.style.width = 'calc(100% / 7)';
      hItem.style.minWidth = '0';
      hItem.style.maxWidth = 'none';

      colEl.style.display = '';
      colEl.style.flex = '1 1 0%';
      colEl.style.width = 'calc(100% / 7)';
      colEl.style.minWidth = '0';
      colEl.style.maxWidth = 'none';
    }

    hItem.addEventListener('click', (e) => {
      e.stopPropagation();
      if (ctx.expandedWeekDayKey === dKey) {
        lastWeekRetractTimestamp = Date.now();
        retractDayCluster();
        return;
      }
      if (Date.now() - lastWeekRetractTimestamp < 500) {
        return;
      }
      headerBar.querySelectorAll('.m-week-h-item').forEach((item) => item.classList.remove('selected'));
      hItem.classList.add('selected');
      handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
    });
    headerBar.appendChild(hItem);

    if (isToday) {
      const minutes = now.getHours() * 60 + now.getMinutes();
      const nowLine = document.createElement('div');
      nowLine.className = 'm-now-line';
      nowLine.style.top = `${TIMELINE_PAD_TOP + (minutes * 48) / 60}px`;
      colEl.appendChild(nowLine);
    }

    const crowdedBlocks: HTMLElement[] = [];
    allDayCols.push({ dKey, colEl, hItem, weekdayName, dateObj, crowdedBlocks });

    function expandDayCluster() {
      if (currentExpandedMobileRetractTimer) {
        clearTimeout(currentExpandedMobileRetractTimer);
        currentExpandedMobileRetractTimer = null;
      }
      columnsGrid?.classList.remove('is-retracting');
      allDayCols.forEach((d) => d.colEl.classList.remove('is-retracting'));
      if (ctx.expandedWeekDayKey === dKey) return;
      if (currentExpandedMobileWeekCleanup) {
        currentExpandedMobileWeekCleanup();
        currentExpandedMobileWeekCleanup = null;
      }
      ctx.expandedWeekDayKey = dKey;
      ctx.selectedDateKey = dKey;

      spacerRight.classList.add('expanded');
      spacerRight.style.width = '33px';
      spacerRight.style.flex = '0 0 33px';

      allDayCols.forEach((day) => {
        if (day.dKey === dKey) {
          day.colEl.classList.remove('is-collapsed-sibling');
          day.colEl.classList.add('day-expanded');
          day.colEl.style.display = '';
          day.colEl.style.flex = '1 1 100%';
          day.colEl.style.width = '100%';
          day.colEl.style.minWidth = '100%';
          day.colEl.style.maxWidth = '100%';

          day.hItem.classList.remove('is-collapsed-sibling');
          day.hItem.classList.add('day-expanded');
          day.hItem.style.display = '';
          day.hItem.style.flex = '1 1 100%';
          day.hItem.style.width = '100%';
          day.hItem.style.minWidth = '100%';
          day.hItem.style.maxWidth = '100%';
          renderWeekHeaderItemContent(day.hItem, day.weekdayName, day.dateObj, true);

          day.crowdedBlocks.forEach((block) => {
            block.classList.remove('cluster-compressed', 'comp', 'is-stacked-behind', 'is-cluster-hovered', 'is-retracting');
            block.classList.add('cluster-expanded');
            block.style.left = block.dataset.expLeft!;
            block.style.width = block.dataset.expWidth!;
            block.style.zIndex = '1';
            block.style.filter = 'none';
            block.style.boxShadow = 'none';
            block.style.transform = 'none';
          });
        } else {
          day.colEl.classList.remove('day-expanded');
          day.colEl.classList.add('is-collapsed-sibling');
          day.colEl.style.display = '';
          day.colEl.style.flex = '0 0 0%';
          day.colEl.style.width = '0px';
          day.colEl.style.minWidth = '0px';
          day.colEl.style.maxWidth = '0px';

          day.hItem.classList.remove('day-expanded');
          day.hItem.classList.add('is-collapsed-sibling');
          day.hItem.style.display = '';
          day.hItem.style.flex = '0 0 0%';
          day.hItem.style.width = '0px';
          day.hItem.style.minWidth = '0px';
          day.hItem.style.maxWidth = '0px';
        }
      });

      currentExpandedMobileWeekCleanup = setupOutsideDismiss(retractDayCluster, hItem, crowdedBlocks);
    }

    function retractDayCluster() {
      if (currentExpandedMobileRetractTimer) {
        clearTimeout(currentExpandedMobileRetractTimer);
        currentExpandedMobileRetractTimer = null;
      }
      if (ctx.expandedWeekDayKey !== dKey) return;
      if (currentExpandedMobileWeekCleanup) {
        currentExpandedMobileWeekCleanup();
        currentExpandedMobileWeekCleanup = null;
      }
      ctx.expandedWeekDayKey = null;

      spacerRight.classList.remove('expanded');
      spacerRight.style.width = '0px';
      spacerRight.style.flex = '0 0 0px';

      columnsGrid?.classList.add('is-retracting');

      allDayCols.forEach((day) => {
        day.colEl.classList.remove('day-expanded', 'is-collapsed-sibling');
        day.colEl.classList.add('is-retracting');
        day.colEl.style.display = '';
        day.colEl.style.flex = '1 1 0%';
        day.colEl.style.width = 'calc(100% / 7)';
        day.colEl.style.minWidth = '0';
        day.colEl.style.maxWidth = 'none';

        day.hItem.classList.remove('day-expanded', 'is-collapsed-sibling');
        day.hItem.style.display = '';
        day.hItem.style.flex = '1 1 0%';
        day.hItem.style.width = 'calc(100% / 7)';
        day.hItem.style.minWidth = '0';
        day.hItem.style.maxWidth = 'none';

        if (day.dKey === dKey) {
          renderWeekHeaderItemContent(day.hItem, day.weekdayName, day.dateObj, false);

          day.crowdedBlocks.forEach((block) => {
            block.classList.remove('cluster-expanded', 'is-cluster-hovered');
            block.classList.add('cluster-compressed', 'comp', 'is-retracting');
            const colIdx = Number(block.dataset.columnIndex);
            if (colIdx > 0) {
              block.classList.add('is-stacked-behind');
            }
            block.style.left = block.dataset.compLeft!;
            block.style.width = block.dataset.compWidth!;
            block.style.zIndex = block.dataset.compZindex!;
            block.style.filter = block.dataset.compFilter!;
            block.style.boxShadow = block.dataset.compShadow!;
            block.style.transform = 'none';
          });

          const onRetractDone = () => {
            columnsGrid?.classList.remove('is-retracting');
            allDayCols.forEach((d) => d.colEl.classList.remove('is-retracting'));
            day.crowdedBlocks.forEach((block) => {
              block.classList.remove('is-retracting');
            });
            currentExpandedMobileRetractTimer = null;
          };

          const isTestEnv = typeof process !== 'undefined' && (Boolean(process.env?.VITEST) || process.env?.NODE_ENV === 'test');
          if (isTestEnv) {
            onRetractDone();
          } else {
            currentExpandedMobileRetractTimer = setTimeout(onRetractDone, 80);
          }
        }
      });
    }

    allocated.forEach((item) => {
      const evtRaw = dayEvts.find((x) => x.id === item.id);
      const top = TIMELINE_PAD_TOP + (item.startMinute * 48) / 60;
      const height = Math.max(18, ((item.endMinute - item.startMinute) * 48) / 60);

      const isClusterCrowded = item.totalColumns >= 3;
      const M = item.totalColumns;
      const k = item.columnIndex;

      const widthPercent = 100 / M;
      const expLeft = `${k * widthPercent}%`;
      const expWidth = `calc(${widthPercent}% - 2px)`;

      let compLeft = expLeft;
      let compWidth = expWidth;
      let compZIndex = '1';
      let compFilter = 'none';
      let compShadow = 'none';
      let isStackedBehind = false;

      if (isClusterCrowded) {
        if (k === 0) {
          compLeft = '0%';
          compWidth = 'calc(50% - 2px)';
          compZIndex = '10';
          compFilter = 'none';
          compShadow = '2px 0 6px rgba(0, 0, 0, 0.14)';
          isStackedBehind = false;
        } else {
          const step = 50 / (M - 1);
          compLeft = `${k * step}%`;
          compWidth = 'calc(50% - 2px)';
          compZIndex = String(10 - k);
          const gray = Math.min(100, Math.round(k * 28));
          const bright = Math.max(0.68, +(1 - k * 0.08).toFixed(2));
          compFilter = `grayscale(${gray}%) brightness(${bright})`;
          compShadow = k === M - 1 ? 'none' : '2px 0 6px rgba(0, 0, 0, 0.12)';
          isStackedBehind = true;
        }
      }

      const curLeft = isExpanded ? expLeft : compLeft;
      const curWidth = isExpanded ? expWidth : compWidth;
      const curZIndex = isExpanded ? '1' : compZIndex;
      const curFilter = isExpanded ? 'none' : compFilter;
      const curShadow = isExpanded ? 'none' : compShadow;
      const curStacked = isExpanded ? false : isStackedBehind;

      const catColor = getCategoryColor(evtRaw?.category_id || 'work');
      const sStr = formatMinutesToTime(item.startMinute);
      const eStr = formatMinutesToTime(item.endMinute);

      const approxColWidth = isExpanded ? (columnsGrid.clientWidth || 300) : Math.max(38, (columnsGrid.clientWidth || 300) / 7);
      const cardWidthPx = Math.max(20, (approxColWidth * (isClusterCrowded && !isExpanded ? 50 : widthPercent)) / 100);
      const timeStr = `${sStr} - ${eStr}`;

      const { showTime, maxTitleLines, timeHtml } = prioritizeTitleCardLayout(
        item.title,
        timeStr,
        cardWidthPx,
        height
      );
      const canRenderTime = showTime;

      const evtBlock = document.createElement('div');
      let blockClasses = 'm-event-b';
      if (isClusterCrowded) {
        blockClasses += isExpanded ? ' cluster-expanded' : ' cluster-compressed comp';
        if (curStacked) {
          blockClasses += ' is-stacked-behind';
        }
      }
      if (!canRenderTime) {
        blockClasses += ' no-time';
      }

      evtBlock.className = blockClasses;
      evtBlock.style.top = `${top}px`;
      evtBlock.style.height = `${height}px`;
      evtBlock.style.left = curLeft;
      evtBlock.style.width = curWidth;
      evtBlock.style.zIndex = curZIndex;
      evtBlock.style.filter = curFilter;
      evtBlock.style.boxShadow = curShadow;
      evtBlock.style.borderLeftColor = catColor.border;
      evtBlock.style.backgroundColor = 'var(--m-card, var(--card-bg, #ffffff))';
      evtBlock.style.backgroundImage = `linear-gradient(${catColor.bg}, ${catColor.bg})`;
      evtBlock.title = `${item.title} (${timeStr})`;

      evtBlock.dataset.compLeft = compLeft;
      evtBlock.dataset.compWidth = compWidth;
      evtBlock.dataset.compZindex = compZIndex;
      evtBlock.dataset.compFilter = compFilter;
      evtBlock.dataset.compShadow = compShadow;
      evtBlock.dataset.expLeft = expLeft;
      evtBlock.dataset.expWidth = expWidth;
      evtBlock.dataset.expZindex = '1';
      evtBlock.dataset.expFilter = 'none';
      evtBlock.dataset.expShadow = 'none';
      evtBlock.dataset.isCrowded = String(isClusterCrowded);
      evtBlock.dataset.columnIndex = String(k);
      evtBlock.dataset.clusterId = item.clusterId || 'cluster_0';
      evtBlock.setAttribute('data-entity-id', item.id);

      const titleDiv = document.createElement('div');
      titleDiv.className = 'm-evt-title';
      titleDiv.style.webkitLineClamp = String(maxTitleLines);
      titleDiv.style.setProperty('line-clamp', String(maxTitleLines));
      titleDiv.textContent = item.title;
      evtBlock.appendChild(titleDiv);

      if (canRenderTime) {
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
        evtBlock.appendChild(timeDiv);
      }

      if (isClusterCrowded) {
        crowdedBlocks.push(evtBlock);
      }

      evtBlock.addEventListener('click', (e) => {
        e.stopPropagation();
        if (isClusterCrowded && ctx.expandedWeekDayKey !== dKey) {
          expandDayCluster();
        } else {
          handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
          if (document.getElementById('blocko-global-preview-host')) {
            openMobilePreview(ctx, { type: 'event', eventId: item.id }, handlers);
          } else if (evtRaw) {
            handlers.onOpenEditModal(evtRaw);
          }
        }
      });

      colEl.appendChild(evtBlock);
    });

    // Group crowded blocks by cluster for unified hover interaction
    const clusterMap = new Map<string, HTMLElement[]>();
    crowdedBlocks.forEach((block) => {
      const cId = block.dataset.clusterId || 'default';
      if (!clusterMap.has(cId)) clusterMap.set(cId, []);
      clusterMap.get(cId)!.push(block);
    });

    clusterMap.forEach((blocks) => {
      blocks.forEach((block) => {
        block.addEventListener('mouseenter', () => {
          if (block.classList.contains('cluster-compressed')) {
            blocks.forEach((b) => b.classList.add('is-cluster-hovered'));
          }
        });

        block.addEventListener('mouseleave', (e) => {
          const related = e.relatedTarget as Node | null;
          if (related && blocks.some((b) => b === related || (typeof b.contains === 'function' && b.contains(related)))) {
            return;
          }
          blocks.forEach((b) => b.classList.remove('is-cluster-hovered'));
        });
      });
    });

    colEl.addEventListener('mouseleave', () => {
      crowdedBlocks.forEach((b) => b.classList.remove('is-cluster-hovered'));
    });

    colEl.addEventListener('click', (e) => {
      if (e.target === colEl || (e.target as HTMLElement).classList.contains('m-hour-slot')) {
        if (ctx.expandedWeekDayKey === dKey) {
          e.stopPropagation();
          lastWeekRetractTimestamp = Date.now();
          retractDayCluster();
        }
      }
    });

    if (isExpanded && crowdedBlocks.length > 0) {
      currentExpandedMobileWeekCleanup = setupOutsideDismiss(retractDayCluster, hItem, crowdedBlocks);
    }

    columnsGrid.appendChild(colEl);
  });

  headerBar.appendChild(spacerRight);

  const scrollContainer = document.getElementById('m-week-timeline-scroll');
  if (scrollContainer) {
    scrollContainer.scrollTop = TIMELINE_PAD_TOP + (480 * 48) / 60;
    const updateScrollbarPad = () => {
      const scrollbarWidth = scrollContainer.offsetWidth - scrollContainer.clientWidth;
      headerBar.style.paddingRight = `${scrollbarWidth}px`;
    };
    updateScrollbarPad();
    headerBar.scrollLeft = scrollContainer.scrollLeft;

    if (!scrollContainer.dataset.hasWeekScrollHandler) {
      scrollContainer.addEventListener('scroll', () => {
        const hb = document.getElementById('m-week-header');
        if (hb) {
          hb.scrollLeft = scrollContainer.scrollLeft;
        }
      });
      window.addEventListener('resize', () => {
        const sc = document.getElementById('m-week-timeline-scroll');
        const hb = document.getElementById('m-week-header');
        if (sc && hb) {
          const sw = sc.offsetWidth - sc.clientWidth;
          hb.style.paddingRight = `${sw}px`;
        }
      }, { passive: true });
      scrollContainer.dataset.hasWeekScrollHandler = 'true';
    }
  }
}

export function renderRadialDayView(
  ctx: CalendarAppContext,
  handlers: MobileViewHandlers
) {
  const headerBar = document.getElementById('m-day-header');
  const colArea = document.getElementById('m-day-column');
  if (!colArea) return;
  colArea.innerHTML = '';

  const scrollContainer = document.getElementById('m-day-timeline-scroll');
  if (scrollContainer) {
    scrollContainer.scrollTop = 0;
  }

  colArea.style.display = 'flex';
  colArea.style.flexDirection = 'column';
  colArea.style.alignItems = 'center';
  colArea.style.width = '100%';
  colArea.style.height = 'auto';
  colArea.style.minHeight = '100%';
  colArea.style.background = 'transparent';
  colArea.style.backgroundImage = 'none';
  colArea.style.padding = '0 12px 60px';

  const [y, m, d] = ctx.selectedDateKey.split('-').map(Number);
  const targetDate = new Date(y!, m! - 1, d!);
  const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const lunarInfo = getLunarDateInfo(y!, m!, d!);
  const holiday = getHolidayStatus(y!, m!, d!);

  let holidayBadge = '';
  if (holiday) {
    holidayBadge = `<span class="m-badge ${holiday.isWork ? 'work' : 'rest'}" style="position: static; margin-left: 6px; transform: none; display: inline-block;">${holiday.name} (${holiday.isWork ? '班' : '休'})</span>`;
  }

  if (headerBar) {
    headerBar.innerHTML = `
      <div style="display: flex; align-items: center; justify-content: space-between; width: 100%;">
        <div style="display: flex; align-items: center;">
          <span style="font-weight: 700; font-size: 12.5px; color: #818cf8;">${ctx.selectedDateKey} · ${dayNames[targetDate.getDay()]}</span>
          ${holidayBadge}
        </div>
        <span style="font-size: 9.5px; color: var(--m-sub); font-weight: normal;">恒星时 24辰星盘 · ${lunarInfo.solarTerm || lunarInfo.lunarDayChinese}</span>
      </div>
    `;
  }

  const container = document.createElement('div');
  container.className = 'astrolabe-dial-container astrolabe-day-dial';

  const availWidth = (typeof window !== 'undefined' ? window.innerWidth : 360);
  const width = colArea.clientWidth || availWidth;
  const size = Math.min(Math.max(280, width - 24), 340);
  const cx = size / 2;
  const cy = size / 2;
  const dialRadius = size * 0.42;
  const eventArcRadius = size * 0.28;
  const innerRadius = size * 0.18;

  container.style.width = `${size}px`;
  container.style.height = `${size}px`;
  container.style.minHeight = `${size}px`;

  const svg = createSvgElement('svg');
  svg.setAttribute('class', 'astrolabe-celestial-canvas');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);

  const dialCircle = createSvgElement('circle');
  dialCircle.setAttribute('cx', String(cx));
  dialCircle.setAttribute('cy', String(cy));
  dialCircle.setAttribute('r', String(dialRadius));
  dialCircle.setAttribute('stroke', 'rgba(129, 140, 248, 0.35)');
  dialCircle.setAttribute('stroke-width', '1.5');
  dialCircle.setAttribute('fill', 'none');
  svg.appendChild(dialCircle);

  // Day & Night Shaded Celestial Arcs
  // 昼弧: 06:00 (90°) ~ 18:00 (270°) 为白昼微光弧 (晨昼自右向底向左)
  const dayArcD = PolarGeometryEngine.describeArc(cx, cy, dialRadius, 90, 270);
  const dayArc = createSvgElement('path');
  dayArc.setAttribute('d', dayArcD);
  dayArc.setAttribute('stroke', 'rgba(56, 189, 248, 0.28)');
  dayArc.setAttribute('stroke-width', '8');
  dayArc.setAttribute('fill', 'none');
  svg.appendChild(dayArc);

  // 夜弧: 18:00 (270°) ~ 06:00 (90°) 为墨夜星空弧 (子夜0点在正上方)
  const nightArcD = PolarGeometryEngine.describeArc(cx, cy, dialRadius, 270, 90);
  const nightArc = createSvgElement('path');
  nightArc.setAttribute('d', nightArcD);
  nightArc.setAttribute('stroke', 'rgba(99, 102, 241, 0.22)');
  nightArc.setAttribute('stroke-width', '8');
  nightArc.setAttribute('fill', 'none');
  svg.appendChild(nightArc);

  // Event Orbital Arcs
  const dayEvts = getEventsForDay(ctx.events, ctx.selectedDateKey);
  dayEvts.forEach((evt, idx) => {
    const s = new Date(evt.start_timestamp);
    const end = new Date(evt.end_timestamp);
    const startMin = evt.is_all_day ? 0 : s.getHours() * 60 + s.getMinutes();
    let endMin = evt.is_all_day ? 1440 : end.getHours() * 60 + end.getMinutes();
    if (endMin <= startMin) endMin = startMin + 30;

    const startAngle = PolarGeometryEngine.minuteToDayAngle(startMin);
    const endAngle = PolarGeometryEngine.minuteToDayAngle(endMin);

    const rOffset = eventArcRadius + (idx % 3) * 12;
    const arcD = PolarGeometryEngine.describeArc(cx, cy, rOffset, startAngle, endAngle);
    const catColor = getCategoryColor(evt.category_id || 'work');

    const arcEl = createSvgElement('path');
    arcEl.setAttribute('class', 'astrolabe-event-arc');
    arcEl.setAttribute('d', arcD);
    arcEl.setAttribute('stroke', catColor.border);
    arcEl.setAttribute('stroke-width', '6');
    arcEl.style.pointerEvents = 'auto';

    const arcTitle = createSvgElement('title');
    arcTitle.textContent = `${evt.title} (${formatMinutesToTime(startMin)} - ${formatMinutesToTime(endMin)})`;
    arcEl.appendChild(arcTitle);

    arcEl.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onOpenEditModal(evt);
    });

    svg.appendChild(arcEl);
  });

  container.appendChild(svg);

  // Center Hub
  const hub = document.createElement('div');
  hub.className = 'astrolabe-center-hub';
  const hubSize = innerRadius * 1.8;
  hub.style.width = `${hubSize}px`;
  hub.style.height = `${hubSize}px`;
  hub.style.left = `${cx}px`;
  hub.style.top = `${cy}px`;
  hub.style.transform = 'translate(-50%, -50%)';

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const isToday = ctx.selectedDateKey === todayStr;

  hub.innerHTML = `
    <div class="astrolabe-center-title">${m}月${d}日</div>
    <div class="astrolabe-center-sub">${dayEvts.length} 项日程</div>
  `;

  hub.addEventListener('click', () => {
    handlers.onOpenCreateModal(ctx.selectedDateKey);
  });

  container.appendChild(hub);

  // 24 Hour Ticks/Nodes
  const majorHours = [0, 6, 12, 18];
  const hourLabels: Record<number, string> = {
    0: '0:00 (子)',
    6: '6:00 (卯)',
    12: '12:00 (午)',
    18: '18:00 (酉)'
  };

  for (let h = 0; h < 24; h++) {
    const angle = PolarGeometryEngine.minuteToDayAngle(h * 60);
    const isMajor = majorHours.includes(h);
    const nodePos = PolarGeometryEngine.polarToCartesian(cx, cy, dialRadius, angle);

    const hourTick = document.createElement('div');
    hourTick.className = `astrolabe-node ${isMajor ? 'selected' : ''}`;
    const tickSize = isMajor ? 26 : 18;
    hourTick.style.width = `${tickSize}px`;
    hourTick.style.height = `${tickSize}px`;
    hourTick.style.left = `${nodePos.x}px`;
    hourTick.style.top = `${nodePos.y}px`;
    hourTick.style.transform = 'translate(-50%, -50%)';

    hourTick.innerHTML = `
      <span class="astrolabe-node-day" style="font-size: ${isMajor ? '11px' : '9px'};">${isMajor ? h : ''}</span>
    `;
    hourTick.title = hourLabels[h] || `${h}:00`;

    hourTick.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onOpenCreateModal(ctx.selectedDateKey, h * 60);
    });

    container.appendChild(hourTick);
  }

  if (isToday) {
    const currentMin = now.getHours() * 60 + now.getMinutes();
    const pointerAngle = PolarGeometryEngine.minuteToDayAngle(currentMin);
    const pointer = document.createElement('div');
    pointer.className = 'astrolabe-ray-pointer';
    pointer.style.width = `${dialRadius}px`;
    pointer.style.transform = `rotate(${pointerAngle - 90}deg)`;
    container.appendChild(pointer);
  }

  colArea.appendChild(container);

  const agendaCard = document.createElement('div');
  agendaCard.className = 'astrolabe-agenda-card';
  renderAstrolabeAgendaCard(agendaCard, ctx.selectedDateKey, targetDate, dayNames[targetDate.getDay()] ?? '', ctx, handlers);
  colArea.appendChild(agendaCard);
}

export function renderDayView(ctx: CalendarAppContext, handlers: MobileViewHandlers) {
  const headerBar = document.getElementById('m-day-header');
  const hoursCol = document.getElementById('m-day-hours-col');
  const colArea = document.getElementById('m-day-column');
  if (!headerBar || !hoursCol || !colArea) return;

  if (isRadialRingSkin(ctx)) {
    hoursCol.style.display = 'none';
    renderRadialDayView(ctx, handlers);
    return;
  } else {
    hoursCol.style.display = '';
    colArea.style.display = '';
    colArea.style.flexDirection = '';
    colArea.style.alignItems = '';
    colArea.style.width = '';
    colArea.style.height = '';
    colArea.style.minHeight = '';
    colArea.style.background = '';
    colArea.style.backgroundImage = '';
    colArea.style.padding = '';
  }

  const now = new Date();
  hoursCol.replaceChildren();
  colArea.replaceChildren();
  headerBar.replaceChildren();

  const [y, m, d] = ctx.selectedDateKey.split('-').map(Number);
  const targetDate = new Date(y!, m! - 1, d!);
  const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const lunarInfo = getLunarDateInfo(y!, m!, d!);
  const holiday = getHolidayStatus(y!, m!, d!);

  const hdrRow = document.createElement('div');
  hdrRow.style.cssText = 'display: flex; align-items: center; justify-content: space-between; width: 100%;';
  const hdrLeft = document.createElement('div');
  hdrLeft.style.cssText = 'display: flex; align-items: center;';
  const hdrDate = document.createElement('span');
  hdrDate.style.cssText = 'font-weight: 700; font-size: 12.5px;';
  hdrDate.textContent = `${ctx.selectedDateKey} · ${dayNames[targetDate.getDay()] ?? ''}`;
  hdrLeft.appendChild(hdrDate);
  if (holiday) {
    const holEl = document.createElement('span');
    holEl.className = `m-badge ${holiday.isWork ? 'work' : 'rest'}`;
    holEl.style.cssText = 'position: static; margin-left: 6px; transform: none; display: inline-block;';
    holEl.textContent = `${holiday.name} (${holiday.isWork ? '班' : '休'})`;
    hdrLeft.appendChild(holEl);
  }
  const hdrLunar = document.createElement('span');
  hdrLunar.style.cssText = 'font-size: 9.5px; color: var(--m-sub); font-weight: normal;';
  hdrLunar.textContent = `农历${lunarInfo.lunarMonthChinese}${lunarInfo.lunarDayChinese}${lunarInfo.solarTerm ? ` · ${lunarInfo.solarTerm}` : ''}`;
  hdrRow.appendChild(hdrLeft);
  hdrRow.appendChild(hdrLunar);
  headerBar.appendChild(hdrRow);

  for (let h = 0; h < 24; h++) {
    const hLabel = document.createElement('div');
    hLabel.className = 'm-hour-label';
    hLabel.textContent = `${h}:00`;
    hoursCol.appendChild(hLabel);

    const slot = document.createElement('div');
    slot.className = 'm-hour-slot';
    slot.addEventListener('click', () => {
      handlers.onOpenCreateModal(ctx.selectedDateKey, h * 60);
    });
    colArea.appendChild(slot);
  }

  // 24:00 ending label
  const h24Label = document.createElement('div');
  h24Label.className = 'm-hour-label h24-label';
  h24Label.textContent = '24:00';
  hoursCol.appendChild(h24Label);

  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (ctx.selectedDateKey === todayStr) {
    const minutes = now.getHours() * 60 + now.getMinutes();
    const nowLine = document.createElement('div');
    nowLine.className = 'm-now-line';
    nowLine.style.top = `${TIMELINE_PAD_TOP + (minutes * 48) / 60}px`;
    colArea.appendChild(nowLine);
  }

  const dayEvts = getEventsForDay(ctx.events, ctx.selectedDateKey);
  const timelineItems: TimelineEventItem[] = dayEvts.map((e) => {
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

  const allocated: ColumnAllocatedItem[] = layoutOverlappingTimeline(timelineItems);

  allocated.forEach((item) => {
    const evtRaw = dayEvts.find((x) => x.id === item.id);
    const top = TIMELINE_PAD_TOP + (item.startMinute * 48) / 60;
    const height = Math.max(18, ((item.endMinute - item.startMinute) * 48) / 60);
    const widthPercent = 100 / item.totalColumns;
    const leftPercent = item.columnIndex * widthPercent;

    const catColor = getCategoryColor(evtRaw?.category_id || 'work');
    const sStr = formatMinutesToTime(item.startMinute);
    const eStr = formatMinutesToTime(item.endMinute);

    const approxColWidth = Math.max(120, (colArea.clientWidth || 300));
    const cardWidthPx = Math.max(20, (approxColWidth * widthPercent) / 100);
    const timeStr = `${sStr} - ${eStr}`;

    const { showTime, maxTitleLines, timeHtml } = prioritizeTitleCardLayout(
      item.title,
      timeStr,
      cardWidthPx,
      height
    );

    const evtBlock = document.createElement('div');
    evtBlock.className = `m-event-b blocko-slice ${!showTime ? 'no-time' : ''}`;
    evtBlock.setAttribute('data-entity-id', item.id);
    evtBlock.style.top = `${top}px`;
    evtBlock.style.height = `${height}px`;
    evtBlock.style.left = `${leftPercent}%`;
    evtBlock.style.width = `calc(${widthPercent}% - 4px)`;
    evtBlock.style.borderLeftColor = catColor.border;
    evtBlock.style.background = catColor.bg;
    evtBlock.title = `${item.title} (${timeStr})`;

    const titleDiv = document.createElement('div');
    titleDiv.className = 'm-evt-title';
    titleDiv.style.webkitLineClamp = String(maxTitleLines);
    titleDiv.style.setProperty('line-clamp', String(maxTitleLines));
    titleDiv.textContent = item.title;
    evtBlock.appendChild(titleDiv);

    if (showTime) {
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
      evtBlock.appendChild(timeDiv);
    }

    evtBlock.addEventListener('click', (e) => {
      e.stopPropagation();
      if (document.getElementById('blocko-global-preview-host')) {
        openMobilePreview(ctx, { type: 'event', eventId: item.id }, handlers);
      } else if (evtRaw) {
        handlers.onOpenEditModal(evtRaw);
      }
    });

    colArea.appendChild(evtBlock);
  });

  const scrollContainer = document.getElementById('m-day-timeline-scroll');
  if (scrollContainer) {
    scrollContainer.scrollTop = TIMELINE_PAD_TOP + (480 * 48) / 60;
  }
}

export function renderRadialYearView(
  ctx: CalendarAppContext,
  handlers: MobileViewHandlers
) {
  const containerGrid = document.getElementById('m-year-grid');
  if (!containerGrid) return;
  containerGrid.innerHTML = '';

  containerGrid.style.display = 'flex';
  containerGrid.style.alignItems = 'center';
  containerGrid.style.justifyContent = 'center';
  containerGrid.style.width = '100%';
  containerGrid.style.height = '100%';
  containerGrid.style.gridTemplateColumns = 'none';

  const container = document.createElement('div');
  container.className = 'astrolabe-dial-container astrolabe-year-dial';

  const availWidth = (typeof window !== 'undefined' ? window.innerWidth : 360);
  const width = containerGrid.clientWidth || availWidth;
  const size = Math.min(Math.max(280, width - 24), 340);
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.40;
  const innerRadius = size * 0.22;

  container.style.width = `${size}px`;
  container.style.height = `${size}px`;
  container.style.minHeight = `${size}px`;

  const svg = createSvgElement('svg');
  svg.setAttribute('class', 'astrolabe-celestial-canvas');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);

  const ringOuter = createSvgElement('circle');
  ringOuter.setAttribute('cx', String(cx));
  ringOuter.setAttribute('cy', String(cy));
  ringOuter.setAttribute('r', String(radius));
  ringOuter.setAttribute('stroke', 'rgba(129, 140, 248, 0.35)');
  ringOuter.setAttribute('stroke-width', '1.5');
  ringOuter.setAttribute('stroke-dasharray', '4 4');
  ringOuter.setAttribute('fill', 'none');
  svg.appendChild(ringOuter);

  const ringInner = createSvgElement('circle');
  ringInner.setAttribute('cx', String(cx));
  ringInner.setAttribute('cy', String(cy));
  ringInner.setAttribute('r', String(innerRadius));
  ringInner.setAttribute('stroke', 'rgba(56, 189, 248, 0.25)');
  ringInner.setAttribute('stroke-width', '1');
  ringInner.setAttribute('fill', 'none');
  svg.appendChild(ringInner);

  for (const deg of [-90, 0, 90, 180]) {
    const p1 = PolarGeometryEngine.polarToCartesian(cx, cy, innerRadius, deg);
    const p2 = PolarGeometryEngine.polarToCartesian(cx, cy, radius + 15, deg);
    const line = createSvgElement('line');
    line.setAttribute('x1', String(p1.x));
    line.setAttribute('y1', String(p1.y));
    line.setAttribute('x2', String(p2.x));
    line.setAttribute('y2', String(p2.y));
    line.setAttribute('stroke', 'rgba(99, 102, 241, 0.25)');
    line.setAttribute('stroke-width', '1');
    line.setAttribute('stroke-dasharray', '2 3');
    svg.appendChild(line);
  }

  container.appendChild(svg);

  const hub = document.createElement('div');
  hub.className = 'astrolabe-center-hub';
  const hubSize = innerRadius * 1.6;
  hub.style.width = `${hubSize}px`;
  hub.style.height = `${hubSize}px`;
  hub.style.left = `${cx}px`;
  hub.style.top = `${cy}px`;
  hub.style.transform = 'translate(-50%, -50%)';

  const lunar = getLunarDateInfo(ctx.currentYear, 1, 1);
  hub.innerHTML = `
    <div class="astrolabe-center-title">${ctx.currentYear}年</div>
    <div class="astrolabe-center-sub">${lunar.yearGanZhi}${lunar.yearShengXiao}年 · 周天</div>
  `;
  container.appendChild(hub);

  const now = new Date();
  const isCurrentYear = now.getFullYear() === ctx.currentYear;
  const currentMonthNum = now.getMonth() + 1;

  for (let m = 1; m <= 12; m++) {
    const angle = PolarGeometryEngine.monthToYearAngle(m);
    const pos = PolarGeometryEngine.polarToCartesian(cx, cy, radius, angle);
    const isCurrentMonth = isCurrentYear && m === currentMonthNum;

    const node = document.createElement('div');
    node.className = `astrolabe-node ${isCurrentMonth ? 'is-today' : ''}`;
    node.style.width = '34px';
    node.style.height = '34px';
    node.style.left = `${pos.x}px`;
    node.style.top = `${pos.y}px`;
    node.style.transform = 'translate(-50%, -50%)';

    node.innerHTML = `
      <span class="astrolabe-node-day">${m}月</span>
    `;

    node.addEventListener('click', (e) => {
      e.stopPropagation();
      ctx.currentMonth = m;
      ctx.currentView = 'month';
      handlers.onRefreshView();
    });

    container.appendChild(node);
  }

  containerGrid.appendChild(container);
}

export function renderYearView(ctx: CalendarAppContext, handlers: MobileViewHandlers) {
  const container = document.getElementById('m-year-grid');
  if (!container) return;

  if (isRadialRingSkin(ctx)) {
    renderRadialYearView(ctx, handlers);
    return;
  } else {
    container.style.display = '';
    container.style.alignItems = '';
    container.style.justifyContent = '';
    container.style.width = '';
    container.style.height = '';
    container.style.gridTemplateColumns = '';
  }

  container.innerHTML = '';

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const isCurrentYear = now.getFullYear() === ctx.currentYear;
  const currentMonthNum = now.getMonth() + 1;

  for (let m = 1; m <= 12; m++) {
    const isCurrentMonth = isCurrentYear && m === currentMonthNum;
    const card = document.createElement('div');
    card.className = `m-year-card blocko-month-cluster ${isCurrentMonth ? 'current-month' : ''}`;
    card.setAttribute('data-month', String(m));

    const headerDiv = document.createElement('div');
    headerDiv.className = 'm-year-h';
    headerDiv.textContent = `${m}月`;
    const wdDiv = document.createElement('div');
    wdDiv.className = 'm-year-weekdays';
    ['一', '二', '三', '四', '五', '六', '日'].forEach((dStr, idx) => {
      const sp = document.createElement('span');
      if (idx >= 5) sp.className = 'we';
      sp.textContent = dStr;
      wdDiv.appendChild(sp);
    });
    const miniGrid = document.createElement('div');
    miniGrid.className = 'm-year-mini';
    miniGrid.id = `m-mini-${m}`;

    card.appendChild(headerDiv);
    card.appendChild(wdDiv);
    card.appendChild(miniGrid);

    const manifest = getActiveSkinManifest(ctx);
    const jumpCfg = (manifest.views?.year as Record<string, any> | undefined)?.navigation_jump;

    card.addEventListener('click', () => {
      const host = document.getElementById('blocko-global-preview-host');
      if (host && jumpCfg?.trigger !== 'click' && jumpCfg?.trigger !== 'single_click' && !(ctx.activePreview?.type === 'month' && ctx.activePreview.month === m)) {
        openMobilePreview(ctx, { type: 'month', year: ctx.currentYear, month: m }, handlers);
        return;
      }
      if (ctx.activePreview) {
        retractMobilePreview(ctx, handlers, { immediate: true });
      }
      ctx.currentMonth = m;
      ctx.currentView = (jumpCfg?.enabled !== false && jumpCfg?.target_view) || 'month';
      handlers.onRefreshView();
    });

    if (miniGrid) {
      // Use getMonthMatrix so months with 5 weeks only render 5 rows without empty trailing rows
      const cells = getMonthMatrix(ctx.currentYear, m);
      cells.forEach((cell: MonthMatrixCell) => {
        const miniDay = document.createElement('div');
        const hasEvents = cell.isCurrentMonth && getEventsForDay(ctx.events, cell.dateKey).length > 0;
        const isToday = cell.dateKey === todayStr;

        miniDay.className = `m-ym-day ${!cell.isCurrentMonth ? 'other' : ''} ${hasEvents ? 'has-evt' : ''} ${isToday ? 'today' : ''}`;
        miniDay.textContent = String(cell.day);
        miniGrid.appendChild(miniDay);
      });
    }

    container.appendChild(card);
  }
}

export function renderSidebarDetails(ctx: CalendarAppContext, handlers: MobileViewHandlers) {
  const det = document.getElementById('m-selected-details');
  const heading = document.getElementById('m-selected-date-heading');
  const eventsList = document.getElementById('m-selected-events');
  const agendaTitle = document.getElementById('m-agenda-title');

  const [y, m, d] = ctx.selectedDateKey.split('-').map(Number);
  if (!y || !m || !d) return;

  const lunar = getLunarDateInfo(y, m, d);
  const holiday = getHolidayStatus(y, m, d);

  // Concrete date without weekday
  if (heading) {
    heading.textContent = `${y}年${m}月${d}日`;
  }

  // 只有节日当天才显示节日，其余因该节日放假的天不显示
  const festivals: string[] = lunar.festivals || [];
  const solarTerm = lunar.solarTerm;
  const hasFestivalOrTerm = festivals.length > 0 || Boolean(solarTerm);

  // 下方时间卡片农历中不把农历时间改为节日，保持原有农历格式
  if (det) {
    det.innerHTML = `
      <div class="m-lunar-date-text">
        <span>农历 ${lunar.lunarMonthChinese}${lunar.lunarDayChinese}</span>
        <span class="m-lunar-year-text">${lunar.yearGanZhi}${lunar.yearShengXiao}年</span>
      </div>
    `;
  }

  // Update selected row index on matrix wrapper so fold position syncs immediately
  const matrixWrapper = document.getElementById('m-month-matrix-wrapper');
  if (matrixWrapper && ctx.currentView === 'month' && !isRadialRingSkin(ctx)) {
    const currGrid = document.getElementById('m-calendar-grid');
    const dispYear = currGrid?.dataset.year ? parseInt(currGrid.dataset.year, 10) : ctx.currentYear;
    const dispMonth = currGrid?.dataset.month ? parseInt(currGrid.dataset.month, 10) : ctx.currentMonth;

    const cells = getMonthMatrix(dispYear, dispMonth);
    const selectedIdx = cells.findIndex((c) => c.dateKey === ctx.selectedDateKey);
    const selectedRow = selectedIdx >= 0 ? Math.floor(selectedIdx / 7) : 0;
    const rowCount = Math.ceil(cells.length / 7);
    matrixWrapper.style.setProperty('--selected-row-idx', String(selectedRow));
    matrixWrapper.style.setProperty('--month-rows', String(rowCount));
    matrixWrapper.dataset.rows = String(rowCount);

    if (currGrid) {
      currGrid.querySelectorAll('.m-cell').forEach((cell) => {
        const el = cell as HTMLElement;
        const r = parseInt(el.dataset.row || '-1', 10);
        el.dataset.rowSelected = String(r === selectedRow);
      });
    }

    if (matrixWrapper.classList.contains('is-folded')) {
      renderCollapsedAdjacentWeekGrids(ctx, handlers);
    }

    matrixWrapper.dispatchEvent(new CustomEvent('month-row-changed', { detail: { selectedRow } }));
  }

  // Festival & Solar Term card (conditionally shown below date card, minimalist style)
  const festivalCard = document.getElementById('m-festival-card');
  const festivalDetails = document.getElementById('m-festival-details');

  if (festivalCard) {
    if (hasFestivalOrTerm) {
      festivalCard.style.display = 'block';

      // 节气卡片边缘使用节气字颜色(#0284c7)，节日卡片边缘使用节日橙红色
      if (festivals.length > 0) {
        festivalCard.classList.remove('is-term');
        festivalCard.classList.add('is-festival');
        festivalCard.style.borderLeftColor = 'var(--m-festival-color, #ea580c)';
      } else {
        festivalCard.classList.remove('is-festival');
        festivalCard.classList.add('is-term');
        festivalCard.style.borderLeftColor = 'var(--m-term-color, #0284c7)';
      }

      if (festivalDetails) {
        festivalDetails.replaceChildren();
        const addFestRow = (name: string, badge: string) => {
          const row = document.createElement('div');
          row.className = 'm-festival-row';
          const nameSpan = document.createElement('span');
          nameSpan.className = 'm-festival-name';
          nameSpan.textContent = name;
          const badgeSpan = document.createElement('span');
          badgeSpan.className = 'm-festival-badge';
          badgeSpan.textContent = badge;
          row.appendChild(nameSpan);
          row.appendChild(badgeSpan);
          festivalDetails.appendChild(row);
        };

        festivals.forEach((fName) => addFestRow(fName, '节日'));
        if (solarTerm) {
          addFestRow(solarTerm, '节气');
        }
      }
    } else {
      festivalCard.style.display = 'none';
      if (festivalDetails) {
        festivalDetails.innerHTML = '';
      }
    }
  }

  if (agendaTitle) {
    agendaTitle.textContent = `${m}月${d}日 日程安排`;
  }

  if (eventsList) {
    const dayEvts = getEventsForDay(ctx.events, ctx.selectedDateKey);
    eventsList.replaceChildren();
    if (dayEvts.length === 0) {
      const emptyMsg = document.createElement('div');
      emptyMsg.style.cssText = 'color: var(--m-sub); font-size: 11px; padding: 10px 0; text-align: center;';
      emptyMsg.textContent = '当日暂无日程安排';
      eventsList.appendChild(emptyMsg);
    } else {
      dayEvts.forEach((evt) => {
        const item = document.createElement('div');
        item.className = 'm-agenda-item blocko-slice';
        item.setAttribute('data-entity-id', evt.id);
        const sDate = new Date(evt.start_timestamp);
        const timeStr = evt.is_all_day ? '全天' : `${sDate.getHours()}:${String(sDate.getMinutes()).padStart(2, '0')}`;

        const catNameMap: Record<string, string> = {
          work: '工作',
          life: '生活',
          dev: '开发',
          health: '健康',
          urgent: '重点',
          study: '学习'
        };

        const infoDiv = document.createElement('div');
        const titleEl = document.createElement('div');
        titleEl.className = 'm-agenda-title';
        titleEl.textContent = evt.title;
        const timeEl = document.createElement('div');
        timeEl.className = 'm-agenda-time';
        timeEl.textContent = timeStr;
        infoDiv.appendChild(titleEl);
        infoDiv.appendChild(timeEl);

        const tagEl = document.createElement('span');
        tagEl.className = `m-tag tag-${evt.category_id || 'work'}`;
        tagEl.textContent = catNameMap[evt.category_id] || '日常';

        item.appendChild(infoDiv);
        item.appendChild(tagEl);
        item.addEventListener('click', () => {
          if (document.getElementById('blocko-global-preview-host')) {
            openMobilePreview(ctx, { type: 'event', eventId: evt.id }, handlers);
          } else {
            handlers.onOpenEditModal(evt);
          }
        });
        eventsList.appendChild(item);
      });
    }
  }
}
