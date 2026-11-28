import { generateMonthMatrix, renderSliceDOM } from '@blocko/ui';
import type { SkinManifest } from '@blocko/core';
import { calculateMagneticSnap, checkAABBCollision } from '@blocko/core';
import { CalendarAppContext, getEventsForDay } from '../calendar-state';
import {
  DesktopViewHandlers,
  buildSingleEventSlice,
  getToggleOnReclick,
  getNavigationJumpTarget
} from './shared';
import { linearGridTogglePreview, linearGridJumpView } from './preview';

function readBoardPositions(): Record<string, { x: number; y: number }> {
  try {
    const raw = localStorage.getItem('blocko_desktop_freeboard_positions');
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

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
  let originLeft = 0;
  let originTop = 0;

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
    window.addEventListener('mousemove', (e: MouseEvent) => {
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
      cardEl.classList.toggle('is-colliding', peers.some((r) => checkAABBCollision(snappedBox, r)));
    });

    window.addEventListener('mouseup', () => {
      if (!dragging) return;
      dragging = false;
      cardEl.style.zIndex = '';
      cardEl.classList.remove('is-colliding');
      if (moved) {
        try {
          const saved = readBoardPositions();
          saved[storageKey] = {
            x: parseFloat(cardEl.style.left || '0') || 0,
            y: parseFloat(cardEl.style.top || '0') || 0
          };
          localStorage.setItem('blocko_desktop_freeboard_positions', JSON.stringify(saved));
        } catch {
          // ignore
        }
        canvasEl.setAttribute('data-last-dragged', storageKey);
      }
    });
  }
}

export function renderFreeBoardMonthGrid(
  grid: HTMLElement,
  ctx: CalendarAppContext,
  handlers: DesktopViewHandlers,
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
    const pos = savedPos[posKey] || {
      x: 16 + col * 176 + ((row % 2) * 10),
      y: 16 + row * 124 + ((idx % 3) * 6)
    };

    const card = document.createElement('div');
    card.className = `blocko-free-board-card blocko-slot ${cell.isToday ? 'today' : ''} ${cell.dateKey === ctx.selectedDateKey ? 'selected' : ''}`;
    card.setAttribute('data-slot-id', cell.dateKey);
    card.style.left = `${pos.x}px`;
    card.style.top = `${pos.y}px`;
    card.style.setProperty('--card-tilt', `${((idx % 5) - 2) * 1.4}deg`);

    const hdr = document.createElement('div');
    hdr.className = 'free-board-card-header';
    const dSpan = document.createElement('span');
    dSpan.className = 'cell-day';
    dSpan.textContent = `${cell.month}/${cell.day}`;
    const lSpan = document.createElement('span');
    lSpan.className = 'cell-lunar';
    lSpan.textContent = cell.displayLunarText;
    hdr.appendChild(dSpan);
    hdr.appendChild(lSpan);
    card.appendChild(hdr);

    const list = document.createElement('div');
    list.className = 'blocko-slice-container cell-events-indicator';
    dayEvts.slice(0, 2).forEach((evt) => {
      const slice = buildSingleEventSlice(`${evt.id}_slice`, evt.id, evt.title, evt, '');
      list.appendChild(renderSliceDOM(slice, { showToggle: false, showPreview: false }));
    });
    card.appendChild(list);

    makeBoardCardDraggable(card, board, posKey, () =>
      cardEls
        .filter((o) => o !== card)
        .map((o) => ({
          x: parseFloat(o.style.left || '0') || 0,
          y: parseFloat(o.style.top || '0') || 0,
          width: o.offsetWidth || 160,
          height: o.offsetHeight || 110
        }))
    );

    card.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
      linearGridTogglePreview(
        ctx,
        { type: 'day', dateKey: cell.dateKey },
        handlers,
        `day-${cell.dateKey}`,
        e,
        allowToggle,
        undefined,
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
