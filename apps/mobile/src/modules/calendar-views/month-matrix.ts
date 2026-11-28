import { generateMonthMatrix, type MonthMatrixCell } from '@blocko/ui';
import { CalendarEvent, getLunarDateInfo, getHolidayStatus } from '@blocko/core';
import { CalendarAppContext, getEventsForDay } from '../calendar-state';
import { MobileViewHandlers } from './shared';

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

export function buildMonthMatrixCell(date: Date, refMonth?: number): MonthMatrixCell {
  const year = date.getFullYear();
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const today = new Date();
  const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

  const lunar = getLunarDateInfo(year, month, day);
  const holiday = getHolidayStatus(year, month, day);

  let displayLunarText = lunar.solarTerm || lunar.lunarDayChinese;
  if (lunar.lunarDay === 1) {
    displayLunarText = `${lunar.lunarMonthChinese}月`;
  }

  return {
    year,
    month,
    day,
    dateKey,
    isCurrentMonth: refMonth !== undefined ? month === refMonth : true,
    isToday: dateKey === todayKey,
    dayOfWeek: date.getDay(),
    lunar,
    holiday,
    displayLunarText
  };
}

export function createMonthCellElement(
  cell: MonthMatrixCell,
  isSelected: boolean,
  events: CalendarEvent[],
  isCurrent: boolean,
  handlers: MobileViewHandlers
): HTMLElement {
  const cellEl = document.createElement('div');
  cellEl.className = `m-cell blocko-slot ${!cell.isCurrentMonth ? 'other' : ''} ${cell.isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;
  cellEl.setAttribute('data-slot-id', cell.dateKey);

  if (cell.holiday) {
    const badgeEl = document.createElement('span');
    badgeEl.className = `m-badge ${cell.holiday.isWork ? 'work' : 'rest'}`;
    badgeEl.textContent = cell.holiday.isWork ? '班' : '休';
    cellEl.appendChild(badgeEl);
  }

  const dayStrong = document.createElement('strong');
  dayStrong.textContent = String(cell.day);
  cellEl.appendChild(dayStrong);

  const dayEvts = getEventsForDay(events, cell.dateKey);
  const cellFestivals: string[] = cell.lunar.festivals || [];
  const hasFestival = cellFestivals.length > 0;
  const hasTerm = Boolean(cell.lunar.solarTerm);

  const lunarSpan = document.createElement('span');
  if (hasFestival && cellFestivals[0]) {
    lunarSpan.className = 'm-lunar festival';
    const fName = cellFestivals[0];
    if (fName.length > 3) {
      const prefix = document.createElement('span');
      prefix.textContent = fName.slice(0, 3);
      lunarSpan.appendChild(prefix);
      const dots = document.createElement('span');
      dots.className = 'm-dots';
      dots.textContent = '...';
      lunarSpan.appendChild(dots);
    } else {
      lunarSpan.textContent = fName;
    }
  } else {
    lunarSpan.className = hasTerm ? 'm-lunar term' : 'm-lunar';
    lunarSpan.textContent = cell.displayLunarText || '';
  }
  cellEl.appendChild(lunarSpan);

  if (dayEvts.length > 0) {
    const dot = document.createElement('span');
    dot.className = 'm-cell-dot';
    cellEl.appendChild(dot);
  }

  if (isCurrent) {
    cellEl.addEventListener('click', () => {
      document.querySelectorAll('#m-calendar-grid .m-cell').forEach((c) => c.classList.remove('selected'));
      cellEl.classList.add('selected');
      handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
    });
  }

  return cellEl;
}

export function renderSingleMonthGrid(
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
  const selectedIdx = cells.findIndex((c) => c.dateKey === selectedDateKey);
  const selectedRow = selectedIdx >= 0 ? Math.floor(selectedIdx / 7) : 0;

  gridEl.style.setProperty('--month-rows', String(rowCount));
  gridEl.style.setProperty('--grid-rows', String(rowCount));
  gridEl.dataset.rows = String(rowCount);
  gridEl.dataset.year = String(year);
  gridEl.dataset.month = String(month);

  cells.forEach((cell: MonthMatrixCell, idx: number) => {
    const rowIdx = Math.floor(idx / 7);
    const isSelected = isCurrent && cell.dateKey === selectedDateKey;
    const cellEl = createMonthCellElement(cell, isSelected, events, isCurrent, handlers);
    cellEl.dataset.row = String(rowIdx);
    cellEl.dataset.rowSelected = String(rowIdx === selectedRow);
    gridEl.appendChild(cellEl);
  });
}

export function renderCollapsedAdjacentWeekGrids(
  ctx: CalendarAppContext,
  handlers: MobileViewHandlers
) {
  const prevGrid = document.getElementById('m-calendar-grid-prev');
  const nextGrid = document.getElementById('m-calendar-grid-next');
  if (!prevGrid || !nextGrid) return;

  const cells = getMonthMatrix(ctx.currentYear, ctx.currentMonth);
  const rowCount = Math.ceil(cells.length / 7);
  const selectedIdx = cells.findIndex((c) => c.dateKey === ctx.selectedDateKey);
  const selectedRow = selectedIdx >= 0 ? Math.floor(selectedIdx / 7) : 0;

  const [selY, selM, selD] = ctx.selectedDateKey.split('-').map(Number);
  const selDateObj = selY && selM && selD ? new Date(selY, selM - 1, selD) : new Date();
  const dayOfWeek = selDateObj.getDay(); // 0 = Sun, 1 = Mon ... 6 = Sat
  const colIdx = dayOfWeek === 0 ? 6 : dayOfWeek - 1; // 0 = Mon ... 6 = Sun
  const currMonDate = new Date(selDateObj.getFullYear(), selDateObj.getMonth(), selDateObj.getDate() - colIdx);

  [prevGrid, nextGrid].forEach((grid) => {
    grid.innerHTML = '';
    grid.style.setProperty('--month-rows', String(rowCount));
    grid.style.setProperty('--grid-rows', String(rowCount));
    grid.dataset.rows = String(rowCount);
  });

  const prevWeekDates: Date[] = [];
  const nextWeekDates: Date[] = [];
  for (let i = 0; i < 7; i++) {
    prevWeekDates.push(new Date(currMonDate.getFullYear(), currMonDate.getMonth(), currMonDate.getDate() - 7 + i));
    nextWeekDates.push(new Date(currMonDate.getFullYear(), currMonDate.getMonth(), currMonDate.getDate() + 7 + i));
  }

  for (let r = 0; r < rowCount; r++) {
    if (r === selectedRow) {
      for (let c = 0; c < 7; c++) {
        const pCellDate = prevWeekDates[c]!;
        const pCellData = buildMonthMatrixCell(pCellDate);
        const isPSelected = c === colIdx;
        const pCellEl = createMonthCellElement(pCellData, isPSelected, ctx.events, false, handlers);
        pCellEl.dataset.row = String(r);
        pCellEl.dataset.rowSelected = 'true';
        prevGrid.appendChild(pCellEl);

        const nCellDate = nextWeekDates[c]!;
        const nCellData = buildMonthMatrixCell(nCellDate);
        const isNSelected = c === colIdx;
        const nCellEl = createMonthCellElement(nCellData, isNSelected, ctx.events, false, handlers);
        nCellEl.dataset.row = String(r);
        nCellEl.dataset.rowSelected = 'true';
        nextGrid.appendChild(nCellEl);
      }
    } else {
      for (let c = 0; c < 7; c++) {
        const emptyCell1 = document.createElement('div');
        emptyCell1.className = 'm-cell empty';
        emptyCell1.dataset.row = String(r);
        emptyCell1.dataset.rowSelected = 'false';
        prevGrid.appendChild(emptyCell1);

        const emptyCell2 = document.createElement('div');
        emptyCell2.className = 'm-cell empty';
        emptyCell2.dataset.row = String(r);
        emptyCell2.dataset.rowSelected = 'false';
        nextGrid.appendChild(emptyCell2);
      }
    }
  }
}

export function restoreFullMonthAdjacentGrids(
  ctx: CalendarAppContext,
  handlers: MobileViewHandlers
) {
  let prevM = ctx.currentMonth - 1;
  let prevY = ctx.currentYear;
  if (prevM < 1) {
    prevM = 12;
    prevY--;
  }

  let nextM = ctx.currentMonth + 1;
  let nextY = ctx.currentYear;
  if (nextM > 12) {
    nextM = 1;
    nextY++;
  }

  const prevGrid = document.getElementById('m-calendar-grid-prev');
  if (prevGrid) {
    renderSingleMonthGrid(prevGrid, prevY, prevM, ctx.selectedDateKey, ctx.events, handlers, false);
  }

  const nextGrid = document.getElementById('m-calendar-grid-next');
  if (nextGrid) {
    renderSingleMonthGrid(nextGrid, nextY, nextM, ctx.selectedDateKey, ctx.events, handlers, false);
  }
}
