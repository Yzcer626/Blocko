import { generateMonthMatrix, renderSliceDOM, type MonthMatrixCell } from '@blocko/ui';
import type { TopologyMode } from '@blocko/core';
import { buildSlotSlices } from '@blocko/core';
import { CalendarAppContext, getEventsForDay } from '../calendar-state';
import { resolveViewTopology } from '../skin-settings';
import {
  DesktopViewHandlers,
  getActiveSkinManifest,
  viewRuntimeState,
  cancelPendingClick,
  toTemporalEntity,
  getToggleOnReclick,
  getNavigationJumpTarget,
  updateActiveSelectionDOM
} from './shared';
import { linearGridTogglePreview, linearGridJumpView } from './preview';
import { renderRadialMonthGrid } from './radial';
import { renderFreeBoardMonthGrid } from './freeboard';

export function renderMonthView(ctx: CalendarAppContext, handlers: DesktopViewHandlers) {
  const grid = document.getElementById('calendar-month-grid');
  if (!grid) return;
  grid.replaceChildren();
  grid.classList.remove('topology-radial-host', 'topology-free-board-host');

  const manifest = getActiveSkinManifest(ctx);
  const topology: TopologyMode = resolveViewTopology(manifest, 'month');
  grid.setAttribute('data-topology-type', topology);

  if (topology === 'radial_ring') {
    renderRadialMonthGrid(grid, ctx, handlers, manifest);
    return;
  }
  if (topology === 'free_board') {
    renderFreeBoardMonthGrid(grid, ctx, handlers, manifest);
    return;
  }

  const cells = generateMonthMatrix(ctx.currentYear, ctx.currentMonth, true);
  const rowCount = Math.ceil(cells.length / 7);
  grid.style.setProperty('--month-rows', String(rowCount));
  const allowToggle = getToggleOnReclick(manifest, 'month', 'day');

  cells.forEach((cell: MonthMatrixCell) => {
    const cellEl = document.createElement('div');
    const isSelected = cell.dateKey === ctx.selectedDateKey;
    const dayEvts = getEventsForDay(ctx.events, cell.dateKey);
    const [cy, cm, cd] = cell.dateKey.split('-').map(Number);
    const slotStart = new Date(cy!, cm! - 1, cd!, 0, 0, 0).getTime();
    const slotEnd = new Date(cy!, cm! - 1, cd!, 23, 59, 59, 999).getTime();
    const slotCtx = buildSlotSlices(cell.dateKey, slotStart, slotEnd, dayEvts.map(toTemporalEntity));

    cellEl.className = `calendar-cell blocko-slot ${!cell.isCurrentMonth ? 'other-month' : ''} ${cell.isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;
    cellEl.setAttribute('data-slot-id', cell.dateKey);
    cellEl.setAttribute('data-is-today', String(cell.isToday));
    cellEl.setAttribute('data-has-urgent', String(slotCtx.summary.has_urgent));
    if (ctx.activePreview?.type === 'day' && ctx.activePreview.dateKey === cell.dateKey) {
      cellEl.setAttribute('data-slot-preview-active', 'true');
    }
    cellEl.style.setProperty('--slot-count-load', String(slotCtx.summary.count_load));
    cellEl.style.setProperty('--slot-time-load', String(slotCtx.summary.time_load));

    const headerEl = document.createElement('div');
    headerEl.className = 'cell-header';
    const daySpan = document.createElement('span');
    daySpan.className = 'cell-day';
    daySpan.textContent = String(cell.day);
    headerEl.appendChild(daySpan);

    if (cell.holiday) {
      const badge = document.createElement('span');
      badge.className = `cell-badge ${cell.holiday.isWork ? 'work' : 'rest'}`;
      badge.textContent = cell.holiday.isWork ? '班' : '休';
      headerEl.appendChild(badge);
    }

    const sliceContainer = document.createElement('div');
    sliceContainer.className = 'blocko-slice-container cell-events-indicator';
    if (slotCtx.events.length > 0) {
      const visible = slotCtx.events.length <= 2 ? slotCtx.events : slotCtx.events.slice(0, 1);
      for (const slice of visible) {
        const element = renderSliceDOM(slice, { showToggle: false, showPreview: false });
        element.dataset.occurrenceStart = String(slice.entity.start_at);
        sliceContainer.appendChild(element);
      }
      if (slotCtx.events.length > 2) {
        const moreEl = document.createElement('div');
        moreEl.className = 'month-event-more';
        moreEl.textContent = `+${slotCtx.events.length - 1}项`;
        sliceContainer.appendChild(moreEl);
      }
    }

    const lunarEl = document.createElement('div');
    lunarEl.className = `cell-lunar ${cell.lunar.solarTerm ? 'solar-term' : ''}`;
    lunarEl.textContent = cell.displayLunarText;

    const inlineMount = document.createElement('div');
    inlineMount.className = 'part-inline-preview-mount';

    cellEl.appendChild(headerEl);
    cellEl.appendChild(sliceContainer);
    cellEl.appendChild(lunarEl);
    cellEl.appendChild(inlineMount);

    cellEl.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const sliceEl = target.closest('.blocko-slice');
      if (sliceEl) {
        const entityId = sliceEl.getAttribute('data-entity-id');
        if (entityId) {
          const occurrence = dayEvts.find(event => event.id === entityId &&
            event.start_timestamp === Number(sliceEl.getAttribute('data-occurrence-start')));
          e.stopPropagation();
          handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
          updateActiveSelectionDOM(cell.dateKey);
          linearGridTogglePreview(
            ctx,
            { type: 'event', eventId: entityId, ...(occurrence?.rrule && { occurrence }) },
            handlers,
            `event-${entityId}:${occurrence?.start_timestamp}`,
            e,
            allowToggle,
            undefined,
            () => {
              if (occurrence) handlers.onOpenEditModal(occurrence);
            }
          );
          return;
        }
      }

      handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
      updateActiveSelectionDOM(cell.dateKey);
      linearGridTogglePreview(
        ctx,
        { type: 'day', dateKey: cell.dateKey },
        handlers,
        `day-${cell.dateKey}`,
        e,
        allowToggle,
        undefined,
        () => {
          const targetView = getNavigationJumpTarget(manifest, 'month', 'day');
          if (!targetView) return;
          ctx.selectedDateKey = cell.dateKey;
          ctx.currentYear = cell.year;
          ctx.currentMonth = cell.month;
          ctx.currentDay = cell.day;
          linearGridJumpView(ctx, targetView, handlers);
        }
      );
    });

    cellEl.addEventListener('dblclick', (e) => {
      if (Date.now() - viewRuntimeState.lastDoubleClickedTimestamp < 350) return;
      cancelPendingClick();
      const target = e.target as HTMLElement;
      const sliceEl = target.closest('.blocko-slice');
      if (sliceEl) {
        const entityId = sliceEl.getAttribute('data-entity-id');
        const occurrence = dayEvts.find(event => event.id === entityId &&
          event.start_timestamp === Number(sliceEl.getAttribute('data-occurrence-start')));
        if (occurrence) handlers.onOpenEditModal(occurrence);
        return;
      }
      const targetView = getNavigationJumpTarget(manifest, 'month', 'day');
      if (!targetView) return;
      ctx.selectedDateKey = cell.dateKey;
      ctx.currentYear = cell.year;
      ctx.currentMonth = cell.month;
      ctx.currentDay = cell.day;
      linearGridJumpView(ctx, targetView, handlers);
    });

    grid.appendChild(cellEl);
  });
}
