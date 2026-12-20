import { generateMonthMatrix, renderSliceDOM } from '@blocko/ui';
import type { EventSlice, TopologyMode } from '@blocko/core';
import { buildSlotSlices, TemporalEntity } from '@blocko/core';
import { CalendarAppContext, eventPreview, getEventsForDay } from '../calendar-state';
import { deleteCalendarEvent, getSeries } from '../event-actions';
import {
  renderFreeBoardMonthGrid,
  syncWeekdaysBarVisibility,
  teardownTopologyCanvasHost
} from './freeboard';
import {
  cancelPendingPreviewRetract,
  getLastDoubleClickedTimestamp,
  linearGridJumpView,
  linearGridTogglePreview
} from './preview';
import { renderRadialMonthGrid } from './radial';
import {
  ViewRendererHandlers,
  getActiveSkinManifest,
  getNavigationJumpTarget,
  getToggleOnReclick,
  toTemporalEntity,
  updateActiveSelectionDOM
} from './shared';

function enableDateKeys(grid: HTMLElement, ctx: CalendarAppContext, handlers: ViewRendererHandlers) {
  const slots = Array.from(grid.querySelectorAll<HTMLElement>('[data-slot-id]'));
  const initial = slots.find((slot) => slot.getAttribute('data-slot-id') === ctx.selectedDateKey) ?? slots[0];
  const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
  for (const slot of slots) {
    const dateKey = slot.getAttribute('data-slot-id')!;
    slot.tabIndex = slot === initial ? 0 : -1;
    slot.setAttribute('role', 'group');
    slot.setAttribute('aria-label', dateKey);
    slot.addEventListener('focus', () => {
      slots.forEach((other) => { other.tabIndex = other === slot ? 0 : -1; });
    });
    slot.addEventListener('keydown', (event) => {
      if (event.target !== slot || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        slot.click();
        return;
      }
      const offset = offsets[event.key];
      if (!offset) return;
      event.preventDefault();
      const [year, month, day] = dateKey.split('-').map(Number);
      const next = new Date(year!, month! - 1, day! + offset);
      const nextKey = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`;
      if (next.getMonth() + 1 !== ctx.currentMonth || next.getFullYear() !== ctx.currentYear) {
        ctx.currentYear = next.getFullYear();
        ctx.currentMonth = next.getMonth() + 1;
        ctx.currentDay = next.getDate();
        ctx.selectedDateKey = nextKey;
        handlers.onRefreshView();
      }
      grid.querySelector<HTMLElement>(`[data-slot-id="${nextKey}"]`)?.focus();
    });
  }
}

export function renderMonthView(ctx: CalendarAppContext, handlers: ViewRendererHandlers) {
  const grid = document.getElementById('calendar-month-grid');
  if (!grid) return;
  teardownTopologyCanvasHost(grid);
  grid.replaceChildren();
  grid.classList.remove('topology-radial-host', 'topology-free-board-host');

  const activeManifest = getActiveSkinManifest(ctx);
  const topology: TopologyMode = resolveViewTopology(activeManifest, 'month');
  grid.setAttribute('data-topology-type', topology);
  syncWeekdaysBarVisibility(topology);

  if (topology === 'radial_ring') {
    renderRadialMonthGrid(grid, ctx, handlers, activeManifest);
    enableDateKeys(grid, ctx, handlers);
    return;
  }
  if (topology === 'free_board') {
    renderFreeBoardMonthGrid(grid, ctx, handlers, activeManifest);
    enableDateKeys(grid, ctx, handlers);
    return;
  }

  const cells = generateMonthMatrix(ctx.currentYear, ctx.currentMonth, true);
  const rowCount = Math.ceil(cells.length / 7);
  grid.style.setProperty('--month-rows', String(rowCount));

  const allowToggle = getToggleOnReclick(activeManifest, 'month', 'day');

  cells.forEach((cell) => {
    const cellEl = document.createElement('div');
    const isSelected = cell.dateKey === ctx.selectedDateKey;
    const dayEvts = getEventsForDay(ctx.events, cell.dateKey);
    const [cy, cm, cd] = cell.dateKey.split('-').map(Number);
    const slotStart = new Date(cy!, cm! - 1, cd!, 0, 0, 0).getTime();
    const slotEnd = new Date(cy!, cm! - 1, cd!, 23, 59, 59, 999).getTime();

    const temporalEntities: TemporalEntity[] = dayEvts.map(toTemporalEntity);
    const slotCtx = buildSlotSlices(cell.dateKey, slotStart, slotEnd, temporalEntities);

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
    const dayNumEl = document.createElement('span');
    dayNumEl.className = 'cell-day';
    dayNumEl.textContent = String(cell.day);
    headerEl.appendChild(dayNumEl);

    if (cell.holiday) {
      const badgeEl = document.createElement('span');
      badgeEl.className = `cell-badge ${cell.holiday.isWork ? 'work' : 'rest'}`;
      badgeEl.textContent = cell.holiday.isWork ? '班' : '休';
      headerEl.appendChild(badgeEl);
    }

    const sliceContainer = document.createElement('div');
    sliceContainer.className = 'blocko-slice-container cell-events-indicator';

    function renderMonthSlice(slice: EventSlice) {
      const element = renderSliceDOM(slice, { showToggle: false, showPreview: false });
      element.setAttribute('data-occurrence-start', String(slice.entity.start_at));
      return element;
    }

    if (slotCtx.events.length > 0) {
      if (slotCtx.events.length <= 2) {
        slotCtx.events.forEach((slice: EventSlice) => {
          sliceContainer.appendChild(renderMonthSlice(slice));
        });
      } else {
        sliceContainer.appendChild(renderMonthSlice(slotCtx.events[0]!));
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

    function occurrenceForSlice(slice: Element | null) {
      const id = slice?.getAttribute('data-entity-id');
      const start = Number(slice?.getAttribute('data-occurrence-start'));
      return dayEvts.find(e => e.id === id && e.start_timestamp === start);
    }

    cellEl.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;

      if (target.closest('[data-action="delete"]')) {
        const sliceEl = target.closest('.blocko-slice');
        const entityId = sliceEl?.getAttribute('data-entity-id');
        if (entityId) {
          e.stopPropagation();
          const evt = occurrenceForSlice(sliceEl);
          if (evt && getSeries(ctx.events, evt)) handlers.onOpenEditModal(evt);
          else if (evt) deleteCalendarEvent(ctx, evt, 'occurrence', handlers.onRefreshView);
        }
        return;
      }

      const sliceEl = target.closest('.blocko-slice');
      if (sliceEl) {
        const entityId = sliceEl.getAttribute('data-entity-id');
        if (entityId) {
          e.stopPropagation();
          handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
          updateActiveSelectionDOM(cell.dateKey);
          const occurrence = occurrenceForSlice(sliceEl);
          const sliceKey = `event-${entityId}-${occurrence?.start_timestamp}`;
          linearGridTogglePreview(
            ctx,
            occurrence ? eventPreview(occurrence) : { type: 'event', eventId: entityId },
            handlers,
            sliceKey,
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
          const targetView = getNavigationJumpTarget(activeManifest, 'month', 'day');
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
      if (Date.now() - getLastDoubleClickedTimestamp() < 350) {
        return;
      }
      cancelPendingPreviewRetract();
      const target = e.target as HTMLElement;
      const sliceEl = target.closest('.blocko-slice');
      if (sliceEl) {
        const raw = occurrenceForSlice(sliceEl);
        if (raw) handlers.onOpenEditModal(raw);
        return;
      }

      const targetView = getNavigationJumpTarget(activeManifest, 'month', 'day');
      if (!targetView) return;
      ctx.selectedDateKey = cell.dateKey;
      ctx.currentYear = cell.year;
      ctx.currentMonth = cell.month;
      ctx.currentDay = cell.day;
      linearGridJumpView(ctx, targetView, handlers);
    });

    grid.appendChild(cellEl);
  });
  enableDateKeys(grid, ctx, handlers);
}

import { resolveViewTopology } from '../skin-settings';
