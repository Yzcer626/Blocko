import { generateMonthMatrix, renderSliceDOM } from '@blocko/ui';
import type { SkinManifest } from '@blocko/core';
import { calculateMagneticSnap, checkAABBCollision } from '@blocko/core';
import { CalendarAppContext, getEventsForDay, getWeekRange } from '../calendar-state';
import { saveStoredEvents } from '../event-store';
import { linearGridJumpView, linearGridTogglePreview } from './preview';
import {
  ViewRendererHandlers,
  createSingleEventSlice,
  getNavigationJumpTarget,
  getToggleOnReclick,
  updateActiveSelectionDOM
} from './shared';

function makeBoardCardDraggable(
  cardEl: HTMLElement,
  canvasEl: HTMLElement,
  storageKey: string,
  otherRects: () => Array<{ x: number; y: number; width: number; height: number }>
) {
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let originLeft = parseFloat(cardEl.style.left || '0') || 0;
  let originTop = parseFloat(cardEl.style.top || '0') || 0;

  cardEl.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    dragging = true;
    moved = false;
    startX = e.clientX;
    startY = e.clientY;
    originLeft = parseFloat(cardEl.style.left || '0') || 0;
    originTop = parseFloat(cardEl.style.top || '0') || 0;
    cardEl.style.zIndex = '20';
  });

  if (typeof window !== 'undefined') {
    const onMove = (e: MouseEvent) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) moved = true;
      const candidate = {
        x: Math.max(8, originLeft + dx),
        y: Math.max(8, originTop + dy),
        width: cardEl.offsetWidth || 160,
        height: cardEl.offsetHeight || 110
      };
      const peers = otherRects();
      const snapped = calculateMagneticSnap(candidate, peers, 10);
      const snappedBox = { ...candidate, x: snapped.x, y: snapped.y };
      cardEl.style.left = `${snapped.x}px`;
      cardEl.style.top = `${snapped.y}px`;
      const collides = peers.some((r) => checkAABBCollision(snappedBox, r));
      cardEl.classList.toggle('is-colliding', collides);
    };

    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      cardEl.style.zIndex = '';
      cardEl.classList.remove('is-colliding');
      if (moved) {
        try {
          const raw = localStorage.getItem('blocko_freeboard_positions');
          const saved = raw ? JSON.parse(raw) : {};
          saved[storageKey] = {
            x: parseFloat(cardEl.style.left || '0') || 0,
            y: parseFloat(cardEl.style.top || '0') || 0
          };
          localStorage.setItem('blocko_freeboard_positions', JSON.stringify(saved));
        } catch {
          // ignore storage errors
        }
        canvasEl.setAttribute('data-last-dragged', storageKey);
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }
}

function readBoardPositions(): Record<string, { x: number; y: number }> {
  try {
    const raw = localStorage.getItem('blocko_freeboard_positions');
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function peerRectsFor(cardEls: HTMLElement[], currentCard: HTMLElement, defaultW: number, defaultH: number) {
  return () =>
    cardEls
      .filter((other) => other !== currentCard)
      .map((other) => ({
        x: parseFloat(other.style.left || '0') || 0,
        y: parseFloat(other.style.top || '0') || 0,
        width: other.offsetWidth || defaultW,
        height: other.offsetHeight || defaultH
      }));
}

export function renderFreeBoardMonthGrid(
  grid: HTMLElement,
  ctx: CalendarAppContext,
  handlers: ViewRendererHandlers,
  manifest: SkinManifest
) {
  grid.classList.add('topology-free-board-host');
  grid.setAttribute('data-topology-type', 'free_board');

  const board = document.createElement('div');
  board.className = 'blocko-free-board-canvas';
  const savedPos = readBoardPositions();
  const cells = generateMonthMatrix(ctx.currentYear, ctx.currentMonth, false).filter((c) => c.isCurrentMonth);
  const allowToggle = getToggleOnReclick(manifest, 'month', 'day');
  const cardEls: HTMLElement[] = [];

  cells.forEach((cell, idx) => {
    const dayEvts = getEventsForDay(ctx.events, cell.dateKey);
    const posKey = `month-${cell.dateKey}`;
    const col = idx % 5;
    const row = Math.floor(idx / 5);
    const tilt = ((idx % 5) - 2) * 1.4;
    const pos = savedPos[posKey] || {
      x: 16 + col * 176 + (row % 2) * 10,
      y: 16 + row * 124 + (idx % 3) * 6
    };

    const card = document.createElement('div');
    card.className = `blocko-free-board-card blocko-slot ${cell.isToday ? 'today' : ''} ${cell.dateKey === ctx.selectedDateKey ? 'selected' : ''}`;
    card.setAttribute('data-slot-id', cell.dateKey);
    card.setAttribute('data-free-board-card', 'true');
    card.style.left = `${pos.x}px`;
    card.style.top = `${pos.y}px`;
    card.style.setProperty('--card-tilt', `${tilt}deg`);

    const head = document.createElement('div');
    head.className = 'free-board-card-header';
    const daySpan = document.createElement('span');
    daySpan.className = 'cell-day';
    daySpan.textContent = `${cell.month}/${cell.day}`;
    const lunarSpan = document.createElement('span');
    lunarSpan.className = 'cell-lunar';
    lunarSpan.textContent = cell.displayLunarText;
    head.appendChild(daySpan);
    head.appendChild(lunarSpan);
    card.appendChild(head);

    const list = document.createElement('div');
    list.className = 'blocko-slice-container cell-events-indicator';
    dayEvts.slice(0, 2).forEach((evt) => {
      const slice = createSingleEventSlice(evt, evt.is_all_day ? '全天' : '');
      list.appendChild(renderSliceDOM(slice, { showToggle: false, showPreview: false }));
    });
    if (dayEvts.length > 2) {
      const more = document.createElement('div');
      more.className = 'month-event-more';
      more.textContent = `+${dayEvts.length - 2}项`;
      list.appendChild(more);
    }
    card.appendChild(list);

    makeBoardCardDraggable(card, board, posKey, peerRectsFor(cardEls, card, 160, 110));

    card.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
      updateActiveSelectionDOM(cell.dateKey);
      linearGridTogglePreview(
        ctx,
        { type: 'day', dateKey: cell.dateKey },
        handlers,
        `day-${cell.dateKey}`,
        e,
        allowToggle,
        () => handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day),
        () => {
          const targetView = getNavigationJumpTarget(manifest, 'month', 'day');
          if (!targetView) return;
          ctx.selectedDateKey = cell.dateKey;
          ctx.currentDay = cell.day;
          linearGridJumpView(ctx, targetView, handlers);
        }
      );
    });

    cardEls.push(card);
    board.appendChild(card);
  });

  board.style.minHeight = `${Math.max(460, Math.ceil(cells.length / 5) * 136 + 32)}px`;
  grid.appendChild(board);
}

export function renderFreeBoardWeekView(
  headerBar: HTMLElement,
  hoursCol: HTMLElement,
  columnsGrid: HTMLElement,
  ctx: CalendarAppContext,
  handlers: ViewRendererHandlers,
  manifest: SkinManifest
) {
  hoursCol.style.display = 'none';
  columnsGrid.classList.add('topology-free-board-host');
  columnsGrid.setAttribute('data-topology-type', 'free_board');

  const [startD] = getWeekRange(ctx.currentYear, ctx.currentMonth, ctx.currentDay);
  const weekDays: Date[] = [];
  for (let i = 0; i < 7; i++) {
    weekDays.push(new Date(startD.getTime() + i * 86400000));
  }
  const weekDayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const board = document.createElement('div');
  board.className = 'blocko-free-board-canvas';
  const savedPos = readBoardPositions();
  const cardEls: HTMLElement[] = [];
  const allowToggle = getToggleOnReclick(manifest, 'week', 'day');

  const hdr = document.createElement('div');
  hdr.className = 'week-radial-header';
  hdr.textContent = '手账贴纸周视图 (可拖拽日程便签)';
  headerBar.appendChild(hdr);

  weekDays.forEach((dateObj, idx) => {
    const dKey = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
    const dayEvts = getEventsForDay(ctx.events, dKey);
    const posKey = `week-${dKey}`;
    const pos = savedPos[posKey] || {
      x: 20 + (idx % 4) * 210,
      y: 20 + Math.floor(idx / 4) * 190
    };

    const card = document.createElement('div');
    card.className = `blocko-free-board-card blocko-slot ${dKey === ctx.selectedDateKey ? 'selected' : ''}`;
    card.setAttribute('data-slot-id', dKey);
    card.style.left = `${pos.x}px`;
    card.style.top = `${pos.y}px`;
    card.style.setProperty('--card-tilt', `${((idx % 3) - 1) * 1.5}deg`);

    const head = document.createElement('div');
    head.className = 'free-board-card-header';
    const titleSpan = document.createElement('span');
    titleSpan.textContent = `${weekDayNames[idx]} · ${dateObj.getMonth() + 1}/${dateObj.getDate()}`;
    head.appendChild(titleSpan);
    card.appendChild(head);

    const sliceWrap = document.createElement('div');
    sliceWrap.className = 'blocko-slice-container';
    dayEvts.forEach((evt) => {
      const slice = createSingleEventSlice(evt, evt.is_all_day ? '全天' : '');
      const el = renderSliceDOM(slice, { showToggle: false, showPreview: false });
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        linearGridTogglePreview(ctx, { type: 'event', eventId: evt.id }, handlers, `event-${evt.id}`, e, allowToggle, undefined, () => {
          handlers.onOpenEditModal(evt);
        });
      });
      sliceWrap.appendChild(el);
    });
    card.appendChild(sliceWrap);

    makeBoardCardDraggable(card, board, posKey, peerRectsFor(cardEls, card, 180, 150));

    card.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
      linearGridTogglePreview(ctx, { type: 'day', dateKey: dKey }, handlers, `day-${dKey}`, e, allowToggle);
    });

    cardEls.push(card);
    board.appendChild(card);
  });

  board.style.minHeight = '460px';
  columnsGrid.appendChild(board);
}

export function renderFreeBoardDayView(
  hoursCol: HTMLElement,
  colArea: HTMLElement,
  ctx: CalendarAppContext,
  handlers: ViewRendererHandlers,
  manifest: SkinManifest
) {
  hoursCol.style.display = 'none';
  colArea.classList.add('topology-free-board-host');
  colArea.setAttribute('data-topology-type', 'free_board');

  const board = document.createElement('div');
  board.className = 'blocko-free-board-canvas';
  const savedPos = readBoardPositions();
  const dayEvts = getEventsForDay(ctx.events, ctx.selectedDateKey);
  const allowToggle = getToggleOnReclick(manifest, 'day', 'event');
  const cardEls: HTMLElement[] = [];

  if (dayEvts.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'free-board-empty';
    empty.textContent = '手账日画布暂无便签，点击右上角添加日程';
    board.appendChild(empty);
  }

  dayEvts.forEach((evt, idx) => {
    const posKey = `day-${evt.id}`;
    const pos = savedPos[posKey] || {
      x: 24 + (idx % 3) * 230,
      y: 24 + Math.floor(idx / 3) * 140
    };
    const s = new Date(evt.start_timestamp);
    const e = new Date(evt.end_timestamp);
    const timeStr = evt.is_all_day
      ? '全天'
      : `${String(s.getHours()).padStart(2, '0')}:${String(s.getMinutes()).padStart(2, '0')} - ${String(e.getHours()).padStart(2, '0')}:${String(e.getMinutes()).padStart(2, '0')}`;

    const slice = createSingleEventSlice(evt, timeStr);
    const card = document.createElement('div');
    card.className = 'blocko-free-board-card blocko-free-board-event';
    card.style.left = `${pos.x}px`;
    card.style.top = `${pos.y}px`;
    card.style.setProperty('--card-tilt', `${((idx % 5) - 2) * 1.2}deg`);
    const sliceDom = renderSliceDOM(slice, { showToggle: true, showPreview: false });
    card.appendChild(sliceDom);

    makeBoardCardDraggable(card, board, posKey, peerRectsFor(cardEls, card, 200, 110));

    card.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const t = ev.target as HTMLElement;
      if (t.closest('[data-action="toggle"]')) {
        evt.status = evt.status === 'COMPLETED' ? 'CONFIRMED' : 'COMPLETED';
        saveStoredEvents(ctx.events);
        handlers.onRefreshView();
        return;
      }
      linearGridTogglePreview(ctx, { type: 'event', eventId: evt.id }, handlers, `event-${evt.id}`, ev, allowToggle, undefined, () => {
        handlers.onOpenEditModal(evt);
      });
    });

    cardEls.push(card);
    board.appendChild(card);
  });

  board.style.minHeight = '420px';
  colArea.appendChild(board);
}
