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

export function renderMonthView(ctx: CalendarAppContext, handlers: MobileViewHandlers) {
  const grid = document.getElementById('m-calendar-grid');
  if (!grid) return;
  grid.innerHTML = '';

  const cells = generateMonthMatrix(ctx.currentYear, ctx.currentMonth, true);
  const rowCount = Math.ceil(cells.length / 7);
  grid.style.setProperty('--month-rows', String(rowCount));

  cells.forEach((cell: MonthMatrixCell) => {
    const cellEl = document.createElement('div');
    const isSelected = cell.dateKey === ctx.selectedDateKey;
    cellEl.className = `m-cell ${!cell.isCurrentMonth ? 'other' : ''} ${cell.isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;

    let badgeHtml = '';
    if (cell.holiday) {
      badgeHtml = cell.holiday.isWork
        ? `<span class="m-badge work">班</span>`
        : `<span class="m-badge rest">休</span>`;
    }

    const dayEvts = getEventsForDay(ctx.events, cell.dateKey);
    const dotHtml = dayEvts.length > 0 ? `<span class="m-cell-dot"></span>` : '';

    cellEl.innerHTML = `
      ${badgeHtml}
      <strong>${cell.day}</strong>
      <span class="m-lunar ${cell.lunar.solarTerm ? 'term' : ''}">${cell.displayLunarText}</span>
      ${dotHtml}
    `;

    cellEl.addEventListener('click', () => {
      document.querySelectorAll('.m-cell').forEach((c) => c.classList.remove('selected'));
      cellEl.classList.add('selected');
      handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
    });

    grid.appendChild(cellEl);
  });
}

export const TIMELINE_PAD_TOP = 10;

export function renderWeekView(ctx: CalendarAppContext, handlers: MobileViewHandlers) {
  const headerBar = document.getElementById('m-week-header');
  const hoursCol = document.getElementById('m-week-hours-col');
  const columnsGrid = document.getElementById('m-week-columns');
  if (!headerBar || !hoursCol || !columnsGrid) return;

  const now = new Date();
  headerBar.innerHTML = '<div style="width: 36px; flex-shrink: 0;"></div>';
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
    const targetMinWidth = isExpanded ? `${Math.max(48, maxCols * 44)}px` : '0';
    const targetWidth = isExpanded ? `${Math.max(48, maxCols * 48)}px` : 'auto';

    const hItem = document.createElement('div');
    hItem.className = `m-week-h-item ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;
    hItem.style.flex = targetFlex;
    hItem.style.width = targetWidth;
    hItem.style.minWidth = targetMinWidth;
    hItem.style.maxWidth = 'none';
    hItem.innerHTML = `
      <span>${weekDayNames[idx]}</span>
      <span class="m-week-h-day">${dateObj.getDate()}</span>
    `;
    hItem.addEventListener('click', () => {
      handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
      handlers.onRefreshView();
    });
    headerBar.appendChild(hItem);

    const colEl = document.createElement('div');
    colEl.className = 'm-week-c';
    colEl.style.flex = targetFlex;
    colEl.style.width = targetWidth;
    colEl.style.minWidth = targetMinWidth;
    colEl.style.maxWidth = 'none';

    for (let h = 0; h < 24; h++) {
      const slot = document.createElement('div');
      slot.className = 'm-hour-slot';
      colEl.appendChild(slot);
    }

    if (isToday) {
      const minutes = now.getHours() * 60 + now.getMinutes();
      const nowLine = document.createElement('div');
      nowLine.className = 'm-now-line';
      nowLine.style.top = `${TIMELINE_PAD_TOP + (minutes * 48) / 60}px`;
      colEl.appendChild(nowLine);
    }

    allocated.forEach((item) => {
      const evtRaw = dayEvts.find((x) => x.id === item.id);
      const top = TIMELINE_PAD_TOP + (item.startMinute * 48) / 60;
      const height = Math.max(18, ((item.endMinute - item.startMinute) * 48) / 60);

      const isClusterCrowded = item.totalColumns >= 3;
      const isCompressed = !isExpanded && isClusterCrowded;

      const widthPercent = 100 / item.totalColumns;
      const leftPercent = item.columnIndex * widthPercent;

      const catColor = getCategoryColor(evtRaw?.category_id || 'work');
      const sStr = formatMinutesToTime(item.startMinute);
      const eStr = formatMinutesToTime(item.endMinute);

      const evtBlock = document.createElement('div');
      evtBlock.className = `m-event-b ${isCompressed ? 'comp' : ''}`;
      evtBlock.style.top = `${top}px`;
      evtBlock.style.height = `${height}px`;
      evtBlock.style.left = `${leftPercent}%`;
      evtBlock.style.width = `calc(${widthPercent}% - 2px)`;
      evtBlock.style.borderLeftColor = catColor.border;
      evtBlock.style.background = catColor.bg;
      evtBlock.title = `${item.title} (${sStr}-${eStr})`;

      if (!isCompressed) {
        evtBlock.innerHTML = `<span>${item.title}</span>`;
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
      if (e.target === colEl || (e.target as HTMLElement).classList.contains('m-hour-slot')) {
        if (ctx.expandedWeekDayKey === dKey) {
          ctx.expandedWeekDayKey = null;
          handlers.onRefreshView();
        }
      }
    });

    columnsGrid.appendChild(colEl);
  });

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

export function renderDayView(ctx: CalendarAppContext, handlers: MobileViewHandlers) {
  const headerBar = document.getElementById('m-day-header');
  const hoursCol = document.getElementById('m-day-hours-col');
  const colArea = document.getElementById('m-day-column');
  if (!headerBar || !hoursCol || !colArea) return;

  const now = new Date();
  hoursCol.innerHTML = '';
  colArea.innerHTML = '';

  const [y, m, d] = ctx.selectedDateKey.split('-').map(Number);
  const targetDate = new Date(y!, m! - 1, d!);
  const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const lunarInfo = getLunarDateInfo(y!, m!, d!);
  const holiday = getHolidayStatus(y!, m!, d!);

  let holidayBadge = '';
  if (holiday) {
    holidayBadge = `<span class="m-badge ${holiday.isWork ? 'work' : 'rest'}" style="position: static; margin-left: 6px; transform: none; display: inline-block;">${holiday.name} (${holiday.isWork ? '班' : '休'})</span>`;
  }

  headerBar.innerHTML = `
    <div style="display: flex; align-items: center; justify-content: space-between; width: 100%;">
      <div style="display: flex; align-items: center;">
        <span style="font-weight: 700;">${ctx.selectedDateKey} · ${dayNames[targetDate.getDay()]}</span>
        ${holidayBadge}
      </div>
      <span style="font-size: 11px; color: var(--m-sub); font-weight: normal;">农历${lunarInfo.lunarMonthChinese}${lunarInfo.lunarDayChinese}${lunarInfo.solarTerm ? ` · ${lunarInfo.solarTerm}` : ''}</span>
    </div>
  `;

  for (let h = 0; h < 24; h++) {
    const hLabel = document.createElement('div');
    hLabel.className = 'm-hour-label';
    hLabel.textContent = `${h}:00`;
    hoursCol.appendChild(hLabel);

    const slot = document.createElement('div');
    slot.className = 'm-hour-slot';
    slot.addEventListener('click', () => {
      handlers.onOpenCreateModal(ctx.selectedDateKey);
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
    const height = Math.max(22, ((item.endMinute - item.startMinute) * 48) / 60);
    const widthPercent = 100 / item.totalColumns;
    const leftPercent = item.columnIndex * widthPercent;

    const catColor = getCategoryColor(evtRaw?.category_id || 'work');
    const sStr = formatMinutesToTime(item.startMinute);
    const eStr = formatMinutesToTime(item.endMinute);

    const evtBlock = document.createElement('div');
    evtBlock.className = 'm-event-b';
    evtBlock.style.top = `${top}px`;
    evtBlock.style.height = `${height}px`;
    evtBlock.style.left = `${leftPercent}%`;
    evtBlock.style.width = `calc(${widthPercent}% - 4px)`;
    evtBlock.style.borderLeftColor = catColor.border;
    evtBlock.style.background = catColor.bg;

    evtBlock.innerHTML = `
      <div style="font-weight: 600; font-size: 11px;">${item.title}</div>
      <div style="font-size: 9.5px; opacity: 0.8;">${sStr} - ${eStr}</div>
    `;

    evtBlock.addEventListener('click', (e) => {
      e.stopPropagation();
      if (evtRaw) handlers.onOpenEditModal(evtRaw);
    });

    colArea.appendChild(evtBlock);
  });

  const scrollContainer = document.getElementById('m-day-timeline-scroll');
  if (scrollContainer) {
    scrollContainer.scrollTop = TIMELINE_PAD_TOP + (480 * 48) / 60;
  }
}

export function renderYearView(ctx: CalendarAppContext, handlers: MobileViewHandlers) {
  const container = document.getElementById('m-year-grid');
  if (!container) return;
  container.innerHTML = '';

  const now = new Date();
  const yearData = generateYearData(ctx.currentYear);
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  yearData.months.forEach((monthData: YearMonthSummary) => {
    const card = document.createElement('div');
    card.className = 'm-year-card';

    card.innerHTML = `
      <div class="m-year-h">${monthData.month}月</div>
      <div class="m-year-mini" id="m-mini-${monthData.month}"></div>
    `;

    card.addEventListener('click', () => {
      ctx.currentMonth = monthData.month;
      ctx.currentView = 'month';
      handlers.onRefreshView();
    });

    const miniGrid = card.querySelector(`#m-mini-${monthData.month}`);
    if (miniGrid) {
      monthData.cells.forEach((cell: MonthMatrixCell) => {
        const miniDay = document.createElement('div');
        const hasEvents = cell.isCurrentMonth && getEventsForDay(ctx.events, cell.dateKey).length > 0;
        const isToday = cell.dateKey === todayStr;

        miniDay.className = `m-ym-day ${!cell.isCurrentMonth ? 'other' : ''} ${hasEvents ? 'has-evt' : ''} ${isToday ? 'today' : ''}`;
        miniDay.textContent = String(cell.day);
        miniGrid.appendChild(miniDay);
      });
    }

    container.appendChild(card);
  });
}

export function renderSidebarDetails(ctx: CalendarAppContext, handlers: MobileViewHandlers) {
  const det = document.getElementById('m-selected-details');
  const eventsList = document.getElementById('m-selected-events');
  const agendaTitle = document.getElementById('m-agenda-title');

  const [y, m, d] = ctx.selectedDateKey.split('-').map(Number);
  if (!y || !m || !d) return;

  const lunar = getLunarDateInfo(y, m, d);
  const holiday = getHolidayStatus(y, m, d);

  if (det) {
    det.innerHTML = `
      <div style="font-weight: 700; color: #0f172a; margin-bottom: 3px;">${ctx.selectedDateKey} (${lunar.yearGanZhi}【${lunar.yearShengXiao}】年)</div>
      <div>农历：${lunar.lunarMonthChinese}${lunar.lunarDayChinese} | 节气：${lunar.solarTerm || '无'}</div>
      <div>休班状态：${holiday ? `${holiday.name} (${holiday.isWork ? '调休补班' : '放假'})` : '正常工作日/周末'}</div>
    `;
  }

  if (agendaTitle) {
    agendaTitle.textContent = `${ctx.selectedDateKey} 日程列表`;
  }

  if (eventsList) {
    const dayEvts = getEventsForDay(ctx.events, ctx.selectedDateKey);
    if (dayEvts.length === 0) {
      eventsList.innerHTML = `<div style="color: var(--m-sub); font-size: 11px; padding: 10px 0; text-align: center;">当日暂无日程安排</div>`;
    } else {
      eventsList.innerHTML = '';
      dayEvts.forEach((evt) => {
        const item = document.createElement('div');
        item.className = 'm-agenda-item';
        const sDate = new Date(evt.start_timestamp);
        const timeStr = evt.is_all_day ? '全天' : `${sDate.getHours()}:${String(sDate.getMinutes()).padStart(2, '0')}`;

        const catNameMap: Record<string, string> = { work: '工作', life: '生活', dev: '开发', health: '健康' };

        item.innerHTML = `
          <div>
            <div class="m-agenda-title">${evt.title}</div>
            <div class="m-agenda-time">${timeStr}</div>
          </div>
          <span class="m-tag tag-${evt.category_id}">${catNameMap[evt.category_id] || '日常'}</span>
        `;
        item.addEventListener('click', () => handlers.onOpenEditModal(evt));
        eventsList.appendChild(item);
      });
    }
  }
}
