import { getLunarDateInfo } from '@blocko/core';
import { CalendarAppContext, formatMinutesToTime } from '../calendar-state';
import { MobileViewHandlers, isRadialRingSkin, partitionDayTimelineEvents } from './shared';
import { getMonthMatrix, renderCollapsedAdjacentWeekGrids } from './month-matrix';
import { openMobilePreview } from './preview';

export function renderSidebarDetails(ctx: CalendarAppContext, handlers: MobileViewHandlers) {
  const det = document.getElementById('m-selected-details');
  const heading = document.getElementById('m-selected-date-heading');
  const eventsList = document.getElementById('m-selected-events');
  const agendaTitle = document.getElementById('m-agenda-title');

  const [y, m, d] = ctx.selectedDateKey.split('-').map(Number);
  if (!y || !m || !d) return;

  const lunar = getLunarDateInfo(y, m, d);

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
    const { allDay, timed } = partitionDayTimelineEvents(ctx.selectedDateKey, ctx.events);
    const agenda = [
      ...allDay.map((item) => ({ ...item, time: '全天' })),
      ...timed.sort((a, b) => a.startMinute - b.startMinute)
        .map((item) => ({ ...item, time: formatMinutesToTime(item.startMinute) }))
    ];
    eventsList.replaceChildren();
    if (agenda.length === 0) {
      const emptyMsg = document.createElement('div');
      emptyMsg.style.cssText = 'color: var(--m-sub); font-size: 11px; padding: 10px 0; text-align: center;';
      emptyMsg.textContent = '当日暂无日程安排';
      eventsList.appendChild(emptyMsg);
    } else {
      agenda.forEach(({ event: evt, time, occurrenceStart }) => {
        const item = document.createElement('div');
        item.className = 'm-agenda-item blocko-slice';
        item.setAttribute('data-entity-id', evt.id);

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
        timeEl.textContent = time;
        infoDiv.appendChild(titleEl);
        infoDiv.appendChild(timeEl);

        const tagEl = document.createElement('span');
        tagEl.className = `m-tag tag-${evt.category_id || 'work'}`;
        tagEl.textContent = catNameMap[evt.category_id] || '日常';

        item.appendChild(infoDiv);
        item.appendChild(tagEl);
        item.addEventListener('click', () => {
          if (document.getElementById('blocko-global-preview-host')) {
            openMobilePreview(ctx, { type: 'event', eventId: evt.id, occurrenceStart }, handlers);
          } else {
            handlers.onOpenEditModal(evt);
          }
        });
        eventsList.appendChild(item);
      });
    }
  }
}
