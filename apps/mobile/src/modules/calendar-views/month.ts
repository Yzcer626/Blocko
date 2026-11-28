import { CalendarAppContext, getEventsForDay } from '../calendar-state';
import { MobileViewHandlers, getActiveViewTopology } from './shared';
import {
  getMonthMatrix,
  renderSingleMonthGrid,
  renderCollapsedAdjacentWeekGrids,
  restoreFullMonthAdjacentGrids
} from './month-matrix';
import { openMobilePreview } from './preview';
import { renderRadialMonthView } from './radial';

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
