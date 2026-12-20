import { enableMiniMonthKeyboard, generateYearData } from '@blocko/ui';
import { CalendarAppContext, getEventsForDay } from '../calendar-state';
import { resolveViewTopology } from '../skin-settings';
import {
  cancelPendingPreviewRetract,
  getLastDoubleClickedTimestamp,
  linearGridJumpView,
  linearGridTogglePreview
} from './preview';
import { teardownTopologyCanvasHost } from './freeboard';
import { renderRadialYearView } from './radial';
import {
  ViewRendererHandlers,
  getActiveSkinManifest,
  getNavigationJumpTarget,
  getToggleOnReclick,
  updateActiveMonthSelectionDOM
} from './shared';

export function renderYearView(ctx: CalendarAppContext, handlers: ViewRendererHandlers) {
  const container = document.getElementById('year-months-grid');
  if (!container) return;
  teardownTopologyCanvasHost(container);
  container.replaceChildren();
  container.classList.remove('topology-radial-host', 'topology-free-board-host');

  const activeManifest = getActiveSkinManifest(ctx);
  const topology = resolveViewTopology(activeManifest, 'year');
  container.setAttribute('data-topology-type', topology);

  if (topology === 'radial_ring') {
    renderRadialYearView(container, ctx, handlers, activeManifest);
    return;
  }

  const now = new Date();
  const yearData = generateYearData(ctx.currentYear);
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const allowToggle = getToggleOnReclick(activeManifest, 'year', 'month');

  yearData.months.forEach((monthData) => {
    const card = document.createElement('div');
    card.className = 'year-month-card blocko-month-cluster';
    card.setAttribute('data-month', String(monthData.month));
    if (topology === 'free_board') {
      card.style.transform = `rotate(${((monthData.month % 5) - 2) * 0.9}deg)`;
    }

    let monthEventCount = 0;
    monthData.cells.forEach((cell) => {
      if (cell.isCurrentMonth && getEventsForDay(ctx.events, cell.dateKey).length > 0) {
        monthEventCount++;
      }
    });

    const hdr = document.createElement('button');
    hdr.type = 'button';
    hdr.className = 'year-month-header';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = `${monthData.month}月`;
    const countSpan = document.createElement('span');
    countSpan.className = 'year-month-count';
    countSpan.textContent = monthEventCount > 0 ? `${monthEventCount} 天有安排` : '';
    hdr.appendChild(titleSpan);
    hdr.appendChild(countSpan);

    const miniGrid = document.createElement('div');
    miniGrid.className = 'year-month-mini-grid';
    miniGrid.id = `mini-grid-${monthData.month}`;

    monthData.cells.forEach((cell) => {
      const miniDay = document.createElement('button');
      miniDay.type = 'button';
      miniDay.setAttribute('aria-label', cell.dateKey);
      miniDay.addEventListener('click', (event) => {
        event.stopPropagation();
        handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
        linearGridJumpView(ctx, 'day', handlers);
      });
      const hasEvents = cell.isCurrentMonth && getEventsForDay(ctx.events, cell.dateKey).length > 0;
      const isToday = cell.dateKey === todayStr;

      miniDay.className = `year-mini-day ${!cell.isCurrentMonth ? 'other-month' : ''} ${hasEvents ? 'has-events' : ''} ${isToday ? 'today' : ''}`;
      miniDay.textContent = String(cell.day);
      miniDay.title = `${cell.dateKey} ${cell.lunar.lunarDayChinese}`;
      miniGrid.appendChild(miniDay);
    });
    const selectedDay = monthData.cells.findIndex((cell) => cell.isCurrentMonth && cell.dateKey === ctx.selectedDateKey);
    enableMiniMonthKeyboard(miniGrid, selectedDay >= 0 ? selectedDay : monthData.cells.findIndex((cell) => cell.isCurrentMonth));

    const inlineMount = document.createElement('div');
    inlineMount.className = 'part-inline-preview-mount';

    card.appendChild(hdr);
    card.appendChild(miniGrid);
    card.appendChild(inlineMount);

    const isSelectedMonth =
      ctx.activePreview?.type === 'month' &&
      ctx.activePreview.year === ctx.currentYear &&
      ctx.activePreview.month === monthData.month;
    if (isSelectedMonth) {
      card.classList.add('selected');
      card.setAttribute('data-month-preview-active', 'true');
    }

    const monthKey = `year-month-${ctx.currentYear}-${monthData.month}`;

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
          const targetView = getNavigationJumpTarget(activeManifest, 'year', 'month');
          if (!targetView) return;
          ctx.currentMonth = monthData.month;
          linearGridJumpView(ctx, targetView, handlers);
        }
      );
    });

    card.addEventListener('dblclick', () => {
      if (Date.now() - getLastDoubleClickedTimestamp() < 350) {
        return;
      }
      cancelPendingPreviewRetract();
      const targetView = getNavigationJumpTarget(activeManifest, 'year', 'month');
      if (!targetView) return;
      ctx.currentMonth = monthData.month;
      linearGridJumpView(ctx, targetView, handlers);
    });

    container.appendChild(card);
  });
}
