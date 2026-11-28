import { generateYearData, type MonthMatrixCell, type YearMonthSummary } from '@blocko/ui';
import { CalendarAppContext, getEventsForDay } from '../calendar-state';
import { resolveViewTopology } from '../skin-settings';
import {
  DesktopViewHandlers,
  getActiveSkinManifest,
  viewRuntimeState,
  cancelPendingClick,
  getToggleOnReclick,
  getNavigationJumpTarget,
  updateActiveMonthSelectionDOM
} from './shared';
import { linearGridTogglePreview, linearGridJumpView } from './preview';

export function renderYearView(ctx: CalendarAppContext, handlers: DesktopViewHandlers) {
  const container = document.getElementById('year-months-grid');
  if (!container) return;
  container.replaceChildren();
  container.classList.remove('topology-radial-host', 'topology-free-board-host');

  const manifest = getActiveSkinManifest(ctx);
  const topology = resolveViewTopology(manifest, 'year');
  container.setAttribute('data-topology-type', topology);

  const now = new Date();
  const yearData = generateYearData(ctx.currentYear);
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const allowToggle = getToggleOnReclick(manifest, 'year', 'month');

  yearData.months.forEach((monthData: YearMonthSummary) => {
    const card = document.createElement('div');
    card.className = 'year-month-card blocko-month-cluster';
    card.setAttribute('data-month', String(monthData.month));
    if (topology === 'free_board') {
      card.style.transform = `rotate(${((monthData.month % 5) - 2) * 0.9}deg)`;
    }

    let monthEventCount = 0;
    monthData.cells.forEach((cell: MonthMatrixCell) => {
      if (cell.isCurrentMonth && getEventsForDay(ctx.events, cell.dateKey).length > 0) {
        monthEventCount++;
      }
    });

    const hdr = document.createElement('div');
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

    monthData.cells.forEach((cell: MonthMatrixCell) => {
      const miniDay = document.createElement('div');
      const hasEvents = cell.isCurrentMonth && getEventsForDay(ctx.events, cell.dateKey).length > 0;
      const isToday = cell.dateKey === todayStr;

      miniDay.className = `year-mini-day ${!cell.isCurrentMonth ? 'other-month' : ''} ${hasEvents ? 'has-events' : ''} ${isToday ? 'today' : ''}`;
      miniDay.textContent = String(cell.day);
      miniDay.title = `${cell.dateKey} ${cell.lunar.lunarDayChinese}`;
      miniGrid.appendChild(miniDay);
    });

    card.appendChild(hdr);
    card.appendChild(miniGrid);

    const isSelectedMonth =
      ctx.activePreview?.type === 'month' &&
      ctx.activePreview.year === ctx.currentYear &&
      ctx.activePreview.month === monthData.month;
    if (isSelectedMonth) {
      card.classList.add('selected');
      card.setAttribute('data-month-preview-active', 'true');
    }

    card.addEventListener('click', (e) => {
      updateActiveMonthSelectionDOM(monthData.month);
      linearGridTogglePreview(
        ctx,
        { type: 'month', year: ctx.currentYear, month: monthData.month },
        handlers,
        `year-month-${ctx.currentYear}-${monthData.month}`,
        e,
        allowToggle,
        undefined,
        () => {
          const targetView = getNavigationJumpTarget(manifest, 'year', 'month');
          if (!targetView) return;
          ctx.currentMonth = monthData.month;
          linearGridJumpView(ctx, targetView, handlers);
        }
      );
    });

    card.addEventListener('dblclick', () => {
      if (Date.now() - viewRuntimeState.lastDoubleClickedTimestamp < 350) return;
      cancelPendingClick();
      const targetView = getNavigationJumpTarget(manifest, 'year', 'month');
      if (!targetView) return;
      ctx.currentMonth = monthData.month;
      linearGridJumpView(ctx, targetView, handlers);
    });

    container.appendChild(card);
  });
}
