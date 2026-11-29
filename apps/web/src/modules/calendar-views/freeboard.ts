import {
  CanvasHistoryManager,
  CanvasTopologyHost,
  generateMonthMatrix,
  renderSliceDOM,
  type CanvasCommand
} from '@blocko/ui';
import type { CanvasBlock, SkinManifest, TopologyMode, ViewId } from '@blocko/core';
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

const FREEBOARD_POSITIONS_KEY = 'blocko_freeboard_positions';

export interface MountedCanvasSession {
  container: HTMLElement;
  host: CanvasTopologyHost;
  abortController: AbortController;
  topology: 'free_board' | 'radial_ring';
  syncControls: () => void;
}

const sharedCanvasHistory = new CanvasHistoryManager(50);
const mountedSessions = new WeakMap<HTMLElement, MountedCanvasSession>();
let activeCanvasSession: MountedCanvasSession | null = null;

function isSessionConnected(session: MountedCanvasSession): boolean {
  const viewport = session.host.getViewport();
  const children = session.container.children;
  let attached = false;
  if (children && typeof children.length === 'number') {
    for (let i = 0; i < children.length; i++) {
      if (children[i] === viewport) {
        attached = true;
        break;
      }
    }
  }
  if (!attached) return false;
  if (typeof session.container.isConnected === 'boolean' && !session.container.isConnected) {
    return false;
  }
  return true;
}

function isEditableElement(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.tagName !== 'string') return false;
  const tag = el.tagName.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return Boolean(el.isContentEditable);
}

function isAnyModalOpen(): boolean {
  if (typeof document === 'undefined') return false;
  const modalIds = ['event-modal', 'skin-store-modal', 'settings-modal', 'auth-modal', 'deregister-modal'];
  for (const id of modalIds) {
    const el = document.getElementById(id);
    if (el && el.style?.display && el.style.display !== 'none') {
      return true;
    }
  }
  return false;
}

function setClassFlag(el: Element, cls: string, active: boolean) {
  if (active) {
    el.classList.add(cls);
  } else {
    el.classList.remove(cls);
  }
}

function setButtonDisabled(btn: HTMLButtonElement | null, disabled: boolean) {
  if (!btn) return;
  btn.disabled = disabled;
  if (disabled) {
    btn.setAttribute('disabled', 'true');
  } else {
    btn.removeAttribute('disabled');
  }
}

function resetParentTimelineScroll(container: HTMLElement) {
  const scrollParent =
    typeof container.closest === 'function'
      ? (container.closest('.timeline-scroll-container') as HTMLElement | null)
      : (container.parentNode as HTMLElement | null);
  if (scrollParent && scrollParent !== container) {
    if (typeof scrollParent.scrollTop === 'number') scrollParent.scrollTop = 0;
    if (typeof scrollParent.scrollLeft === 'number') scrollParent.scrollLeft = 0;
  }
}

function readBoardPositions(): Record<string, { x: number; y: number }> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(FREEBOARD_POSITIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function persistBoardPosition(storageKey: string, x: number, y: number): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const saved = readBoardPositions();
    saved[storageKey] = { x, y };
    localStorage.setItem(FREEBOARD_POSITIONS_KEY, JSON.stringify(saved));
  } catch {
    // ignore storage errors
  }
}

function buildFreeBoardBlockSnapshot(
  storageKey: string,
  x: number,
  y: number,
  width: number,
  height: number
): CanvasBlock {
  const now = Date.now();
  return {
    id: storageKey,
    type: 'event_card',
    x,
    y,
    width,
    height,
    z_index: 1,
    flow_col_span: 12,
    content: {},
    created_at: 0,
    updated_at: now,
    is_deleted: 0
  };
}

function applyBoardPositionToDOM(storageKey: string, x: number, y: number): boolean {
  const roots: Array<ParentNode | null | undefined> = [
    activeCanvasSession?.host.getWorld(),
    typeof document !== 'undefined' ? document : null
  ];
  for (const root of roots) {
    if (!root || typeof root.querySelector !== 'function') continue;
    const card = root.querySelector(`[data-freeboard-key="${storageKey}"]`) as HTMLElement | null;
    if (card) {
      card.style.left = `${x}px`;
      card.style.top = `${y}px`;
      return true;
    }
  }
  return false;
}

export function getCanvasHistoryManager(): CanvasHistoryManager {
  return sharedCanvasHistory;
}

export function getActiveCanvasHost(): CanvasTopologyHost | null {
  if (!activeCanvasSession) return null;
  if (!isSessionConnected(activeCanvasSession)) {
    teardownTopologyCanvasHost(activeCanvasSession.container);
    return null;
  }
  return activeCanvasSession.host;
}

export function undoFreeBoardMove(): CanvasCommand | null {
  const cmd = sharedCanvasHistory.undo();
  if (!cmd || !cmd.before) return null;
  persistBoardPosition(cmd.blockId, cmd.before.x, cmd.before.y);
  applyBoardPositionToDOM(cmd.blockId, cmd.before.x, cmd.before.y);
  if (activeCanvasSession && isSessionConnected(activeCanvasSession)) {
    activeCanvasSession.syncControls();
  }
  return cmd;
}

export function redoFreeBoardMove(): CanvasCommand | null {
  const cmd = sharedCanvasHistory.redo();
  if (!cmd || !cmd.after) return null;
  persistBoardPosition(cmd.blockId, cmd.after.x, cmd.after.y);
  applyBoardPositionToDOM(cmd.blockId, cmd.after.x, cmd.after.y);
  if (activeCanvasSession && isSessionConnected(activeCanvasSession)) {
    activeCanvasSession.syncControls();
  }
  return cmd;
}

export function syncWeekdaysBarVisibility(topology: TopologyMode): void {
  if (typeof document === 'undefined') return;
  const shouldHide = topology === 'free_board' || topology === 'radial_ring';

  const monthContainer = document.getElementById('view-container-month');
  if (monthContainer) {
    monthContainer.setAttribute('data-topology-type', topology);
  }

  const weekdaysBar =
    document.getElementById('month-weekdays-bar') ||
    (document.querySelector('#view-container-month .weekdays-bar') as HTMLElement | null) ||
    (document.querySelector('.weekdays-bar') as HTMLElement | null);

  if (weekdaysBar) {
    weekdaysBar.style.display = shouldHide ? 'none' : '';
    weekdaysBar.setAttribute('data-topology-hidden', String(shouldHide));
    if (shouldHide) {
      weekdaysBar.setAttribute('hidden', '');
      weekdaysBar.setAttribute('aria-hidden', 'true');
    } else {
      weekdaysBar.removeAttribute('hidden');
      weekdaysBar.removeAttribute('aria-hidden');
    }
  }
}

export function teardownTopologyCanvasHost(container: HTMLElement): void {
  const existing = mountedSessions.get(container);
  if (!existing) return;
  existing.abortController.abort();
  existing.host.destroy();
  mountedSessions.delete(container);
  if (activeCanvasSession === existing) {
    activeCanvasSession = null;
  }
}

function handleCanvasKeydownForSession(session: MountedCanvasSession, e: KeyboardEvent): void {
  if (activeCanvasSession !== session) return;
  if (isEditableElement(e.target) || isAnyModalOpen()) return;
  if (!isSessionConnected(session)) {
    teardownTopologyCanvasHost(session.container);
    return;
  }

  const mod = e.ctrlKey || e.metaKey;
  if (!mod || e.altKey) return;

  const key = (e.key || '').toLowerCase();
  if (key === '0') {
    e.preventDefault?.();
    session.host.resetViewport();
    session.syncControls();
    return;
  }

  if (session.topology !== 'free_board') return;

  if (!e.shiftKey && key === 'z') {
    if (sharedCanvasHistory.canUndo()) {
      e.preventDefault?.();
      undoFreeBoardMove();
    }
    return;
  }

  if ((e.shiftKey && key === 'z') || (!e.shiftKey && key === 'y')) {
    if (sharedCanvasHistory.canRedo()) {
      e.preventDefault?.();
      redoFreeBoardMove();
    }
  }
}

export function mountTopologyCanvasHost(
  container: HTMLElement,
  options: {
    viewId: ViewId;
    manifest: SkinManifest;
    topology: 'free_board' | 'radial_ring';
    enableHistoryControls?: boolean;
  }
): MountedCanvasSession {
  teardownTopologyCanvasHost(container);
  resetParentTimelineScroll(container);

  const abortController = new AbortController();
  const host = new CanvasTopologyHost({
    container,
    dispatcher: () => {},
    enableTeleport: false,
    manifest: options.manifest,
    viewId: options.viewId,
    freeBoardOptions: {
      snapThresholdPx: 10,
      historyManager: sharedCanvasHistory
    }
  });

  const viewport = host.getViewport();

  const controls = document.createElement('div');
  controls.className = 'blocko-canvas-controls';
  controls.setAttribute('data-canvas-controls', 'true');
  controls.setAttribute('role', 'toolbar');
  controls.setAttribute('aria-label', '画布视图控制');

  const stopInteractivePropagation = (ev: Event) => {
    ev.stopPropagation();
  };
  controls.addEventListener('pointerdown', stopInteractivePropagation, { signal: abortController.signal });
  controls.addEventListener('mousedown', stopInteractivePropagation, { signal: abortController.signal });

  let undoBtn: HTMLButtonElement | null = null;
  let redoBtn: HTMLButtonElement | null = null;

  if (options.enableHistoryControls) {
    undoBtn = document.createElement('button');
    undoBtn.type = 'button';
    undoBtn.className = 'canvas-ctrl-btn';
    undoBtn.setAttribute('data-canvas-action', 'undo');
    undoBtn.title = '撤销移动 (Ctrl+Z)';
    undoBtn.setAttribute('aria-label', '撤销移动');
    undoBtn.textContent = '↶';
    undoBtn.addEventListener(
      'click',
      (ev) => {
        ev.stopPropagation();
        undoFreeBoardMove();
        syncControls();
      },
      { signal: abortController.signal }
    );

    redoBtn = document.createElement('button');
    redoBtn.type = 'button';
    redoBtn.className = 'canvas-ctrl-btn';
    redoBtn.setAttribute('data-canvas-action', 'redo');
    redoBtn.title = '重做移动 (Ctrl+Shift+Z)';
    redoBtn.setAttribute('aria-label', '重做移动');
    redoBtn.textContent = '↷';
    redoBtn.addEventListener(
      'click',
      (ev) => {
        ev.stopPropagation();
        redoFreeBoardMove();
        syncControls();
      },
      { signal: abortController.signal }
    );

    const divider = document.createElement('span');
    divider.className = 'canvas-ctrl-divider';
    divider.setAttribute('aria-hidden', 'true');

    controls.appendChild(undoBtn);
    controls.appendChild(redoBtn);
    controls.appendChild(divider);
  }

  const zoomOutBtn = document.createElement('button');
  zoomOutBtn.type = 'button';
  zoomOutBtn.className = 'canvas-ctrl-btn';
  zoomOutBtn.setAttribute('data-canvas-action', 'zoom-out');
  zoomOutBtn.title = '缩小视图';
  zoomOutBtn.setAttribute('aria-label', '缩小视图');
  zoomOutBtn.textContent = '−';

  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'canvas-ctrl-btn canvas-ctrl-zoom-readout';
  resetBtn.setAttribute('data-canvas-action', 'reset');
  resetBtn.title = '重置缩放与位置 (Ctrl+0)';
  resetBtn.setAttribute('aria-label', '重置视图');
  resetBtn.textContent = '100%';

  const zoomInBtn = document.createElement('button');
  zoomInBtn.type = 'button';
  zoomInBtn.className = 'canvas-ctrl-btn';
  zoomInBtn.setAttribute('data-canvas-action', 'zoom-in');
  zoomInBtn.title = '放大视图';
  zoomInBtn.setAttribute('aria-label', '放大视图');
  zoomInBtn.textContent = '+';

  function syncControls() {
    resetBtn.textContent = `${Math.round(host.getZoom() * 100)}%`;
    setButtonDisabled(undoBtn, !sharedCanvasHistory.canUndo());
    setButtonDisabled(redoBtn, !sharedCanvasHistory.canRedo());
  }

  zoomOutBtn.addEventListener(
    'click',
    (ev) => {
      ev.stopPropagation();
      host.zoomBy(-0.15);
      syncControls();
    },
    { signal: abortController.signal }
  );

  resetBtn.addEventListener(
    'click',
    (ev) => {
      ev.stopPropagation();
      host.resetViewport();
      syncControls();
    },
    { signal: abortController.signal }
  );

  zoomInBtn.addEventListener(
    'click',
    (ev) => {
      ev.stopPropagation();
      host.zoomBy(0.15);
      syncControls();
    },
    { signal: abortController.signal }
  );

  controls.appendChild(zoomOutBtn);
  controls.appendChild(resetBtn);
  controls.appendChild(zoomInBtn);
  viewport.appendChild(controls);

  viewport.addEventListener(
    'wheel',
    (ev: Event) => {
      const we = ev as WheelEvent;
      const shouldZoom = options.topology === 'radial_ring' || Boolean(we.ctrlKey || we.metaKey);
      if (shouldZoom) {
        we.preventDefault?.();
        const delta = (we.deltaY ?? 0) < 0 ? 0.1 : -0.1;
        host.zoomBy(delta);
        syncControls();
        return;
      }
      we.preventDefault?.();
      const dx = -(we.deltaX || 0);
      const dy = -(we.deltaY || 0);
      host.panBy(dx, dy, true);
    },
    { passive: false, signal: abortController.signal }
  );

  const session: MountedCanvasSession = {
    container,
    host,
    abortController,
    topology: options.topology,
    syncControls
  };
  mountedSessions.set(container, session);
  activeCanvasSession = session;

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('keydown', (ev) => handleCanvasKeydownForSession(session, ev), {
      signal: abortController.signal
    });
  }

  syncControls();

  return session;
}

function makeBoardCardDraggable(
  cardEl: HTMLElement,
  canvasEl: HTMLElement,
  storageKey: string,
  otherRects: () => Array<{ x: number; y: number; width: number; height: number }>,
  session: MountedCanvasSession
) {
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startY = 0;
  let originLeft = parseFloat(cardEl.style.left || '0') || 0;
  let originTop = parseFloat(cardEl.style.top || '0') || 0;

  cardEl.setAttribute('data-freeboard-key', storageKey);

  // Stop pointerdown from reaching CanvasTopologyHost viewport pan listener
  cardEl.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
  });

  cardEl.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest?.('[data-action="toggle"]')) return;
    e.stopPropagation();
    dragging = true;
    moved = false;
    startX = e.clientX;
    startY = e.clientY;
    originLeft = parseFloat(cardEl.style.left || '0') || 0;
    originTop = parseFloat(cardEl.style.top || '0') || 0;
    cardEl.style.zIndex = '20';
    cardEl.classList.add('is-dragging');
  });

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    const onMove = (e: MouseEvent) => {
      if (!dragging) return;
      const zoom = session.host.getZoom() || 1;
      const rawDx = e.clientX - startX;
      const rawDy = e.clientY - startY;
      if (Math.abs(rawDx) > 4 || Math.abs(rawDy) > 4) moved = true;
      const dx = rawDx / zoom;
      const dy = rawDy / zoom;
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
      setClassFlag(cardEl, 'is-colliding', collides);
    };

    const onUp = () => {
      if (!dragging) return;
      dragging = false;
      cardEl.style.zIndex = '';
      cardEl.classList.remove('is-dragging');
      cardEl.classList.remove('is-colliding');
      if (moved) {
        const finalX = parseFloat(cardEl.style.left || '0') || 0;
        const finalY = parseFloat(cardEl.style.top || '0') || 0;
        cardEl.setAttribute('data-just-dragged', 'true');
        setTimeout(() => {
          cardEl.removeAttribute('data-just-dragged');
        }, 0);

        if (finalX !== originLeft || finalY !== originTop) {
          const width = cardEl.offsetWidth || 160;
          const height = cardEl.offsetHeight || 110;
          persistBoardPosition(storageKey, finalX, finalY);
          session.host.getHistoryManager().push({
            type: 'MOVE',
            blockId: storageKey,
            before: buildFreeBoardBlockSnapshot(storageKey, originLeft, originTop, width, height),
            after: buildFreeBoardBlockSnapshot(storageKey, finalX, finalY, width, height),
            timestamp: Date.now()
          });
          session.syncControls();
        }
        canvasEl.setAttribute('data-last-dragged', storageKey);
      }
    };

    window.addEventListener('mousemove', onMove, { signal: session.abortController.signal });
    window.addEventListener('mouseup', onUp, { signal: session.abortController.signal });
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

function consumeJustDragged(cardEl: HTMLElement): boolean {
  if (cardEl.getAttribute('data-just-dragged') === 'true') {
    cardEl.removeAttribute('data-just-dragged');
    return true;
  }
  return false;
}

export function renderFreeBoardMonthGrid(
  grid: HTMLElement,
  ctx: CalendarAppContext,
  handlers: ViewRendererHandlers,
  manifest: SkinManifest
) {
  grid.classList.add('topology-free-board-host');
  grid.setAttribute('data-topology-type', 'free_board');
  syncWeekdaysBarVisibility('free_board');

  const session = mountTopologyCanvasHost(grid, {
    viewId: 'month',
    manifest,
    topology: 'free_board',
    enableHistoryControls: true
  });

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

    makeBoardCardDraggable(card, board, posKey, peerRectsFor(cardEls, card, 160, 110), session);

    card.addEventListener('click', (e) => {
      e.stopPropagation();
      if (consumeJustDragged(card)) return;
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
  session.host.getWorld().appendChild(board);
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

  const session = mountTopologyCanvasHost(columnsGrid, {
    viewId: 'week',
    manifest,
    topology: 'free_board',
    enableHistoryControls: true
  });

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
    card.setAttribute('data-free-board-card', 'true');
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

    makeBoardCardDraggable(card, board, posKey, peerRectsFor(cardEls, card, 180, 150), session);

    card.addEventListener('click', (e) => {
      e.stopPropagation();
      if (consumeJustDragged(card)) return;
      handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
      linearGridTogglePreview(ctx, { type: 'day', dateKey: dKey }, handlers, `day-${dKey}`, e, allowToggle);
    });

    cardEls.push(card);
    board.appendChild(card);
  });

  board.style.minHeight = '460px';
  session.host.getWorld().appendChild(board);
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

  const session = mountTopologyCanvasHost(colArea, {
    viewId: 'day',
    manifest,
    topology: 'free_board',
    enableHistoryControls: true
  });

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
    card.setAttribute('data-free-board-card', 'true');
    card.style.left = `${pos.x}px`;
    card.style.top = `${pos.y}px`;
    card.style.setProperty('--card-tilt', `${((idx % 5) - 2) * 1.2}deg`);
    const sliceDom = renderSliceDOM(slice, { showToggle: true, showPreview: false });
    card.appendChild(sliceDom);

    makeBoardCardDraggable(card, board, posKey, peerRectsFor(cardEls, card, 200, 110), session);

    card.addEventListener('click', (ev) => {
      ev.stopPropagation();
      if (consumeJustDragged(card)) return;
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
  session.host.getWorld().appendChild(board);
}
