import {
  generateMonthMatrix,
  generateYearData,
  layoutOverlappingTimeline,
  TimelineEventItem,
  ColumnAllocatedItem,
  renderSliceDOM,
  renderDayPreviewDOM,
  renderMonthPreviewDOM,
  renderEventPreviewDOM,
  DayPreviewContext,
  MonthPreviewContext
} from '@blocko/ui';
import type { EventSlice } from '@blocko/core';
import {
  CalendarEvent,
  getLunarDateInfo,
  getHolidayStatus,
  buildSlotSlices,
  TemporalEntity
} from '@blocko/core';
import {
  CalendarAppContext,
  CalendarViewType,
  ActivePreviewState,
  getEventsForDay,
  formatMinutesToTime,
  getCategoryColor,
  getWeekRange
} from './calendar-state';
import { saveStoredEvents } from './event-store';
import { getSkinById, defaultLightSkin } from '../adapters/builtin-skins';

export function getActiveSkinManifest(ctx: CalendarAppContext) {
  const skinId = ctx.activeSkinId || (typeof localStorage !== 'undefined' ? localStorage.getItem('blocko_active_skin_id') : null) || 'default-light';
  return getSkinById(skinId)?.manifest || defaultLightSkin.manifest;
}

interface PendingClickState {
  targetKey: string;
  timestamp: number;
  timer: ReturnType<typeof setTimeout>;
  onSingleClick: () => void;
  onDoubleClick?: () => void;
}

let pendingClick: PendingClickState | null = null;
let lastDoubleClickedTimestamp = 0;
let closingAnimationTimer: ReturnType<typeof setTimeout> | null = null;

export function cancelPendingClick() {
  if (pendingClick) {
    clearTimeout(pendingClick.timer);
    pendingClick = null;
  }
}

export function cancelPendingPreviewRetract() {
  cancelPendingClick();
}

export function cancelClosingAnimation() {
  if (closingAnimationTimer) {
    clearTimeout(closingAnimationTimer);
    closingAnimationTimer = null;
  }
}

/**
 * DOM Selection Outline Updaters
 * Ensures the focus/selection ring ("光框指引") is immediately updated with 0ms delay on click
 */
export function updateActiveSelectionDOM(dateKey: string) {
  // 1. Month View Grid: 实时移除旧光框高亮，添加新选中日期的光框指引
  const monthGrid = document.getElementById('calendar-month-grid');
  if (monthGrid) {
    const cells = monthGrid.querySelectorAll('.calendar-cell');
    cells.forEach((c: any) => {
      const slotId = typeof c.getAttribute === 'function' ? c.getAttribute('data-slot-id') : (c.attributes?.['data-slot-id'] || c.dataset?.slotId);
      if (slotId === dateKey) {
        c.classList.add('selected');
      } else {
        c.classList.remove('selected');
      }
    });
  }

  // 2. Week View Header: 同步周视图头部选中态
  const weekHeaderBar = document.getElementById('week-header-bar');
  if (weekHeaderBar) {
    const headers = weekHeaderBar.querySelectorAll('.week-header-item');
    headers.forEach((h: any) => {
      const dKey = typeof h.getAttribute === 'function' ? h.getAttribute('data-date-key') : (h.attributes?.['data-date-key'] || h.dataset?.dateKey);
      if (dKey === dateKey) {
        h.classList.add('selected');
      } else {
        h.classList.remove('selected');
      }
    });
  }
}

export function updateActiveMonthSelectionDOM(month: number | null) {
  const container = document.getElementById('year-months-container');
  if (!container) return;
  const cards = container.querySelectorAll('.year-month-card');
  cards.forEach((c: any) => {
    const m = typeof c.getAttribute === 'function' ? c.getAttribute('data-month') : (c.attributes?.['data-month'] || c.dataset?.month);
    if (month !== null && m === String(month)) {
      c.classList.add('selected');
    } else {
      c.classList.remove('selected');
    }
  });
}

/**
 * Standard Hardcoded Topology Operations for linear_grid
 * Conforming to CANVAS_ENGINE_SPEC.md §2.2 & §3.3.1
 */
export function linearGridOpenPreview(
  ctx: CalendarAppContext,
  preview: NonNullable<ActivePreviewState>,
  handlers: ViewRendererHandlers
) {
  cancelPendingPreviewRetract();
  cancelClosingAnimation();

  const mainEl = document.getElementById('blocko-main');
  const previewHost = document.getElementById('blocko-global-preview-host');
  if (mainEl && previewHost) {
    mainEl.setAttribute('data-preview-active', 'true');
    previewHost.setAttribute('data-preview-active', 'true');
    mainEl.setAttribute('data-preview-state', 'active');
    previewHost.setAttribute('data-preview-state', 'active');
  }

  ctx.activePreview = preview;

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

  renderSidebarDetails(ctx, handlers);
}

export function linearGridRetractPreview(
  ctx: CalendarAppContext,
  handlers: ViewRendererHandlers,
  options?: { immediate?: boolean }
) {
  cancelPendingPreviewRetract();

  const mainEl = document.getElementById('blocko-main');
  const previewHost = document.getElementById('blocko-global-preview-host');

  if (ctx.activePreview?.type === 'month') {
    updateActiveMonthSelectionDOM(null);
  }

  if (options?.immediate || !mainEl || !previewHost || !ctx.activePreview) {
    cancelClosingAnimation();
    ctx.activePreview = null;
    if (mainEl && previewHost) {
      mainEl.setAttribute('data-preview-active', 'false');
      previewHost.setAttribute('data-preview-active', 'false');
      mainEl.setAttribute('data-preview-state', 'closed');
      previewHost.setAttribute('data-preview-state', 'closed');
      previewHost.replaceChildren();
    }
    handlers.onRefreshView();
    return;
  }

  // Smooth retract: enter 'closing' state, keeping DOM nodes to run CSS exit animation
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

  // 150ms 以内再次点击同一个目标，则判定为双击立马执行跳转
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

  // 否则若有不同目标的未决点击，先行取消
  cancelPendingClick();

  const executeSingleClick = () => {
    pendingClick = null;
    const isCurrentActive =
      (preview.type === 'day' && ctx.activePreview?.type === 'day' && ctx.activePreview.dateKey === preview.dateKey) ||
      (preview.type === 'month' && ctx.activePreview?.type === 'month' && ctx.activePreview.year === preview.year && ctx.activePreview.month === preview.month) ||
      (preview.type === 'event' && ctx.activePreview?.type === 'event' && ctx.activePreview.eventId === preview.eventId);

    const mainEl = document.getElementById('blocko-main');
    const isClosing = mainEl?.getAttribute('data-preview-state') === 'closing';

    if (isCurrentActive && !isClosing && allowToggle) {
      cancelPendingPreviewRetract();
      linearGridRetractPreview(ctx, handlers);
    } else {
      onOpen?.();
      linearGridOpenPreview(ctx, preview, handlers);
    }
  };

  // 若该元素未配置双击跳转/编辑动作，则直接执行单机行为无需延时
  if (!onDoubleClick) {
    executeSingleClick();
    return;
  }

  // 从第一次点击开始计时（150ms）
  const timer = setTimeout(() => {
    // 150ms 内若无再次点击，则判定为单机（弹出或收回预览）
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
  cancelClosingAnimation();
  linearGridRetractPreview(ctx, handlers, { immediate: true });
  ctx.currentView = targetView;
  handlers.onRefreshView();
}

export interface ViewRendererHandlers {
  onSelectDate: (dateKey: string, y: number, m: number, d: number) => void;
  onOpenCreateModal: (dateKey: string, minute?: number) => void;
  onOpenEditModal: (evt: CalendarEvent) => void;
  onRefreshView: () => void;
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

export function renderMonthView(ctx: CalendarAppContext, handlers: ViewRendererHandlers) {
  const grid = document.getElementById('calendar-month-grid');
  if (!grid) return;
  grid.innerHTML = '';

  const cells = generateMonthMatrix(ctx.currentYear, ctx.currentMonth, true);
  const rowCount = Math.ceil(cells.length / 7);
  grid.style.setProperty('--month-rows', String(rowCount));

  cells.forEach((cell) => {
    const cellEl = document.createElement('div');
    const isSelected = cell.dateKey === ctx.selectedDateKey;
    const dayEvts = getEventsForDay(ctx.events, cell.dateKey);
    const [cy, cm, cd] = cell.dateKey.split('-').map(Number);
    const slotStart = new Date(cy!, cm! - 1, cd!, 0, 0, 0).getTime();
    const slotEnd = new Date(cy!, cm! - 1, cd!, 23, 59, 59, 999).getTime();

    const temporalEntities: TemporalEntity[] = dayEvts.map((e) => {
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
        tags: [e.category_id || 'work']
      };
      if (e.notes) entity.excerpt = e.notes;
      return entity;
    });

    const slotCtx = buildSlotSlices(cell.dateKey, slotStart, slotEnd, temporalEntities);

    cellEl.className = `calendar-cell blocko-slot ${!cell.isCurrentMonth ? 'other-month' : ''} ${cell.isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;
    cellEl.setAttribute('data-slot-id', cell.dateKey);
    cellEl.setAttribute('data-is-today', String(cell.isToday));
    cellEl.setAttribute('data-has-urgent', String(slotCtx.summary.has_urgent));
    cellEl.style.setProperty('--slot-count-load', String(slotCtx.summary.count_load));
    cellEl.style.setProperty('--slot-time-load', String(slotCtx.summary.time_load));

    let badgeHtml = '';
    if (cell.holiday) {
      badgeHtml = cell.holiday.isWork
        ? `<span class="cell-badge work">班</span>`
        : `<span class="cell-badge rest">休</span>`;
    }

    const isSolarTerm = !!cell.lunar.solarTerm;
    cellEl.innerHTML = `
      <div class="cell-header">
        <span class="cell-day">${cell.day}</span>
        ${badgeHtml}
      </div>
      <div class="blocko-slice-container cell-events-indicator"></div>
      <div class="cell-lunar ${isSolarTerm ? 'solar-term' : ''}">${cell.displayLunarText}</div>
    `;

    const sliceContainer = cellEl.querySelector('.blocko-slice-container');
    if (sliceContainer && slotCtx.events.length > 0) {
      if (slotCtx.events.length <= 2) {
        slotCtx.events.forEach((slice: EventSlice) => {
          const sliceEl = renderSliceDOM(slice, { showToggle: false, showPreview: false });
          sliceContainer.appendChild(sliceEl);
        });
      } else {
        // If > 2 events: show first event, second item becomes "+n项"
        const firstSliceEl = renderSliceDOM(slotCtx.events[0]!, { showToggle: false, showPreview: false });
        sliceContainer.appendChild(firstSliceEl);

        const moreEl = document.createElement('div');
        moreEl.className = 'month-event-more';
        moreEl.textContent = `+${slotCtx.events.length - 1}项`;
        sliceContainer.appendChild(moreEl);
      }
    }

    cellEl.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;

      if (target.closest('[data-action="delete"]')) {
        const sliceEl = target.closest('.blocko-slice');
        const entityId = sliceEl?.getAttribute('data-entity-id');
        if (entityId) {
          e.stopPropagation();
          ctx.events = ctx.events.filter((x) => x.id !== entityId);
          saveStoredEvents(ctx.events);
          handlers.onRefreshView();
        }
        return;
      }

      const activeManifest = getActiveSkinManifest(ctx);
      const allowToggle = activeManifest?.views?.month?.preview?.interactive_preview?.toggle_on_reclick ?? true;

      const sliceEl = target.closest('.blocko-slice');
      if (sliceEl) {
        const entityId = sliceEl.getAttribute('data-entity-id');
        if (entityId) {
          e.stopPropagation();
          // 点击日程卡片时立即同步更新日期光框指引
          handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
          updateActiveSelectionDOM(cell.dateKey);
          const sliceKey = `event-${entityId}`;
          linearGridTogglePreview(
            ctx,
            { type: 'event', eventId: entityId },
            handlers,
            sliceKey,
            e,
            allowToggle,
            undefined,
            () => {
              const raw = ctx.events.find((x) => x.id === entityId);
              if (raw) handlers.onOpenEditModal(raw);
            }
          );
          return;
        }
      }

      // 点击某天时，立即更新选中日期与光框指引，提供零延迟即时视觉反馈
      handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
      updateActiveSelectionDOM(cell.dateKey);

      const dayKey = `day-${cell.dateKey}`;
      linearGridTogglePreview(
        ctx,
        { type: 'day', dateKey: cell.dateKey },
        handlers,
        dayKey,
        e,
        allowToggle,
        () => {
          handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
        },
        () => {
          const jumpConfig = activeManifest?.views?.month?.navigation_jump;
          const targetView = (jumpConfig?.enabled !== false && jumpConfig?.target_view) ? jumpConfig.target_view : 'day';

          ctx.selectedDateKey = cell.dateKey;
          ctx.currentYear = cell.year;
          ctx.currentMonth = cell.month;
          ctx.currentDay = cell.day;
          linearGridJumpView(ctx, targetView as any, handlers);
        }
      );
    });

    cellEl.addEventListener('dblclick', (e) => {
      if (Date.now() - lastDoubleClickedTimestamp < 350) {
        return;
      }
      cancelPendingPreviewRetract();
      const target = e.target as HTMLElement;
      const sliceEl = target.closest('.blocko-slice');
      if (sliceEl) {
        const entityId = sliceEl.getAttribute('data-entity-id');
        const raw = ctx.events.find((x) => x.id === entityId);
        if (raw) handlers.onOpenEditModal(raw);
        return;
      }

      const activeManifest = getActiveSkinManifest(ctx);
      const jumpConfig = activeManifest?.views?.month?.navigation_jump;
      const targetView = (jumpConfig?.enabled !== false && jumpConfig?.target_view) ? jumpConfig.target_view : 'day';

      ctx.selectedDateKey = cell.dateKey;
      ctx.currentYear = cell.year;
      ctx.currentMonth = cell.month;
      ctx.currentDay = cell.day;
      linearGridJumpView(ctx, targetView as any, handlers);
    });

    grid.appendChild(cellEl);
  });
}

export const TIMELINE_PAD_TOP = 12;
let currentExpandedWeekCleanup: (() => void) | null = null;

export function renderWeekView(ctx: CalendarAppContext, handlers: ViewRendererHandlers) {
  const headerBar = document.getElementById('week-header-bar');
  const hoursCol = document.getElementById('week-hours-col');
  const columnsGrid = document.getElementById('week-columns-grid');
  if (!headerBar || !hoursCol || !columnsGrid) return;

  if (currentExpandedWeekCleanup) {
    currentExpandedWeekCleanup();
    currentExpandedWeekCleanup = null;
  }

  const now = new Date();
  headerBar.innerHTML = '<div style="width: 56px; min-width: 56px; max-width: 56px; flex: 0 0 56px; box-sizing: border-box;"></div>';
  hoursCol.innerHTML = '';
  columnsGrid.innerHTML = '';

  for (let h = 0; h < 24; h++) {
    const hLabel = document.createElement('div');
    hLabel.className = 'timeline-hour-label';
    hLabel.textContent = `${String(h).padStart(2, '0')}:00`;
    hoursCol.appendChild(hLabel);
  }

  // 24:00 ending label
  const h24Label = document.createElement('div');
  h24Label.className = 'timeline-hour-label h24-label';
  h24Label.textContent = '24:00';
  hoursCol.appendChild(h24Label);

  const [monday] = getWeekRange(ctx.currentYear, ctx.currentMonth, ctx.currentDay);
  const weekDays: Date[] = [];
  for (let i = 0; i < 7; i++) {
    weekDays.push(new Date(monday.getTime() + i * 86400000));
  }

  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const weekDayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

  weekDays.forEach((dateObj, idx) => {
    const dKey = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
    const isToday = dKey === todayStr;
    const isSelected = dKey === ctx.selectedDateKey;
    const isDayExpanded = ctx.expandedWeekDayKey === dKey;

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
    const maxCols = allocated.reduce((m, item) => Math.max(m, item.totalColumns), 0);

    const BASE_COL_WIDTH = 120;
    const expandedColWidth = Math.max(1, maxCols) * BASE_COL_WIDTH;
    const initialColWidth = isDayExpanded ? expandedColWidth : BASE_COL_WIDTH;
    const targetFlex = isDayExpanded ? `${Math.max(1, maxCols)} 1 0%` : '1 1 0%';
    const targetMinWidth = isDayExpanded ? `${Math.max(1, maxCols) * 90}px` : '70px';

    const hItem = document.createElement('div');
    hItem.className = `week-header-item ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;
    hItem.setAttribute('data-date-key', dKey);
    hItem.style.flex = targetFlex;
    hItem.style.width = `${initialColWidth}px`;
    hItem.style.minWidth = targetMinWidth;
    hItem.style.maxWidth = 'none';
    hItem.innerHTML = `
      <span>${weekDayNames[idx]}</span>
      <span class="week-header-day">${dateObj.getDate()}</span>
    `;
    hItem.addEventListener('click', () => {
      handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
      updateActiveSelectionDOM(dKey);
    });
    headerBar.appendChild(hItem);

    const colEl = document.createElement('div');
    colEl.className = 'week-col';
    colEl.style.flex = targetFlex;
    colEl.style.width = `${initialColWidth}px`;
    colEl.style.minWidth = targetMinWidth;
    colEl.style.maxWidth = 'none';

    for (let h = 0; h < 24; h++) {
      const slot = document.createElement('div');
      slot.className = 'timeline-hour-slot';
      colEl.appendChild(slot);
    }

    if (isToday) {
      const minutes = now.getHours() * 60 + now.getMinutes();
      const nowLine = document.createElement('div');
      nowLine.className = 'timeline-now-line';
      nowLine.style.top = `${TIMELINE_PAD_TOP + minutes}px`;
      colEl.appendChild(nowLine);
    }

    const crowdedBlocks: HTMLElement[] = [];

    function expandDayCluster() {
      if (ctx.expandedWeekDayKey === dKey) return;
      if (currentExpandedWeekCleanup) {
        currentExpandedWeekCleanup();
        currentExpandedWeekCleanup = null;
      }
      ctx.expandedWeekDayKey = dKey;
      ctx.selectedDateKey = dKey;
      updateActiveSelectionDOM(dKey);

      const expFlex = `${Math.max(1, maxCols)} 1 0%`;
      const expMinWidth = `${Math.max(1, maxCols) * 90}px`;

      colEl.style.flex = expFlex;
      colEl.style.width = `${expandedColWidth}px`;
      colEl.style.minWidth = expMinWidth;
      colEl.style.maxWidth = 'none';

      hItem.style.flex = expFlex;
      hItem.style.width = `${expandedColWidth}px`;
      hItem.style.minWidth = expMinWidth;
      hItem.style.maxWidth = 'none';

      crowdedBlocks.forEach((block) => {
        block.classList.remove('cluster-compressed', 'is-stacked-behind', 'is-cluster-hovered');
        block.classList.add('cluster-expanded');
        block.style.left = block.dataset.expLeft!;
        block.style.width = block.dataset.expWidth!;
        block.style.zIndex = '1';
        block.style.filter = 'none';
        block.style.boxShadow = 'none';
        block.style.transform = 'none';
      });

      const onOutsideClick = (e: MouseEvent) => {
        const target = e.target as HTMLElement;
        if (!target) return;
        const clickedInside = crowdedBlocks.some((b) => b === target || b.contains(target));
        if (!clickedInside) {
          retractDayCluster();
        }
      };

      setTimeout(() => {
        document.addEventListener('click', onOutsideClick, true);
      }, 0);

      currentExpandedWeekCleanup = () => {
        document.removeEventListener('click', onOutsideClick, true);
      };
    }

    function retractDayCluster() {
      if (ctx.expandedWeekDayKey !== dKey) return;
      if (currentExpandedWeekCleanup) {
        currentExpandedWeekCleanup();
        currentExpandedWeekCleanup = null;
      }
      ctx.expandedWeekDayKey = null;

      colEl.style.flex = '1 1 0%';
      colEl.style.width = `${BASE_COL_WIDTH}px`;
      colEl.style.minWidth = '70px';
      colEl.style.maxWidth = 'none';

      hItem.style.flex = '1 1 0%';
      hItem.style.width = `${BASE_COL_WIDTH}px`;
      hItem.style.minWidth = '70px';
      hItem.style.maxWidth = 'none';

      crowdedBlocks.forEach((block) => {
        block.classList.remove('cluster-expanded', 'is-cluster-hovered');
        block.classList.add('cluster-compressed');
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
    }

    allocated.forEach((item) => {
      const evtRaw = dayEvts.find((x) => x.id === item.id);
      const top = TIMELINE_PAD_TOP + item.startMinute;
      const height = Math.max(22, item.endMinute - item.startMinute);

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

      const curLeft = isDayExpanded ? expLeft : compLeft;
      const curWidth = isDayExpanded ? expWidth : compWidth;
      const curZIndex = isDayExpanded ? '1' : compZIndex;
      const curFilter = isDayExpanded ? 'none' : compFilter;
      const curShadow = isDayExpanded ? 'none' : compShadow;
      const curStacked = isDayExpanded ? false : isStackedBehind;

      const catColor = getCategoryColor(evtRaw?.category_id || 'work');
      const sStr = formatMinutesToTime(item.startMinute);
      const eStr = formatMinutesToTime(item.endMinute);

      const evtBlock = document.createElement('div');
      let blockClasses = 'timeline-event-block blocko-slice';
      if (isClusterCrowded) {
        blockClasses += isDayExpanded ? ' cluster-expanded' : ' cluster-compressed';
        if (curStacked) {
          blockClasses += ' is-stacked-behind';
        }
      }
      evtBlock.className = blockClasses;
      evtBlock.setAttribute('data-slice-id', item.id);
      evtBlock.setAttribute('data-entity-id', item.id);
      evtBlock.setAttribute('data-type', 'event');
      evtBlock.setAttribute('data-status', evtRaw?.status === 'COMPLETED' ? 'completed' : 'pending');
      evtBlock.style.top = `${top}px`;
      evtBlock.style.height = `${height}px`;
      evtBlock.style.left = curLeft;
      evtBlock.style.width = curWidth;
      evtBlock.style.zIndex = curZIndex;
      evtBlock.style.filter = curFilter;
      evtBlock.style.boxShadow = curShadow;
      evtBlock.style.borderLeftColor = catColor.border;
      evtBlock.style.backgroundColor = 'var(--card-bg, #ffffff)';
      evtBlock.style.backgroundImage = `linear-gradient(${catColor.bg}, ${catColor.bg})`;
      evtBlock.style.backgroundRepeat = 'no-repeat';
      evtBlock.style.setProperty('--entity-color', catColor.border);
      evtBlock.style.setProperty('--lane-index', String(item.columnIndex));
      evtBlock.style.setProperty('--lane-total', String(item.totalColumns));
      evtBlock.title = `${item.title} (${sStr} - ${eStr})`;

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

      evtBlock.innerHTML = `
        <div class="part-priority" data-level="0"></div>
        <div class="part-title">${item.title}</div>
        <div class="part-time" style="display:block;">${sStr} - ${eStr}</div>
      `;

      if (isClusterCrowded) {
        crowdedBlocks.push(evtBlock);
      }

      evtBlock.addEventListener('click', (e) => {
        e.stopPropagation();
        const target = e.target as HTMLElement;
        if (target.closest('[data-action="toggle"]')) {
          if (evtRaw) {
            evtRaw.status = evtRaw.status === 'COMPLETED' ? 'CONFIRMED' : 'COMPLETED';
            saveStoredEvents(ctx.events);
            handlers.onRefreshView();
          }
          return;
        }
        if (target.closest('[data-action="delete"]')) {
          if (evtRaw) {
            ctx.events = ctx.events.filter((x) => x.id !== evtRaw.id);
            saveStoredEvents(ctx.events);
            handlers.onRefreshView();
          }
          return;
        }

        if (isClusterCrowded && ctx.expandedWeekDayKey !== dKey) {
          expandDayCluster();
        } else {
          handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
          updateActiveSelectionDOM(dKey);
          const sliceKey = `event-${item.id}`;
          linearGridTogglePreview(
            ctx,
            { type: 'event', eventId: item.id },
            handlers,
            sliceKey,
            e,
            true,
            undefined,
            () => {
              if (evtRaw) handlers.onOpenEditModal(evtRaw);
            }
          );
        }
      });

      evtBlock.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        if (evtRaw) handlers.onOpenEditModal(evtRaw);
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

    if (isDayExpanded && crowdedBlocks.length > 0) {
      const onOutsideClick = (e: MouseEvent) => {
        const target = e.target as HTMLElement;
        if (!target) return;
        const clickedInside = crowdedBlocks.some((b) => b === target || b.contains(target));
        if (!clickedInside) {
          retractDayCluster();
        }
      };
      setTimeout(() => {
        document.addEventListener('click', onOutsideClick, true);
      }, 0);
      currentExpandedWeekCleanup = () => {
        document.removeEventListener('click', onOutsideClick, true);
      };
    }

    colEl.addEventListener('click', (e) => {
      if (e.target === colEl || (e.target as HTMLElement).classList.contains('timeline-hour-slot')) {
        if (ctx.expandedWeekDayKey === dKey) {
          retractDayCluster();
        }
      }
    });

    colEl.addEventListener('dblclick', (e) => {
      const rect = colEl.getBoundingClientRect();
      const offsetY = e.clientY - rect.top;
      const minute = Math.max(0, Math.min(1439, Math.floor(offsetY - TIMELINE_PAD_TOP)));
      handlers.onOpenCreateModal(dKey, minute);
    });

    columnsGrid.appendChild(colEl);
  });

  const scrollContainer = document.getElementById('week-timeline-scroll');
  if (scrollContainer) {
    scrollContainer.scrollTop = TIMELINE_PAD_TOP + 480;
    const updateScrollbarPad = () => {
      const scrollbarWidth = scrollContainer.offsetWidth - scrollContainer.clientWidth;
      headerBar.style.paddingRight = `${scrollbarWidth}px`;
    };
    updateScrollbarPad();
    headerBar.scrollLeft = scrollContainer.scrollLeft;

    if (!scrollContainer.dataset.hasWeekScrollHandler) {
      scrollContainer.addEventListener('scroll', () => {
        const hb = document.getElementById('week-header-bar');
        if (hb) {
          hb.scrollLeft = scrollContainer.scrollLeft;
        }
      });
      window.addEventListener('resize', () => {
        const sc = document.getElementById('week-timeline-scroll');
        const hb = document.getElementById('week-header-bar');
        if (sc && hb) {
          const sw = sc.offsetWidth - sc.clientWidth;
          hb.style.paddingRight = `${sw}px`;
        }
      }, { passive: true });
      scrollContainer.dataset.hasWeekScrollHandler = 'true';
    }
  }
}

export function renderDayView(ctx: CalendarAppContext, handlers: ViewRendererHandlers) {
  const headerBar = document.getElementById('day-header-bar');
  const hoursCol = document.getElementById('day-hours-col');
  const colArea = document.getElementById('day-column-area');
  if (!headerBar || !hoursCol || !colArea) return;

  const now = new Date();
  hoursCol.innerHTML = '';
  colArea.innerHTML = '';

  const [y, m, d] = ctx.selectedDateKey.split('-').map(Number);
  const targetDate = new Date(y!, m! - 1, d!);
  const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const lunarInfo = getLunarDateInfo(y!, m!, d!);

  headerBar.innerHTML = `
    <div class="day-header-info">
      <span class="day-header-title">${ctx.selectedDateKey} · ${dayNames[targetDate.getDay()]}</span>
      <span class="day-header-sub">农历 ${lunarInfo.lunarMonthChinese}${lunarInfo.lunarDayChinese} · ${lunarInfo.solarTerm || ''}</span>
    </div>
    <button class="btn btn-primary" id="btn-day-add-quick">
      <svg class="btn-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
      添加日程
    </button>
  `;
  document.getElementById('btn-day-add-quick')?.addEventListener('click', () => {
    handlers.onOpenCreateModal(ctx.selectedDateKey);
  });

  for (let h = 0; h < 24; h++) {
    const hLabel = document.createElement('div');
    hLabel.className = 'timeline-hour-label';
    hLabel.textContent = `${String(h).padStart(2, '0')}:00`;
    hoursCol.appendChild(hLabel);

    const slot = document.createElement('div');
    slot.className = 'timeline-hour-slot';
    colArea.appendChild(slot);
  }

  // 24:00 ending label
  const h24Label = document.createElement('div');
  h24Label.className = 'timeline-hour-label h24-label';
  h24Label.textContent = '24:00';
  hoursCol.appendChild(h24Label);

  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (ctx.selectedDateKey === todayStr) {
    const minutes = now.getHours() * 60 + now.getMinutes();
    const nowLine = document.createElement('div');
    nowLine.className = 'timeline-now-line';
    nowLine.style.top = `${TIMELINE_PAD_TOP + minutes}px`;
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
    const top = TIMELINE_PAD_TOP + item.startMinute;
    const height = Math.max(26, item.endMinute - item.startMinute);
    const widthPercent = 100 / item.totalColumns;
    const leftPercent = item.columnIndex * widthPercent;

    const catColor = getCategoryColor(evtRaw?.category_id || 'work');
    const sStr = formatMinutesToTime(item.startMinute);
    const eStr = formatMinutesToTime(item.endMinute);

    const evtBlock = document.createElement('div');
    evtBlock.className = 'timeline-event-block blocko-slice';
    evtBlock.setAttribute('data-slice-id', item.id);
    evtBlock.setAttribute('data-entity-id', item.id);
    evtBlock.setAttribute('data-type', 'event');
    evtBlock.setAttribute('data-status', evtRaw?.status === 'COMPLETED' ? 'completed' : 'pending');
    evtBlock.style.top = `${top}px`;
    evtBlock.style.height = `${height}px`;
    evtBlock.style.left = `${leftPercent}%`;
    evtBlock.style.width = `calc(${widthPercent}% - 6px)`;
    evtBlock.style.borderLeftColor = catColor.border;
    evtBlock.style.backgroundColor = 'var(--card-bg, #ffffff)';
    evtBlock.style.backgroundImage = `linear-gradient(${catColor.bg}, ${catColor.bg})`;
    evtBlock.style.backgroundRepeat = 'no-repeat';
    evtBlock.style.setProperty('--entity-color', catColor.border);
    evtBlock.style.setProperty('--lane-index', String(item.columnIndex));
    evtBlock.style.setProperty('--lane-total', String(item.totalColumns));

    evtBlock.innerHTML = `
      <div class="part-priority" data-level="0"></div>
      <div class="part-title">${item.title}</div>
      <div class="part-time" style="display:block;">${sStr} - ${eStr} ${evtRaw?.notes ? ' · ' + evtRaw.notes : ''}</div>
      <div class="part-preview-card">
        <div class="preview-inner">
          <div class="preview-header">
            <span class="preview-tag-badge">${evtRaw?.category_id || '默认'}</span>
            <span class="preview-status-badge ${evtRaw?.status === 'COMPLETED' ? 'completed' : 'pending'}">${evtRaw?.status === 'COMPLETED' ? '已完成' : '待办'}</span>
          </div>
          <h4 class="preview-title">${item.title}</h4>
          <div class="preview-time-bar">🕒 ${sStr} - ${eStr}</div>
          ${evtRaw?.notes ? `<p class="preview-excerpt">${evtRaw.notes}</p>` : ''}
          <div class="preview-actions">
            <button class="preview-btn" data-action="toggle">${evtRaw?.status === 'COMPLETED' ? '设为未完成' : '标记完成'}</button>
            <button class="preview-btn danger" data-action="delete">删除</button>
          </div>
        </div>
      </div>
    `;

    evtBlock.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = e.target as HTMLElement;
      if (target.closest('[data-action="toggle"]')) {
        if (evtRaw) {
          evtRaw.status = evtRaw.status === 'COMPLETED' ? 'CONFIRMED' : 'COMPLETED';
          saveStoredEvents(ctx.events);
          handlers.onRefreshView();
        }
        return;
      }
      if (target.closest('[data-action="delete"]')) {
        if (evtRaw) {
          ctx.events = ctx.events.filter((x) => x.id !== evtRaw.id);
          saveStoredEvents(ctx.events);
          handlers.onRefreshView();
        }
        return;
      }
      if (evtRaw) handlers.onOpenEditModal(evtRaw);
    });

    colArea.appendChild(evtBlock);
  });

  colArea.addEventListener('dblclick', (e) => {
    const rect = colArea.getBoundingClientRect();
    const offsetY = e.clientY - rect.top;
    const minute = Math.max(0, Math.min(1439, Math.floor(offsetY - TIMELINE_PAD_TOP)));
    handlers.onOpenCreateModal(ctx.selectedDateKey, minute);
  });

  const scrollContainer = document.getElementById('day-timeline-scroll');
  if (scrollContainer) {
    scrollContainer.scrollTop = TIMELINE_PAD_TOP + 480;
  }
}

export function renderYearView(ctx: CalendarAppContext, handlers: ViewRendererHandlers) {
  const container = document.getElementById('year-months-grid');
  if (!container) return;
  container.innerHTML = '';

  const now = new Date();
  const yearData = generateYearData(ctx.currentYear);
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  yearData.months.forEach((monthData) => {
    const card = document.createElement('div');
    card.className = 'year-month-card';
    card.setAttribute('data-month', String(monthData.month));

    let monthEventCount = 0;
    monthData.cells.forEach((cell) => {
      if (cell.isCurrentMonth && getEventsForDay(ctx.events, cell.dateKey).length > 0) {
        monthEventCount++;
      }
    });

    card.innerHTML = `
      <div class="year-month-header">
        <span>${monthData.month}月</span>
        <span style="font-size: 11px; font-weight: normal; color: var(--text-sub);">${monthEventCount > 0 ? monthEventCount + ' 天有安排' : ''}</span>
      </div>
      <div class="year-month-mini-grid" id="mini-grid-${monthData.month}"></div>
    `;

    const isSelectedMonth = ctx.activePreview?.type === 'month' && ctx.activePreview.year === ctx.currentYear && ctx.activePreview.month === monthData.month;
    if (isSelectedMonth) {
      card.classList.add('selected');
    }

    const monthKey = `year-month-${ctx.currentYear}-${monthData.month}`;
    const activeManifest = getActiveSkinManifest(ctx);
    const allowToggle = activeManifest?.views?.year?.preview?.interactive_preview?.toggle_on_reclick ?? true;

    card.addEventListener('click', (e) => {
      updateActiveMonthSelectionDOM(monthData.month);
      linearGridTogglePreview(
        ctx,
        { type: 'month', year: ctx.currentYear, month: monthData.month },
        handlers,
        monthKey,
        e,
        allowToggle,
        undefined,
        () => {
          const jumpConfig = activeManifest?.views?.year?.navigation_jump;
          const targetView = (jumpConfig?.enabled !== false && jumpConfig?.target_view) ? jumpConfig.target_view : 'month';

          ctx.currentMonth = monthData.month;
          linearGridJumpView(ctx, targetView as any, handlers);
        }
      );
    });

    card.addEventListener('dblclick', () => {
      if (Date.now() - lastDoubleClickedTimestamp < 350) {
        return;
      }
      cancelPendingPreviewRetract();
      const jumpConfig = activeManifest?.views?.year?.navigation_jump;
      const targetView = (jumpConfig?.enabled !== false && jumpConfig?.target_view) ? jumpConfig.target_view : 'month';

      ctx.currentMonth = monthData.month;
      linearGridJumpView(ctx, targetView as any, handlers);
    });

    const miniGrid = card.querySelector(`#mini-grid-${monthData.month}`);
    if (miniGrid) {
      monthData.cells.forEach((cell) => {
        const miniDay = document.createElement('div');
        const hasEvents = cell.isCurrentMonth && getEventsForDay(ctx.events, cell.dateKey).length > 0;
        const isToday = cell.dateKey === todayStr;

        miniDay.className = `year-mini-day ${!cell.isCurrentMonth ? 'other-month' : ''} ${hasEvents ? 'has-events' : ''} ${isToday ? 'today' : ''}`;
        miniDay.textContent = String(cell.day);
        miniDay.title = `${cell.dateKey} ${cell.lunar.lunarDayChinese}`;
        miniGrid.appendChild(miniDay);
      });
    }

    container.appendChild(card);
  });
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
      previewHost.replaceChildren();
    }
    return;
  }

  if (mainEl.getAttribute('data-preview-state') === 'closing') {
    return;
  }

  mainEl.setAttribute('data-preview-active', 'true');
  previewHost.setAttribute('data-preview-active', 'true');
  mainEl.setAttribute('data-preview-state', 'active');
  previewHost.setAttribute('data-preview-state', 'active');

  if (ctx.activePreview.type === 'day') {
    previewHost.setAttribute('data-preview-level', 'day');
    const [y, m, d] = ctx.activePreview.dateKey.split('-').map(Number);
    if (!y || !m || !d) return;

    const lunar = getLunarDateInfo(y, m, d);
    const holiday = getHolidayStatus(y, m, d);
    const dayEvts = getEventsForDay(ctx.events, ctx.activePreview.dateKey);

    const slotStart = new Date(y, m - 1, d, 0, 0, 0).getTime();
    const slotEnd = new Date(y, m - 1, d, 23, 59, 59, 999).getTime();

    const temporalEntities: TemporalEntity[] = dayEvts.map((e) => {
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
        tags: [e.category_id || 'work']
      };
      if (e.notes) entity.excerpt = e.notes;
      return entity;
    });

    const slotCtx = buildSlotSlices(ctx.activePreview.dateKey, slotStart, slotEnd, temporalEntities);

    const holidayDesc = holiday
      ? `${holiday.name} (${holiday.isWork ? '需调休补班' : '法定公休放假'})`
      : undefined;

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
      }
    });

    previewHost.replaceChildren(dayDom);
  } else if (ctx.activePreview.type === 'month') {
    previewHost.setAttribute('data-preview-level', 'month');
    const { year, month } = ctx.activePreview;
    const monthId = `${year}-${String(month).padStart(2, '0')}`;

    const startOfMonth = new Date(year, month - 1, 1).getTime();
    const endOfMonth = new Date(year, month, 0, 23, 59, 59, 999).getTime();

    const monthEvents = ctx.events.filter((e) => {
      return (
        (e.start_timestamp >= startOfMonth && e.start_timestamp <= endOfMonth) ||
        (e.end_timestamp >= startOfMonth && e.end_timestamp <= endOfMonth) ||
        (e.start_timestamp < startOfMonth && e.end_timestamp > endOfMonth)
      );
    });

    const completedCount = monthEvents.filter((e) => e.status === 'COMPLETED').length;
    const slices: EventSlice[] = monthEvents.map((e) => {
      const catColor = getCategoryColor(e.category_id || 'work');
      const sDate = new Date(e.start_timestamp);
      const eDate = new Date(e.end_timestamp);
      const timeStr = e.is_all_day
        ? `${sDate.getDate()}日 全天`
        : `${sDate.getDate()}日 ${String(sDate.getHours()).padStart(2, '0')}:${String(sDate.getMinutes()).padStart(2, '0')} - ${String(eDate.getHours()).padStart(2, '0')}:${String(eDate.getMinutes()).padStart(2, '0')}`;

      return {
        slice_id: `${e.id}_slice`,
        entity: {
          id: e.id,
          title: e.title,
          start_at: e.start_timestamp,
          end_at: e.end_timestamp,
          is_all_day: e.is_all_day,
          status: e.status === 'COMPLETED' ? 'completed' : 'pending',
          color: catColor.border,
          tags: [e.category_id || 'work'],
          excerpt: e.notes
        },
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
    });

    const monthCtx: MonthPreviewContext = {
      monthId,
      year,
      month,
      totalEvents: monthEvents.length,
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

    previewHost.replaceChildren(monthDom);
  } else if (ctx.activePreview.type === 'event') {
    previewHost.setAttribute('data-preview-level', 'event');
    const eventId = ctx.activePreview.eventId;
    const evt = ctx.events.find((x) => x.id === eventId);
    if (!evt) {
      cancelPendingPreviewRetract();
      ctx.activePreview = null;
      renderSidebarDetails(ctx, handlers);
      return;
    }

    const sDate = new Date(evt.start_timestamp);
    const eDate = new Date(evt.end_timestamp);
    const timeStr = evt.is_all_day
      ? `${sDate.getFullYear()}-${String(sDate.getMonth() + 1).padStart(2, '0')}-${String(sDate.getDate()).padStart(2, '0')} 全天`
      : `${sDate.getFullYear()}-${String(sDate.getMonth() + 1).padStart(2, '0')}-${String(sDate.getDate()).padStart(2, '0')} ${String(sDate.getHours()).padStart(2, '0')}:${String(sDate.getMinutes()).padStart(2, '0')} - ${String(eDate.getHours()).padStart(2, '0')}:${String(eDate.getMinutes()).padStart(2, '0')}`;

    const catColor = getCategoryColor(evt.category_id || 'work');
    const slice: EventSlice = {
      slice_id: `${evt.id}_slice`,
      entity: {
        id: evt.id,
        title: evt.title,
        start_at: evt.start_timestamp,
        end_at: evt.end_timestamp,
        is_all_day: evt.is_all_day,
        status: evt.status === 'COMPLETED' ? 'completed' : 'pending',
        color: catColor.border,
        tags: [evt.category_id || 'work'],
        excerpt: evt.notes,
        metadata: {
          rrule: evt.rrule,
          reminders: evt.reminders,
          notes: evt.notes
        }
      },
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

    const eventDom = renderEventPreviewDOM(slice, {
      onClose: () => {
        linearGridRetractPreview(ctx, handlers);
      },
      onOpenEdit: () => {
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
        linearGridRetractPreview(ctx, handlers);
      }
    });

    previewHost.replaceChildren(eventDom);
  }
}
