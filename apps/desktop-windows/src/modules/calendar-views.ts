import {
  generateMonthMatrix,
  generateYearData,
  layoutOverlappingTimeline,
  TimelineEventItem,
  ColumnAllocatedItem,
  type MonthMatrixCell,
  type YearMonthSummary
} from '@blocko/ui';
import {
  CalendarEvent,
  getLunarDateInfo,
  getHolidayStatus
} from '@blocko/core';
import {
  CalendarAppContext,
  getEventsForDay,
  formatMinutesToTime,
  getCategoryColor,
  getWeekRange
} from './calendar-state';

export interface DesktopViewHandlers {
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
    label.textContent = `${ctx.currentYear}年 ${startD.getMonth() + 1}/${startD.getDate()} - ${endD.getMonth() + 1}/${endD.getDate()}`;
  } else if (ctx.currentView === 'day') {
    label.textContent = `${ctx.currentYear}年${ctx.currentMonth}月${ctx.currentDay}日`;
  }
}

export function renderMonthView(ctx: CalendarAppContext, handlers: DesktopViewHandlers) {
  const grid = document.getElementById('calendar-month-grid');
  if (!grid) return;
  grid.innerHTML = '';

  const cells = generateMonthMatrix(ctx.currentYear, ctx.currentMonth, true);
  const rowCount = Math.ceil(cells.length / 7);
  grid.style.setProperty('--month-rows', String(rowCount));

  cells.forEach((cell: MonthMatrixCell) => {
    const cellEl = document.createElement('div');
    const isSelected = cell.dateKey === ctx.selectedDateKey;
    cellEl.className = `calendar-cell ${!cell.isCurrentMonth ? 'other-month' : ''} ${cell.isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;

    let badgeHtml = '';
    if (cell.holiday) {
      badgeHtml = cell.holiday.isWork
        ? `<span class="cell-badge work">班</span>`
        : `<span class="cell-badge rest">休</span>`;
    }

    const dayEvts = getEventsForDay(ctx.events, cell.dateKey);
    let eventsHtml = '';
    if (dayEvts.length > 0) {
      eventsHtml = `<div class="cell-events-indicator">`;
      if (dayEvts.length <= 2) {
        dayEvts.forEach((evt) => {
          eventsHtml += `<div class="month-event-pill" title="${evt.title}">${evt.title}</div>`;
        });
      } else {
        const firstEvt = dayEvts[0]!;
        eventsHtml += `<div class="month-event-pill" title="${firstEvt.title}">${firstEvt.title}</div>`;
        eventsHtml += `<div class="month-event-more">+${dayEvts.length - 1}项</div>`;
      }
      eventsHtml += `</div>`;
    }

    cellEl.innerHTML = `
      <div class="cell-header">
        <span class="cell-day">${cell.day}</span>
        ${badgeHtml}
      </div>
      ${eventsHtml}
      <div class="cell-lunar ${cell.lunar.solarTerm ? 'solar-term' : ''}">${cell.displayLunarText}</div>
    `;

    cellEl.addEventListener('click', () => {
      document.querySelectorAll('.calendar-cell').forEach((c) => c.classList.remove('selected'));
      cellEl.classList.add('selected');
      handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
    });

    cellEl.addEventListener('dblclick', () => {
      handlers.onOpenCreateModal(cell.dateKey);
    });

    grid.appendChild(cellEl);
  });
}

export const TIMELINE_PAD_TOP = 12;

export function renderWeekView(ctx: CalendarAppContext, handlers: DesktopViewHandlers) {
  const headerBar = document.getElementById('week-header-bar');
  const hoursCol = document.getElementById('week-hours-col');
  const columnsGrid = document.getElementById('week-columns-grid');
  if (!headerBar || !hoursCol || !columnsGrid) return;

  const now = new Date();
  headerBar.innerHTML = '<div style="width: 56px;"></div>';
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
    const isExpanded = ctx.expandedWeekDayKey === dKey;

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

    const targetFlex = isExpanded ? `${Math.max(1, maxCols)} 1 0%` : '1 1 0%';
    const targetMinWidth = isExpanded ? `${Math.max(1, maxCols) * 90}px` : '70px';

    const hItem = document.createElement('div');
    hItem.className = `week-header-item ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;
    hItem.style.flex = targetFlex;
    hItem.style.width = isExpanded ? `${Math.max(1, maxCols) * 110}px` : '90px';
    hItem.style.minWidth = targetMinWidth;
    hItem.style.maxWidth = 'none';
    hItem.innerHTML = `
      <span>${weekDayNames[idx]}</span>
      <span class="week-header-day">${dateObj.getDate()}</span>
    `;
    hItem.addEventListener('click', () => {
      handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
      handlers.onRefreshView();
    });
    headerBar.appendChild(hItem);

    const colEl = document.createElement('div');
    colEl.className = 'week-col';
    colEl.style.flex = targetFlex;
    colEl.style.width = isExpanded ? `${Math.max(1, maxCols) * 110}px` : '90px';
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

    allocated.forEach((item) => {
      const evtRaw = dayEvts.find((x) => x.id === item.id);
      const top = TIMELINE_PAD_TOP + item.startMinute;
      const height = Math.max(20, item.endMinute - item.startMinute);

      const isClusterCrowded = item.totalColumns >= 3;
      const isCompressed = !isExpanded && isClusterCrowded;

      const widthPercent = 100 / item.totalColumns;
      const leftPercent = item.columnIndex * widthPercent;

      const catColor = getCategoryColor(evtRaw?.category_id || 'work');
      const sStr = formatMinutesToTime(item.startMinute);
      const eStr = formatMinutesToTime(item.endMinute);

      const evtBlock = document.createElement('div');
      evtBlock.className = `timeline-event-block ${isCompressed ? 'compressed' : ''}`;
      evtBlock.style.top = `${top}px`;
      evtBlock.style.height = `${height}px`;
      evtBlock.style.left = `${leftPercent}%`;
      evtBlock.style.width = `calc(${widthPercent}% - 2px)`;
      evtBlock.style.borderLeftColor = catColor.border;
      evtBlock.style.background = catColor.bg;
      evtBlock.title = `${item.title} (${sStr} - ${eStr})`;

      if (!isCompressed) {
        evtBlock.innerHTML = `
          <div class="evt-title">${item.title}</div>
          <div class="evt-time">${sStr} - ${eStr}</div>
        `;
      }

      evtBlock.addEventListener('click', (e) => {
        e.stopPropagation();
        if (isCompressed) {
          ctx.expandedWeekDayKey = dKey;
          ctx.selectedDateKey = dKey;
          handlers.onRefreshView();
        } else {
          if (evtRaw) handlers.onOpenEditModal(evtRaw);
        }
      });

      colEl.appendChild(evtBlock);
    });

    colEl.addEventListener('click', (e) => {
      if (e.target === colEl || (e.target as HTMLElement).classList.contains('timeline-hour-slot')) {
        if (ctx.expandedWeekDayKey === dKey) {
          ctx.expandedWeekDayKey = null;
          handlers.onRefreshView();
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

export function renderDayView(ctx: CalendarAppContext, handlers: DesktopViewHandlers) {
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
    const height = Math.max(24, item.endMinute - item.startMinute);
    const widthPercent = 100 / item.totalColumns;
    const leftPercent = item.columnIndex * widthPercent;

    const catColor = getCategoryColor(evtRaw?.category_id || 'work');
    const sStr = formatMinutesToTime(item.startMinute);
    const eStr = formatMinutesToTime(item.endMinute);

    const evtBlock = document.createElement('div');
    evtBlock.className = 'timeline-event-block';
    evtBlock.style.top = `${top}px`;
    evtBlock.style.height = `${height}px`;
    evtBlock.style.left = `${leftPercent}%`;
    evtBlock.style.width = `calc(${widthPercent}% - 4px)`;
    evtBlock.style.borderLeftColor = catColor.border;
    evtBlock.style.background = catColor.bg;

    evtBlock.innerHTML = `
      <div class="evt-title">${item.title}</div>
      <div class="evt-time">${sStr} - ${eStr} ${evtRaw?.notes ? ' · ' + evtRaw.notes : ''}</div>
    `;

    evtBlock.addEventListener('click', (e) => {
      e.stopPropagation();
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

export function renderYearView(ctx: CalendarAppContext, handlers: DesktopViewHandlers) {
  const container = document.getElementById('year-months-grid');
  if (!container) return;
  container.innerHTML = '';

  const now = new Date();
  const yearData = generateYearData(ctx.currentYear);
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  yearData.months.forEach((monthData: YearMonthSummary) => {
    const card = document.createElement('div');
    card.className = 'year-month-card';

    let monthEventCount = 0;
    monthData.cells.forEach((cell: MonthMatrixCell) => {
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

    card.addEventListener('click', () => {
      ctx.currentMonth = monthData.month;
      ctx.currentView = 'month';
      handlers.onRefreshView();
    });

    const miniGrid = card.querySelector(`#mini-grid-${monthData.month}`);
    if (miniGrid) {
      monthData.cells.forEach((cell: MonthMatrixCell) => {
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

export function renderSidebarDetails(ctx: CalendarAppContext, handlers: DesktopViewHandlers) {
  const detailsContainer = document.getElementById('selected-day-details');
  const eventsContainer = document.getElementById('selected-day-events');
  const agendaTitle = document.getElementById('agenda-card-title');

  const [y, m, d] = ctx.selectedDateKey.split('-').map(Number);
  if (!y || !m || !d) return;

  const lunar = getLunarDateInfo(y, m, d);
  const holiday = getHolidayStatus(y, m, d);

  if (detailsContainer) {
    const holidayDesc = holiday
      ? `${holiday.name} (${holiday.isWork ? '需调休补班' : '法定公休放假'})`
      : '正常工作日/周末';

    detailsContainer.innerHTML = `
      <div style="font-size: 16px; font-weight: 700; margin-bottom: 8px; color: #1e293b;">
        ${ctx.selectedDateKey}
      </div>
      <div style="margin-bottom: 4px;"><strong>农历：</strong>${lunar.lunarMonthChinese}${lunar.lunarDayChinese}</div>
      <div style="margin-bottom: 4px;"><strong>干支生肖：</strong>${lunar.yearGanZhi}年 【${lunar.yearShengXiao}】</div>
      <div style="margin-bottom: 4px;"><strong>廿四节气：</strong>${lunar.solarTerm || '无节气'}</div>
      <div style="margin-bottom: 4px;"><strong>休假状态：</strong>${holidayDesc}</div>
    `;
  }

  if (agendaTitle) {
    agendaTitle.textContent = `${ctx.selectedDateKey} 日程安排`;
  }

  if (eventsContainer) {
    const dayEvts = getEventsForDay(ctx.events, ctx.selectedDateKey);
    if (dayEvts.length === 0) {
      eventsContainer.innerHTML = `<div style="font-size: 13px; color: var(--text-muted); text-align: center; padding: 20px 0;">当日暂无日程</div>`;
    } else {
      eventsContainer.innerHTML = '';
      dayEvts.forEach((evt) => {
        const itemEl = document.createElement('div');
        itemEl.className = 'event-agenda-item';

        const sDate = new Date(evt.start_timestamp);
        const eDate = new Date(evt.end_timestamp);
        const timeStr = evt.is_all_day
          ? '全天'
          : `${String(sDate.getHours()).padStart(2, '0')}:${String(sDate.getMinutes()).padStart(2, '0')} - ${String(eDate.getHours()).padStart(2, '0')}:${String(eDate.getMinutes()).padStart(2, '0')}`;

        const catNameMap: Record<string, string> = {
          work: '工作',
          life: '生活',
          dev: '开发',
          health: '健康'
        };

        itemEl.innerHTML = `
          <div class="event-agenda-meta">
            <span class="event-agenda-title">${evt.title}</span>
            <span class="event-agenda-time">${timeStr} ${evt.rrule ? '· 重复' : ''}</span>
          </div>
          <span class="event-cat-tag cat-${evt.category_id}">${catNameMap[evt.category_id] || '日常'}</span>
        `;

        itemEl.addEventListener('click', () => {
          handlers.onOpenEditModal(evt);
        });

        eventsContainer.appendChild(itemEl);
      });
    }
  }
}
