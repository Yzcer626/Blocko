import { enableMiniMonthKeyboard, type MonthMatrixCell } from '@blocko/ui';
import { CalendarAppContext, CalendarViewType, getEventsForDay } from '../calendar-state';
import { MobileViewHandlers, getActiveSkinManifest, isRadialRingSkin } from './shared';
import { getMonthMatrix } from './month-matrix';
import { openMobilePreview, retractMobilePreview } from './preview';
import { renderRadialYearView } from './radial';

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

    const headerDiv = document.createElement('button');
    headerDiv.type = 'button';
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
    const yearViewCfg = manifest.views?.year as
      | { navigation_jump?: { trigger?: string; enabled?: boolean; target_view?: CalendarViewType } }
      | undefined;
    const jumpCfg = yearViewCfg?.navigation_jump;

    card.addEventListener('click', () => {
      const host = document.getElementById('blocko-global-preview-host');
      if (
        host &&
        jumpCfg?.trigger !== 'click' &&
        jumpCfg?.trigger !== 'single_click' &&
        !(ctx.activePreview?.type === 'month' && ctx.activePreview.month === m)
      ) {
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
        const miniDay = document.createElement('button');
        miniDay.type = 'button';
        miniDay.setAttribute('aria-label', cell.dateKey);
        miniDay.addEventListener('click', (event) => {
          event.stopPropagation();
          if (ctx.activePreview) retractMobilePreview(ctx, handlers, { immediate: true });
          handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
          ctx.currentView = 'day';
          handlers.onRefreshView();
        });
        const hasEvents = cell.isCurrentMonth && getEventsForDay(ctx.events, cell.dateKey).length > 0;
        const isToday = cell.dateKey === todayStr;

        miniDay.className = `m-ym-day ${!cell.isCurrentMonth ? 'other' : ''} ${hasEvents ? 'has-evt' : ''} ${isToday ? 'today' : ''}`;
        miniDay.textContent = String(cell.day);
        miniGrid.appendChild(miniDay);
      });
      const selectedDay = cells.findIndex((cell) => cell.isCurrentMonth && cell.dateKey === ctx.selectedDateKey);
      enableMiniMonthKeyboard(miniGrid, selectedDay >= 0 ? selectedDay : cells.findIndex((cell) => cell.isCurrentMonth));
    }

    container.appendChild(card);
  }
}
