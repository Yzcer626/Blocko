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

export function getMonthMatrix(year: number, month: number): MonthMatrixCell[] {
  const rawCells = generateMonthMatrix(year, month, true);
  const cells: MonthMatrixCell[] = [];
  for (let i = 0; i < rawCells.length; i += 7) {
    const row = rawCells.slice(i, i + 7);
    // 如果一整行为非本月时，该行不显示
    if (row.some((c) => c.isCurrentMonth)) {
      cells.push(...row);
    }
  }
  return cells;
}

function renderSingleMonthGrid(
  gridEl: HTMLElement,
  year: number,
  month: number,
  selectedDateKey: string,
  events: CalendarEvent[],
  handlers: MobileViewHandlers,
  isCurrent: boolean
) {
  gridEl.innerHTML = '';
  const cells = getMonthMatrix(year, month);
  const rowCount = Math.ceil(cells.length / 7);
  gridEl.style.setProperty('--month-rows', String(rowCount));
  gridEl.style.setProperty('--grid-rows', String(rowCount));
  gridEl.dataset.rows = String(rowCount);
  gridEl.dataset.year = String(year);
  gridEl.dataset.month = String(month);

  cells.forEach((cell: MonthMatrixCell) => {
    const cellEl = document.createElement('div');
    const isSelected = isCurrent && cell.dateKey === selectedDateKey;
    cellEl.className = `m-cell ${!cell.isCurrentMonth ? 'other' : ''} ${cell.isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;

    let badgeHtml = '';
    if (cell.holiday) {
      badgeHtml = cell.holiday.isWork
        ? `<span class="m-badge work">班</span>`
        : `<span class="m-badge rest">休</span>`;
    }

    const dayEvts = getEventsForDay(events, cell.dateKey);
    const dotHtml = dayEvts.length > 0 ? `<span class="m-cell-dot"></span>` : '';

    // 只有节日当天才显示节日全名，其余放假调休天不显示
    const cellFestivals: string[] = cell.lunar.festivals || [];
    const hasFestival = cellFestivals.length > 0;
    const hasTerm = Boolean(cell.lunar.solarTerm);

    let lunarText: string = cell.displayLunarText || '';
    let lunarClass = 'm-lunar';
    if (hasFestival && cellFestivals[0]) {
      const fName = cellFestivals[0];
      // 节日全名显示，若长于3个字（如“全民国防教育日”），截取前3字并加上专属下省略号“...”
      lunarText = fName.length > 3 ? `${fName.slice(0, 3)}<span class="m-dots">...</span>` : fName;
      lunarClass = 'm-lunar festival';
    } else if (hasTerm) {
      lunarClass = 'm-lunar term';
    }

    cellEl.innerHTML = `
      ${badgeHtml}
      <strong>${cell.day}</strong>
      <span class="${lunarClass}">${lunarText}</span>
      ${dotHtml}
    `;

    if (isCurrent) {
      cellEl.addEventListener('click', () => {
        document.querySelectorAll('#m-calendar-grid .m-cell').forEach((c) => c.classList.remove('selected'));
        cellEl.classList.add('selected');
        handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
      });
    }

    gridEl.appendChild(cellEl);
  });
}

export function renderMonthView(ctx: CalendarAppContext, handlers: MobileViewHandlers) {
  const currGrid = document.getElementById('m-calendar-grid');
  if (!currGrid) return;

  // Previous month calculation
  let prevM = ctx.currentMonth - 1;
  let prevY = ctx.currentYear;
  if (prevM < 1) {
    prevM = 12;
    prevY--;
  }

  // Next month calculation
  let nextM = ctx.currentMonth + 1;
  let nextY = ctx.currentYear;
  if (nextM > 12) {
    nextM = 1;
    nextY++;
  }

  // Render current month
  renderSingleMonthGrid(currGrid, ctx.currentYear, ctx.currentMonth, ctx.selectedDateKey, ctx.events, handlers, true);

  // Render prev and next months synchronously for real-time swipe dragging
  const prevGrid = document.getElementById('m-calendar-grid-prev');
  if (prevGrid) {
    renderSingleMonthGrid(prevGrid, prevY, prevM, ctx.selectedDateKey, ctx.events, handlers, false);
  }

  const nextGrid = document.getElementById('m-calendar-grid-next');
  if (nextGrid) {
    renderSingleMonthGrid(nextGrid, nextY, nextM, ctx.selectedDateKey, ctx.events, handlers, false);
  }

  // Update selected row index and row height variables for vertical folding
  const cells = getMonthMatrix(ctx.currentYear, ctx.currentMonth);
  const rowCount = Math.ceil(cells.length / 7);
  const selectedIdx = cells.findIndex((c) => c.dateKey === ctx.selectedDateKey);
  const selectedRow = selectedIdx >= 0 ? Math.floor(selectedIdx / 7) : 0;

  const matrixWrapper = document.getElementById('m-month-matrix-wrapper');
  if (matrixWrapper) {
    matrixWrapper.style.setProperty('--month-rows', String(rowCount));
    matrixWrapper.style.setProperty('--selected-row-idx', String(selectedRow));
    matrixWrapper.dataset.rows = String(rowCount);
  }
}

export const TIMELINE_PAD_TOP = 10;

/**
 * 计算日程卡片的名称与时间排版：
 * 规则：
 * 1. 日程名称显示的优先级大于日程时间。
 *    如果不显示时间，剩余空间足够让本不能完整显示的日程名称完整显示，则显示名称不显示时间。
 * 2. 如果显示完名称后还有剩余空间，则在卡片最下方显示时间（可多行，空间不足时末尾写省略号）。
 * 3. 极短卡片如果连时间都不显示也无法完整显示名称，则名称占据全部空间并在最后一行写省略号，不显示时间。
 */
export function prioritizeTitleCardLayout(
  title: string,
  timeStr: string,
  cardWidthPx: number,
  cardHeightPx: number
): {
  showTime: boolean;
  maxTitleLines: number;
  timeHtml: string;
} {
  // 单字符平均宽度预估（基于 8.5px 字体，汉字约 8.5px，英文/数字约 4.8px）
  const paddingX = 6;
  const contentWidth = Math.max(20, cardWidthPx - paddingX);

  const getStrWidth = (str: string, charPx: number) => {
    let w = 0;
    for (let i = 0; i < str.length; i++) {
      const code = str.charCodeAt(i);
      w += (code > 255 || code === 0) ? charPx : charPx * 0.58;
    }
    return w;
  };

  const titleWidth = getStrWidth(title, 8.5);
  const neededTitleLines = Math.max(1, Math.ceil(titleWidth / contentWidth));

  const titleLineHeight = 11.5;
  const timeLineHeight = 10;
  const cardPadY = 4;
  const gapY = 3;

  const totalUsableHeight = Math.max(0, cardHeightPx - cardPadY);
  const maxLinesTotal = Math.max(1, Math.floor(totalUsableHeight / titleLineHeight));

  // 情况 A: 空间极为有限（例如总高度连 28px 都不到），时间直接不显示，留全部空间给标题
  if (totalUsableHeight < 24) {
    return {
      showTime: false,
      maxTitleLines: Math.max(1, Math.floor(totalUsableHeight / titleLineHeight)),
      timeHtml: ''
    };
  }

  // 规则：“若起始时间后有空间写连字符-则写”
  // 时刻宽度估算 (7.5px 字体)：
  // "HH:mm" (5字符) 约 24px
  // "HH:mm -" (7字符含空格) 约 32px
  // "HH:mm - ..." (11字符含空格) 约 46px
  // "HH:mm - HH:mm" (13字符) 约 58px
  const [sPart, ePart] = timeStr.split(' - ');
  const singleTimeWidth = 24;
  const timeWithHyphenWidth = 32;
  const timeWithHyphenDotsWidth = 46;
  const fullRangeWidth = 58;

  let timeHtml = '';
  let showTime = false;

  const canFitFullSingleLine = contentWidth >= fullRangeWidth;
  const canFitSingleTime = contentWidth >= singleTimeWidth;

  // 计算时间显示所需的最小高度 (单行需 10px，双行需 20px)
  const neededTimeHeight = canFitFullSingleLine ? 10 : (canFitSingleTime ? 20 : 10);

  // 检查如果预留时间高度后，标题剩下可用高度
  const titleHeightWithTime = totalUsableHeight - (neededTimeHeight + gapY);
  const titleLinesWithTime = Math.max(0, Math.floor(titleHeightWithTime / titleLineHeight));

  // 如果带上时间后，标题的可用行数不足以完整显示标题（titleLinesWithTime < neededTitleLines）
  // 但如果不带时间，标题完全能够完整展示（maxLinesTotal >= neededTitleLines）
  // 则按用户要求：“如果不显示时间空间足够让本不能完整显示的日程名称完整显示，则显示名称不显示时间”
  if (titleLinesWithTime < neededTitleLines && maxLinesTotal >= neededTitleLines) {
    return {
      showTime: false,
      maxTitleLines: maxLinesTotal,
      timeHtml: ''
    };
  }

  // 如果总高度连容纳标题 1 行 + 时间所需高度都不够（titleLinesWithTime < 1）
  if (titleLinesWithTime < 1) {
    return {
      showTime: false,
      maxTitleLines: maxLinesTotal,
      timeHtml: ''
    };
  }

  // 标题优先：如果标题完整展示需要的行数 neededTitleLines <= titleLinesWithTime
  if (neededTitleLines <= titleLinesWithTime) {
    // 剩余给时间的空间
    // 标题占用 neededTitleLines 行，剩余高度全给时间；如果高度很大，标题也可以用更多行
    const remainingHeightForTime = totalUsableHeight - (neededTitleLines * titleLineHeight + gapY);

    if (remainingHeightForTime >= neededTimeHeight) {
      showTime = true;
      if (canFitFullSingleLine) {
        // 单行完整显示: "17:02 - 21:32"
        timeHtml = `<div class="m-time-token">${timeStr}</div>`;
      } else if (canFitSingleTime && remainingHeightForTime >= 20) {
        // 双行展示：第一行起始时间（若有空间写连字符-则写），第二行结束时间
        // “若起始时间后有空间写连字符-则写”
        const sLine = contentWidth >= timeWithHyphenWidth ? `${sPart} -` : sPart;
        timeHtml = `<div class="m-time-token">${sLine}</div><div class="m-time-token">${ePart || ''}</div>`;
      } else if (canFitSingleTime && remainingHeightForTime < 20) {
        // 只能放下 1 行高度：
        // “若起始时间后有空间写连字符-则写”
        if (contentWidth >= timeWithHyphenDotsWidth) {
          timeHtml = `<div class="m-time-token">${sPart} - ...</div>`;
        } else if (contentWidth >= timeWithHyphenWidth) {
          timeHtml = `<div class="m-time-token">${sPart} -</div>`;
        } else {
          timeHtml = `<div class="m-time-token">${sPart}</div>`;
        }
      } else {
        // 宽度连单个时刻（如 17:02）都无法完整显示在一行，按要求：“要么在一行全部显示，要么就全部换为省略号”
        timeHtml = `<div class="m-time-token">...</div>`;
      }

      // 允许名称利用时间上方所有的剩余空间！
      const maxTitleLines = Math.max(neededTitleLines, Math.floor((totalUsableHeight - neededTimeHeight - gapY) / titleLineHeight));
      return {
        showTime: true,
        maxTitleLines,
        timeHtml
      };
    }
  }

  // 还有一种情况：卡片很大，即使不放时间标题也放不完（例如超长长标题）；或者卡片高度有限，两者都放不全
  // 用户的规则：“日程名称显示的优先级大于日程时间”
  return {
    showTime: false,
    maxTitleLines: maxLinesTotal,
    timeHtml: ''
  };
}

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

      const approxColWidth = isExpanded ? 48 : Math.max(38, (columnsGrid.clientWidth || 300) / 7);
      const cardWidthPx = Math.max(20, (approxColWidth * widthPercent) / 100);
      const timeStr = `${sStr} - ${eStr}`;

      const { showTime, maxTitleLines, timeHtml } = prioritizeTitleCardLayout(
        item.title,
        timeStr,
        cardWidthPx,
        height
      );
      const canRenderTime = showTime && !isCompressed;

      const evtBlock = document.createElement('div');
      evtBlock.className = `m-event-b ${isCompressed ? 'comp' : ''} ${!canRenderTime ? 'no-time' : ''}`;
      evtBlock.style.top = `${top}px`;
      evtBlock.style.height = `${height}px`;
      evtBlock.style.left = `${leftPercent}%`;
      evtBlock.style.width = `calc(${widthPercent}% - 2px)`;
      evtBlock.style.borderLeftColor = catColor.border;
      evtBlock.style.background = catColor.bg;
      evtBlock.title = `${item.title} (${timeStr})`;

      if (!isCompressed) {
        evtBlock.innerHTML = `
          <div class="m-evt-title" style="-webkit-line-clamp: ${maxTitleLines}; line-clamp: ${maxTitleLines};">${item.title}</div>
          ${canRenderTime ? `<div class="m-evt-time">${timeHtml}</div>` : ''}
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
        <span style="font-weight: 700; font-size: 12.5px;">${ctx.selectedDateKey} · ${dayNames[targetDate.getDay()]}</span>
        ${holidayBadge}
      </div>
      <span style="font-size: 9.5px; color: var(--m-sub); font-weight: normal;">农历${lunarInfo.lunarMonthChinese}${lunarInfo.lunarDayChinese}${lunarInfo.solarTerm ? ` · ${lunarInfo.solarTerm}` : ''}</span>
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
      handlers.onOpenCreateModal(ctx.selectedDateKey, h * 60);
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
    const height = Math.max(18, ((item.endMinute - item.startMinute) * 48) / 60);
    const widthPercent = 100 / item.totalColumns;
    const leftPercent = item.columnIndex * widthPercent;

    const catColor = getCategoryColor(evtRaw?.category_id || 'work');
    const sStr = formatMinutesToTime(item.startMinute);
    const eStr = formatMinutesToTime(item.endMinute);

    const approxColWidth = Math.max(120, (colArea.clientWidth || 300));
    const cardWidthPx = Math.max(20, (approxColWidth * widthPercent) / 100);
    const timeStr = `${sStr} - ${eStr}`;

    const { showTime, maxTitleLines, timeHtml } = prioritizeTitleCardLayout(
      item.title,
      timeStr,
      cardWidthPx,
      height
    );

    const evtBlock = document.createElement('div');
    evtBlock.className = `m-event-b ${!showTime ? 'no-time' : ''}`;
    evtBlock.style.top = `${top}px`;
    evtBlock.style.height = `${height}px`;
    evtBlock.style.left = `${leftPercent}%`;
    evtBlock.style.width = `calc(${widthPercent}% - 4px)`;
    evtBlock.style.borderLeftColor = catColor.border;
    evtBlock.style.background = catColor.bg;
    evtBlock.title = `${item.title} (${timeStr})`;

    evtBlock.innerHTML = `
      <div class="m-evt-title" style="-webkit-line-clamp: ${maxTitleLines}; line-clamp: ${maxTitleLines};">${item.title}</div>
      ${showTime ? `<div class="m-evt-time">${timeHtml}</div>` : ''}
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
  const heading = document.getElementById('m-selected-date-heading');
  const eventsList = document.getElementById('m-selected-events');
  const agendaTitle = document.getElementById('m-agenda-title');

  const [y, m, d] = ctx.selectedDateKey.split('-').map(Number);
  if (!y || !m || !d) return;

  const lunar = getLunarDateInfo(y, m, d);
  const holiday = getHolidayStatus(y, m, d);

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
  if (matrixWrapper && ctx.currentView === 'month') {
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
        const rows: string[] = [];

        festivals.forEach((fName) => {
          rows.push(`
            <div class="m-festival-row">
              <span class="m-festival-name">${fName}</span>
              <span class="m-festival-badge">节日</span>
            </div>
          `);
        });

        if (solarTerm) {
          rows.push(`
            <div class="m-festival-row">
              <span class="m-festival-name">${solarTerm}</span>
              <span class="m-festival-badge">节气</span>
            </div>
          `);
        }

        festivalDetails.innerHTML = rows.join('');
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

        const catNameMap: Record<string, string> = {
          work: '工作',
          life: '生活',
          dev: '开发',
          health: '健康',
          urgent: '重点',
          study: '学习'
        };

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
