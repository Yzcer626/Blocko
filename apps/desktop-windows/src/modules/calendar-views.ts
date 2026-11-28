import {
  generateMonthMatrix,
  generateYearData,
  layoutOverlappingTimeline,
  TimelineEventItem,
  ColumnAllocatedItem,
  renderSliceDOM,
  renderDayPreviewDOM,
  renderMonthPreviewDOM,
  renderEventPreviewDOM,
  PolarGeometryEngine,
  DayPreviewContext,
  MonthPreviewContext,
  type MonthMatrixCell,
  type YearMonthSummary
} from '@blocko/ui';
import type { EventSlice, SkinManifest, TopologyMode } from '@blocko/core';
import {
  CalendarEvent,
  getLunarDateInfo,
  getHolidayStatus,
  buildSlotSlices,
  TemporalEntity,
  calculateMagneticSnap,
  checkAABBCollision
} from '@blocko/core';
import {
  CalendarAppContext,
  CalendarViewType,
  ActivePreviewState,
  getEventsForDay,
  formatMinutesToTime,
  getCategoryColor,
  getWeekRange
} from './calendar-state';
import { saveStoredEvents } from './event-store';
import { getSkinById, defaultLightSkin } from '../adapters/builtin-skins';
import { resolveViewTopology } from './skin-settings';

export interface DesktopViewHandlers {
  onSelectDate: (dateKey: string, y: number, m: number, d: number) => void;
  onOpenCreateModal: (dateKey: string, minute?: number) => void;
  onOpenEditModal: (evt: CalendarEvent) => void;
  onRefreshView: () => void;
}

export function getActiveSkinManifest(ctx: CalendarAppContext): SkinManifest {
  if (ctx.activeSkinManifest) return ctx.activeSkinManifest;
  const skinId =
    ctx.activeSkinId ||
    (typeof localStorage !== 'undefined' ? localStorage.getItem('blocko_active_skin_id') : null) ||
    'default-light';
  return getSkinById(skinId)?.manifest || defaultLightSkin.manifest;
}

interface PendingClickState {
  targetKey: string;
  timestamp: number;
  timer: ReturnType<typeof setTimeout>;
  onSingleClick: () => void;
  onDoubleClick?: () => void;
}

let pendingClick: PendingClickState | null = null;
let lastDoubleClickedTimestamp = 0;
let openingAnimationTimer: ReturnType<typeof setTimeout> | null = null;
let closingAnimationTimer: ReturnType<typeof setTimeout> | null = null;
let lastPreviewAnchorEl: HTMLElement | null = null;

export function cancelPendingClick() {
  if (pendingClick) {
    clearTimeout(pendingClick.timer);
    pendingClick = null;
  }
}

function cancelOpeningAnimation() {
  if (openingAnimationTimer) {
    clearTimeout(openingAnimationTimer);
    openingAnimationTimer = null;
  }
}

export function cancelClosingAnimation() {
  if (closingAnimationTimer) {
    clearTimeout(closingAnimationTimer);
    closingAnimationTimer = null;
  }
}

function createSvgElement<T extends SVGElement = SVGElement>(tag: string): T {
  if (typeof document !== 'undefined' && typeof document.createElementNS === 'function') {
    return document.createElementNS('http://www.w3.org/2000/svg', tag) as T;
  }
  return document.createElement(tag) as unknown as T;
}

function toTemporalEntity(e: CalendarEvent): TemporalEntity {
  const catColor = getCategoryColor(e.category_id || 'work');
  const entity: TemporalEntity = {
    id: e.id,
    title: e.title,
    start_at: e.start_timestamp,
    end_at: e.end_timestamp,
    is_all_day: e.is_all_day,
    status: e.status === 'COMPLETED' ? 'completed' : e.status === 'CANCELLED' ? 'cancelled' : 'pending',
    priority: 0,
    color: catColor.border,
    tags: [e.category_id || 'work'],
    metadata: {
      rrule: e.rrule,
      reminders: e.reminders,
      notes: e.notes
    }
  };
  if (e.notes) entity.excerpt = e.notes;
  return entity;
}

function getPreviewSpec(manifest: SkinManifest, view: CalendarViewType, level: 'day' | 'month' | 'event') {
  const viewCfg = manifest?.views?.[view] as Record<string, any> | undefined;
  if (!viewCfg) return undefined;
  const previewRoot = viewCfg.preview as Record<string, any> | undefined;
  if (level === 'day') {
    return previewRoot?.day_preview ?? viewCfg.day_preview ?? previewRoot?.interactive_preview ?? previewRoot;
  }
  if (level === 'month') {
    return previewRoot?.month_preview ?? viewCfg.month_preview ?? previewRoot?.interactive_preview ?? previewRoot;
  }
  return previewRoot?.event_preview ?? viewCfg.event_preview ?? previewRoot?.interactive_preview ?? previewRoot;
}

function getToggleOnReclick(manifest: SkinManifest, view: CalendarViewType, level: 'day' | 'month' | 'event'): boolean {
  const viewCfg = manifest?.views?.[view] as Record<string, any> | undefined;
  const spec = getPreviewSpec(manifest, view, level);
  return (
    spec?.toggle_on_reclick ??
    spec?.interactive_preview?.toggle_on_reclick ??
    viewCfg?.preview?.interactive_preview?.toggle_on_reclick ??
    true
  );
}

function clearTargetPreviewAttributes() {
  if (typeof document === 'undefined') return;
  document.querySelectorAll('[data-slot-preview-active="true"]').forEach((el) => {
    el.setAttribute('data-slot-preview-active', 'false');
    el.removeAttribute('data-preview-active');
  });
  document.querySelectorAll('[data-month-preview-active="true"]').forEach((el) => {
    el.setAttribute('data-month-preview-active', 'false');
    el.removeAttribute('data-preview-active');
  });
  document.querySelectorAll('.part-inline-preview-mount').forEach((el) => {
    el.replaceChildren();
  });
}

function syncTargetPreviewAttributes(preview: NonNullable<ActivePreviewState>) {
  clearTargetPreviewAttributes();
  if (typeof document === 'undefined') return;
  if (preview.type === 'day') {
    document.querySelectorAll(`[data-slot-id="${preview.dateKey}"]`).forEach((el) => {
      el.setAttribute('data-slot-preview-active', 'true');
    });
  } else if (preview.type === 'month') {
    document.querySelectorAll(`[data-month="${preview.month}"]`).forEach((el) => {
      el.setAttribute('data-month-preview-active', 'true');
    });
  } else if (preview.type === 'event') {
    document.querySelectorAll(`[data-entity-id="${preview.eventId}"]`).forEach((el) => {
      el.setAttribute('data-preview-active', 'true');
    });
  }
}

function applyAnchorMetadata(
  previewHost: HTMLElement,
  manifest: SkinManifest,
  view: CalendarViewType,
  level: 'day' | 'month' | 'event',
  anchorEl?: HTMLElement | null
) {
  const cfg = getPreviewSpec(manifest, view, level);
  const anchorMode = cfg?.anchor_mode || 'viewport_dock';
  const placement = cfg?.placement || 'right';
  const offsetX =
    Array.isArray(cfg?.offset) && typeof cfg.offset[0] === 'number'
      ? cfg.offset[0]
      : typeof cfg?.offset?.x === 'number'
        ? cfg.offset.x
        : 0;
  const offsetY =
    Array.isArray(cfg?.offset) && typeof cfg.offset[1] === 'number'
      ? cfg.offset[1]
      : typeof cfg?.offset?.y === 'number'
        ? cfg.offset.y
        : 0;

  previewHost.setAttribute('data-anchor-mode', anchorMode);
  previewHost.setAttribute('data-anchor-placement', placement);

  if (anchorEl && typeof anchorEl.getBoundingClientRect === 'function') {
    const rect = anchorEl.getBoundingClientRect();
    previewHost.style.setProperty('--anchor-x', `${Math.round(rect.left + offsetX)}px`);
    previewHost.style.setProperty('--anchor-y', `${Math.round(rect.top + offsetY)}px`);
    previewHost.style.setProperty('--anchor-width', `${Math.round(rect.width)}px`);
    previewHost.style.setProperty('--anchor-height', `${Math.round(rect.height)}px`);
  }
}

export function updateActiveSelectionDOM(dateKey: string) {
  const monthGrid = document.getElementById('calendar-month-grid');
  if (monthGrid) {
    monthGrid.querySelectorAll('.calendar-cell, .blocko-slot').forEach((c: any) => {
      const slotId = typeof c.getAttribute === 'function' ? c.getAttribute('data-slot-id') : c.dataset?.slotId;
      c.classList.toggle('selected', slotId === dateKey);
    });
  }
  const weekHeaderBar = document.getElementById('week-header-bar');
  if (weekHeaderBar) {
    weekHeaderBar.querySelectorAll('.week-header-item').forEach((h: any) => {
      const dKey = typeof h.getAttribute === 'function' ? h.getAttribute('data-date-key') : h.dataset?.dateKey;
      h.classList.toggle('selected', dKey === dateKey);
    });
  }
}

export function updateActiveMonthSelectionDOM(month: number | null) {
  const container = document.getElementById('year-months-grid');
  if (!container) return;
  container.querySelectorAll('.year-month-card').forEach((c: any) => {
    const m = typeof c.getAttribute === 'function' ? c.getAttribute('data-month') : c.dataset?.month;
    c.classList.toggle('selected', month !== null && m === String(month));
  });
}

export function linearGridOpenPreview(
  ctx: CalendarAppContext,
  preview: NonNullable<ActivePreviewState>,
  handlers: DesktopViewHandlers
) {
  cancelPendingClick();
  cancelOpeningAnimation();
  cancelClosingAnimation();

  const manifest = getActiveSkinManifest(ctx);
  const cfg = getPreviewSpec(manifest, ctx.currentView, preview.type);
  if (cfg?.enabled === false) return;

  ctx.activePreview = preview;
  syncTargetPreviewAttributes(preview);

  if (preview.type === 'day') {
    ctx.selectedDateKey = preview.dateKey;
    const [y, m, d] = preview.dateKey.split('-').map(Number);
    if (y && m && d) {
      ctx.currentYear = y;
      ctx.currentMonth = m;
      ctx.currentDay = d;
    }
    updateActiveSelectionDOM(preview.dateKey);
  } else if (preview.type === 'month') {
    updateActiveMonthSelectionDOM(preview.month);
  }

  const teleport = cfg?.teleport ?? true;
  const mainEl = document.getElementById('blocko-main');
  const previewHost = document.getElementById('blocko-global-preview-host');

  if (teleport && mainEl && previewHost) {
    applyAnchorMetadata(previewHost, manifest, ctx.currentView, preview.type, lastPreviewAnchorEl);
    mainEl.setAttribute('data-preview-active', 'true');
    previewHost.setAttribute('data-preview-active', 'true');
    mainEl.setAttribute('data-preview-state', 'opening');
    previewHost.setAttribute('data-preview-state', 'opening');
    openingAnimationTimer = setTimeout(() => {
      if (ctx.activePreview && mainEl.getAttribute('data-preview-state') === 'opening') {
        mainEl.setAttribute('data-preview-state', 'active');
        previewHost.setAttribute('data-preview-state', 'active');
      }
      openingAnimationTimer = null;
    }, 16);
  }

  renderSidebarDetails(ctx, handlers);
}

export function linearGridRetractPreview(
  ctx: CalendarAppContext,
  handlers: DesktopViewHandlers,
  options?: { immediate?: boolean }
) {
  cancelPendingClick();
  cancelOpeningAnimation();

  const mainEl = document.getElementById('blocko-main');
  const previewHost = document.getElementById('blocko-global-preview-host');

  if (ctx.activePreview?.type === 'month') {
    updateActiveMonthSelectionDOM(null);
  }
  clearTargetPreviewAttributes();
  lastPreviewAnchorEl = null;

  if (options?.immediate || !mainEl || !previewHost || !ctx.activePreview) {
    cancelClosingAnimation();
    ctx.activePreview = null;
    if (mainEl && previewHost) {
      mainEl.setAttribute('data-preview-active', 'false');
      previewHost.setAttribute('data-preview-active', 'false');
      mainEl.setAttribute('data-preview-state', 'closed');
      previewHost.setAttribute('data-preview-state', 'closed');
      previewHost.removeAttribute('data-preview-level');
      previewHost.removeAttribute('data-anchor-mode');
      previewHost.replaceChildren();
    }
    handlers.onRefreshView();
    return;
  }

  if (mainEl.getAttribute('data-preview-state') === 'closing') {
    return;
  }

  cancelClosingAnimation();
  mainEl.setAttribute('data-preview-state', 'closing');
  previewHost.setAttribute('data-preview-state', 'closing');

  closingAnimationTimer = setTimeout(() => {
    ctx.activePreview = null;
    mainEl.setAttribute('data-preview-active', 'false');
    previewHost.setAttribute('data-preview-active', 'false');
    mainEl.setAttribute('data-preview-state', 'closed');
    previewHost.setAttribute('data-preview-state', 'closed');
    previewHost.removeAttribute('data-preview-level');
    previewHost.removeAttribute('data-anchor-mode');
    previewHost.replaceChildren();
    closingAnimationTimer = null;
    handlers.onRefreshView();
  }, 210);
}

export function linearGridTogglePreview(
  ctx: CalendarAppContext,
  preview: NonNullable<ActivePreviewState>,
  handlers: DesktopViewHandlers,
  targetKey: string,
  e?: MouseEvent,
  allowToggle = true,
  onOpen?: () => void,
  onDoubleClick?: () => void
) {
  const now = Date.now();
  const anchorCandidate = (e?.currentTarget as HTMLElement | null) || null;
  if (anchorCandidate) {
    lastPreviewAnchorEl = anchorCandidate;
  }

  if (pendingClick && pendingClick.targetKey === targetKey && now - pendingClick.timestamp <= 150) {
    const onDbl = pendingClick.onDoubleClick || onDoubleClick;
    clearTimeout(pendingClick.timer);
    pendingClick = null;
    lastDoubleClickedTimestamp = now;
    if (onDbl) {
      onDbl();
    }
    return;
  }

  cancelPendingClick();

  const manifest = getActiveSkinManifest(ctx);
  const viewJump = (manifest?.views?.[ctx.currentView] as Record<string, any> | undefined)?.navigation_jump;
  const effectiveAllowToggle = getToggleOnReclick(manifest, ctx.currentView, preview.type) && allowToggle;

  const executeSingleClick = () => {
    pendingClick = null;
    if (viewJump?.enabled !== false && (viewJump?.trigger === 'click' || viewJump?.trigger === 'single_click') && onDoubleClick) {
      onDoubleClick();
      return;
    }

    const isCurrentActive =
      (preview.type === 'day' && ctx.activePreview?.type === 'day' && ctx.activePreview.dateKey === preview.dateKey) ||
      (preview.type === 'month' && ctx.activePreview?.type === 'month' && ctx.activePreview.year === preview.year && ctx.activePreview.month === preview.month) ||
      (preview.type === 'event' && ctx.activePreview?.type === 'event' && ctx.activePreview.eventId === preview.eventId);

    const mainEl = document.getElementById('blocko-main');
    const isClosing = mainEl?.getAttribute('data-preview-state') === 'closing';

    if (isCurrentActive && !isClosing && effectiveAllowToggle) {
      linearGridRetractPreview(ctx, handlers);
    } else {
      onOpen?.();
      linearGridOpenPreview(ctx, preview, handlers);
    }
  };

  if (!onDoubleClick) {
    executeSingleClick();
    return;
  }

  const timer = setTimeout(() => {
    executeSingleClick();
  }, 150);

  pendingClick = {
    targetKey,
    timestamp: now,
    timer,
    onSingleClick: executeSingleClick,
    onDoubleClick
  };
}

export function linearGridJumpView(
  ctx: CalendarAppContext,
  targetView: CalendarViewType,
  handlers: DesktopViewHandlers
) {
  cancelPendingClick();
  cancelOpeningAnimation();
  cancelClosingAnimation();
  linearGridRetractPreview(ctx, handlers, { immediate: true });
  ctx.currentView = targetView;
  handlers.onRefreshView();
}

function getNavigationJumpTarget(
  manifest: SkinManifest,
  currentView: CalendarViewType,
  fallback: CalendarViewType
): CalendarViewType | null {
  const jumpConfig = (manifest?.views?.[currentView] as Record<string, any> | undefined)?.navigation_jump;
  if (jumpConfig?.enabled === false || jumpConfig?.trigger === 'none') {
    return null;
  }
  const tv = jumpConfig?.target_view;
  if (tv === 'year' || tv === 'month' || tv === 'week' || tv === 'day') {
    return tv;
  }
  return fallback;
}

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

function renderRadialMonthGrid(
  grid: HTMLElement,
  ctx: CalendarAppContext,
  handlers: DesktopViewHandlers,
  manifest: SkinManifest
) {
  grid.classList.add('topology-radial-host');
  grid.setAttribute('data-topology-type', 'radial_ring');

  const size = Math.min(Math.max(400, (grid.clientWidth || 600) - 48), 540);
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.41;
  const innerRadius = size * 0.21;

  const dial = document.createElement('div');
  dial.className = 'astrolabe-dial-container astrolabe-desktop-dial';
  dial.style.width = `${size}px`;
  dial.style.height = `${size}px`;

  const svg = createSvgElement('svg');
  svg.setAttribute('class', 'astrolabe-celestial-canvas');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);

  const ring = createSvgElement('circle');
  ring.setAttribute('cx', String(cx));
  ring.setAttribute('cy', String(cy));
  ring.setAttribute('r', String(radius));
  ring.setAttribute('fill', 'none');
  ring.setAttribute('stroke', 'var(--accent, #818cf8)');
  ring.setAttribute('stroke-opacity', '0.35');
  ring.setAttribute('stroke-width', '1.5');
  svg.appendChild(ring);
  dial.appendChild(svg);

  const hub = document.createElement('div');
  hub.className = 'astrolabe-center-hub';
  hub.style.width = `${innerRadius * 1.55}px`;
  hub.style.height = `${innerRadius * 1.55}px`;
  hub.style.left = `${cx}px`;
  hub.style.top = `${cy}px`;
  const hubTitle = document.createElement('div');
  hubTitle.className = 'astrolabe-center-title';
  hubTitle.textContent = `${ctx.currentYear} · ${ctx.currentMonth}月`;
  hub.appendChild(hubTitle);
  dial.appendChild(hub);

  const totalDays = new Date(ctx.currentYear, ctx.currentMonth, 0).getDate();
  const allowToggle = getToggleOnReclick(manifest, 'month', 'day');

  for (let day = 1; day <= totalDays; day++) {
    const angle = PolarGeometryEngine.monthDayToAngle(day, totalDays);
    const pos = PolarGeometryEngine.polarToCartesian(cx, cy, radius, angle);
    const dateKey = `${ctx.currentYear}-${String(ctx.currentMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dayEvts = getEventsForDay(ctx.events, dateKey);

    if (dayEvts.length > 0) {
      const arc = createSvgElement('path');
      arc.setAttribute('d', PolarGeometryEngine.describeArc(cx, cy, radius - 22, angle - 4, angle + 4));
      arc.setAttribute('stroke', 'var(--accent, #38bdf8)');
      arc.setAttribute('stroke-width', String(Math.min(7, 2 + dayEvts.length * 1.5)));
      arc.setAttribute('fill', 'none');
      svg.appendChild(arc);
    }

    const node = document.createElement('div');
    node.className = `astrolabe-node blocko-slot ${dateKey === ctx.selectedDateKey ? 'selected' : ''}`;
    node.setAttribute('data-slot-id', dateKey);
    node.style.left = `${pos.x}px`;
    node.style.top = `${pos.y}px`;
    const span = document.createElement('span');
    span.className = 'astrolabe-node-day cell-day';
    span.textContent = String(day);
    node.appendChild(span);

    node.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onSelectDate(dateKey, ctx.currentYear, ctx.currentMonth, day);
      updateActiveSelectionDOM(dateKey);
      linearGridTogglePreview(
        ctx,
        { type: 'day', dateKey },
        handlers,
        `day-${dateKey}`,
        e,
        allowToggle,
        undefined,
        () => {
          const targetView = getNavigationJumpTarget(manifest, 'month', 'day');
          if (!targetView) return;
          ctx.selectedDateKey = dateKey;
          ctx.currentDay = day;
          linearGridJumpView(ctx, targetView, handlers);
        }
      );
    });

    dial.appendChild(node);
  }

  grid.appendChild(dial);
}

function renderFreeBoardMonthGrid(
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
      const slice: EventSlice = {
        slice_id: `${evt.id}_slice`,
        entity: toTemporalEntity(evt),
        phase: 'single',
        is_main: true,
        tense: 'now',
        progress: '1/1',
        geometry: {
          start_ratio: 0,
          duration_ratio: 1,
          lane_index: 0,
          lane_total: 1,
          time_text: ''
        }
      };
      list.appendChild(renderSliceDOM(slice, { showToggle: false, showPreview: false }));
    });
    card.appendChild(list);

    makeBoardCardDraggable(card, board, posKey, () =>
      cardEls.filter((o) => o !== card).map((o) => ({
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

export function renderMonthView(ctx: CalendarAppContext, handlers: DesktopViewHandlers) {
  const grid = document.getElementById('calendar-month-grid');
  if (!grid) return;
  grid.replaceChildren();
  grid.classList.remove('topology-radial-host', 'topology-free-board-host');

  const manifest = getActiveSkinManifest(ctx);
  const topology: TopologyMode = resolveViewTopology(manifest, 'month');
  grid.setAttribute('data-topology-type', topology);

  if (topology === 'radial_ring') {
    renderRadialMonthGrid(grid, ctx, handlers, manifest);
    return;
  }
  if (topology === 'free_board') {
    renderFreeBoardMonthGrid(grid, ctx, handlers, manifest);
    return;
  }

  const cells = generateMonthMatrix(ctx.currentYear, ctx.currentMonth, true);
  const rowCount = Math.ceil(cells.length / 7);
  grid.style.setProperty('--month-rows', String(rowCount));
  const allowToggle = getToggleOnReclick(manifest, 'month', 'day');

  cells.forEach((cell: MonthMatrixCell) => {
    const cellEl = document.createElement('div');
    const isSelected = cell.dateKey === ctx.selectedDateKey;
    const dayEvts = getEventsForDay(ctx.events, cell.dateKey);
    const [cy, cm, cd] = cell.dateKey.split('-').map(Number);
    const slotStart = new Date(cy!, cm! - 1, cd!, 0, 0, 0).getTime();
    const slotEnd = new Date(cy!, cm! - 1, cd!, 23, 59, 59, 999).getTime();
    const slotCtx = buildSlotSlices(cell.dateKey, slotStart, slotEnd, dayEvts.map(toTemporalEntity));

    cellEl.className = `calendar-cell blocko-slot ${!cell.isCurrentMonth ? 'other-month' : ''} ${cell.isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;
    cellEl.setAttribute('data-slot-id', cell.dateKey);
    cellEl.setAttribute('data-is-today', String(cell.isToday));
    cellEl.setAttribute('data-has-urgent', String(slotCtx.summary.has_urgent));
    if (ctx.activePreview?.type === 'day' && ctx.activePreview.dateKey === cell.dateKey) {
      cellEl.setAttribute('data-slot-preview-active', 'true');
    }
    cellEl.style.setProperty('--slot-count-load', String(slotCtx.summary.count_load));
    cellEl.style.setProperty('--slot-time-load', String(slotCtx.summary.time_load));

    const headerEl = document.createElement('div');
    headerEl.className = 'cell-header';
    const daySpan = document.createElement('span');
    daySpan.className = 'cell-day';
    daySpan.textContent = String(cell.day);
    headerEl.appendChild(daySpan);

    if (cell.holiday) {
      const badge = document.createElement('span');
      badge.className = `cell-badge ${cell.holiday.isWork ? 'work' : 'rest'}`;
      badge.textContent = cell.holiday.isWork ? '班' : '休';
      headerEl.appendChild(badge);
    }

    const sliceContainer = document.createElement('div');
    sliceContainer.className = 'blocko-slice-container cell-events-indicator';
    if (slotCtx.events.length > 0) {
      if (slotCtx.events.length <= 2) {
        slotCtx.events.forEach((slice) => {
          sliceContainer.appendChild(renderSliceDOM(slice, { showToggle: false, showPreview: false }));
        });
      } else {
        sliceContainer.appendChild(renderSliceDOM(slotCtx.events[0]!, { showToggle: false, showPreview: false }));
        const moreEl = document.createElement('div');
        moreEl.className = 'month-event-more';
        moreEl.textContent = `+${slotCtx.events.length - 1}项`;
        sliceContainer.appendChild(moreEl);
      }
    }

    const lunarEl = document.createElement('div');
    lunarEl.className = `cell-lunar ${cell.lunar.solarTerm ? 'solar-term' : ''}`;
    lunarEl.textContent = cell.displayLunarText;

    const inlineMount = document.createElement('div');
    inlineMount.className = 'part-inline-preview-mount';

    cellEl.appendChild(headerEl);
    cellEl.appendChild(sliceContainer);
    cellEl.appendChild(lunarEl);
    cellEl.appendChild(inlineMount);

    cellEl.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const sliceEl = target.closest('.blocko-slice');
      if (sliceEl) {
        const entityId = sliceEl.getAttribute('data-entity-id');
        if (entityId) {
          e.stopPropagation();
          handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
          updateActiveSelectionDOM(cell.dateKey);
          linearGridTogglePreview(
            ctx,
            { type: 'event', eventId: entityId },
            handlers,
            `event-${entityId}`,
            e,
            allowToggle,
            undefined,
            () => {
              const raw = ctx.events.find((x) => x.id === entityId);
              if (raw) handlers.onOpenEditModal(raw);
            }
          );
          return;
        }
      }

      handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
      updateActiveSelectionDOM(cell.dateKey);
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
          ctx.currentYear = cell.year;
          ctx.currentMonth = cell.month;
          ctx.currentDay = cell.day;
          linearGridJumpView(ctx, targetView, handlers);
        }
      );
    });

    cellEl.addEventListener('dblclick', (e) => {
      if (Date.now() - lastDoubleClickedTimestamp < 350) return;
      cancelPendingClick();
      const target = e.target as HTMLElement;
      const sliceEl = target.closest('.blocko-slice');
      if (sliceEl) {
        const entityId = sliceEl.getAttribute('data-entity-id');
        const raw = ctx.events.find((x) => x.id === entityId);
        if (raw) handlers.onOpenEditModal(raw);
        return;
      }
      const targetView = getNavigationJumpTarget(manifest, 'month', 'day');
      if (!targetView) return;
      ctx.selectedDateKey = cell.dateKey;
      ctx.currentYear = cell.year;
      ctx.currentMonth = cell.month;
      ctx.currentDay = cell.day;
      linearGridJumpView(ctx, targetView, handlers);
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
  headerBar.replaceChildren();
  hoursCol.replaceChildren();
  columnsGrid.replaceChildren();
  columnsGrid.classList.remove('topology-radial-host', 'topology-free-board-host');

  const manifest = getActiveSkinManifest(ctx);
  const topology = resolveViewTopology(manifest, 'week');
  columnsGrid.setAttribute('data-topology-type', topology);

  if (topology === 'radial_ring') {
    hoursCol.style.display = 'none';
    renderRadialMonthGrid(columnsGrid, ctx, handlers, manifest);
    return;
  }

  hoursCol.style.display = '';
  const cornerSpacer = document.createElement('div');
  cornerSpacer.style.width = '56px';
  headerBar.appendChild(cornerSpacer);

  for (let h = 0; h < 24; h++) {
    const hLabel = document.createElement('div');
    hLabel.className = 'timeline-hour-label';
    hLabel.textContent = `${String(h).padStart(2, '0')}:00`;
    hoursCol.appendChild(hLabel);
  }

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
  const allowToggle = getToggleOnReclick(manifest, 'week', 'event');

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
    hItem.setAttribute('data-date-key', dKey);
    hItem.style.flex = targetFlex;
    hItem.style.width = isExpanded ? `${Math.max(1, maxCols) * 110}px` : '90px';
    hItem.style.minWidth = targetMinWidth;
    hItem.style.maxWidth = 'none';

    const wName = document.createElement('span');
    wName.textContent = weekDayNames[idx] || '';
    const wDay = document.createElement('span');
    wDay.className = 'week-header-day';
    wDay.textContent = String(dateObj.getDate());
    hItem.appendChild(wName);
    hItem.appendChild(wDay);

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

      const slice: EventSlice = {
        slice_id: item.id,
        entity: evtRaw
          ? toTemporalEntity(evtRaw)
          : {
              id: item.id,
              title: item.title,
              start_at: Date.now(),
              end_at: Date.now() + 1800000,
              is_all_day: false,
              status: 'pending',
              color: catColor.border
            },
        phase: 'single',
        is_main: true,
        tense: 'now',
        progress: '1/1',
        geometry: {
          start_ratio: 0,
          duration_ratio: 1,
          lane_index: item.columnIndex,
          lane_total: item.totalColumns,
          time_text: `${sStr} - ${eStr}`
        }
      };

      const evtBlock = isCompressed
        ? document.createElement('div')
        : renderSliceDOM(slice, { showToggle: false, showPreview: false });

      evtBlock.className = `timeline-event-block blocko-slice ${isCompressed ? 'compressed' : ''}`;
      evtBlock.setAttribute('data-entity-id', item.id);
      evtBlock.style.top = `${top}px`;
      evtBlock.style.height = `${height}px`;
      evtBlock.style.left = `${leftPercent}%`;
      evtBlock.style.width = `calc(${widthPercent}% - 2px)`;
      evtBlock.style.borderLeftColor = catColor.border;
      evtBlock.style.background = catColor.bg;
      evtBlock.title = `${item.title} (${sStr} - ${eStr})`;

      const timeEl = evtBlock.querySelector('.part-time') as HTMLElement | null;
      if (timeEl) timeEl.style.display = 'block';

      evtBlock.addEventListener('click', (e) => {
        e.stopPropagation();
        if (isCompressed) {
          ctx.expandedWeekDayKey = dKey;
          ctx.selectedDateKey = dKey;
          handlers.onRefreshView();
        } else {
          linearGridTogglePreview(
            ctx,
            { type: 'event', eventId: item.id },
            handlers,
            `event-${item.id}`,
            e,
            allowToggle,
            undefined,
            () => {
              if (evtRaw) handlers.onOpenEditModal(evtRaw);
            }
          );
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
      window.addEventListener(
        'resize',
        () => {
          const sc = document.getElementById('week-timeline-scroll');
          const hb = document.getElementById('week-header-bar');
          if (sc && hb) {
            const sw = sc.offsetWidth - sc.clientWidth;
            hb.style.paddingRight = `${sw}px`;
          }
        },
        { passive: true }
      );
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
  headerBar.replaceChildren();
  hoursCol.replaceChildren();
  colArea.replaceChildren();
  colArea.classList.remove('topology-radial-host', 'topology-free-board-host');

  const [y, m, d] = ctx.selectedDateKey.split('-').map(Number);
  const targetDate = new Date(y!, m! - 1, d!);
  const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const lunarInfo = getLunarDateInfo(y!, m!, d!);

  const infoWrap = document.createElement('div');
  infoWrap.className = 'day-header-info';
  const titleSpan = document.createElement('span');
  titleSpan.className = 'day-header-title';
  titleSpan.textContent = `${ctx.selectedDateKey} · ${dayNames[targetDate.getDay()] || ''}`;
  const subSpan = document.createElement('span');
  subSpan.className = 'day-header-sub';
  subSpan.textContent = `农历 ${lunarInfo.lunarMonthChinese}${lunarInfo.lunarDayChinese}${lunarInfo.solarTerm ? ` · ${lunarInfo.solarTerm}` : ''}`;
  infoWrap.appendChild(titleSpan);
  infoWrap.appendChild(subSpan);

  const quickAddBtn = document.createElement('button');
  quickAddBtn.className = 'btn btn-primary';
  quickAddBtn.id = 'btn-day-add-quick';
  quickAddBtn.textContent = '+ 添加日程';
  quickAddBtn.addEventListener('click', () => {
    handlers.onOpenCreateModal(ctx.selectedDateKey);
  });

  headerBar.appendChild(infoWrap);
  headerBar.appendChild(quickAddBtn);

  const manifest = getActiveSkinManifest(ctx);
  const topology = resolveViewTopology(manifest, 'day');
  colArea.setAttribute('data-topology-type', topology);

  hoursCol.style.display = '';
  for (let h = 0; h < 24; h++) {
    const hLabel = document.createElement('div');
    hLabel.className = 'timeline-hour-label';
    hLabel.textContent = `${String(h).padStart(2, '0')}:00`;
    hoursCol.appendChild(hLabel);

    const slot = document.createElement('div');
    slot.className = 'timeline-hour-slot';
    colArea.appendChild(slot);
  }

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
  const allowToggle = getToggleOnReclick(manifest, 'day', 'event');

  allocated.forEach((item) => {
    const evtRaw = dayEvts.find((x) => x.id === item.id);
    const top = TIMELINE_PAD_TOP + item.startMinute;
    const height = Math.max(24, item.endMinute - item.startMinute);
    const widthPercent = 100 / item.totalColumns;
    const leftPercent = item.columnIndex * widthPercent;

    const catColor = getCategoryColor(evtRaw?.category_id || 'work');
    const sStr = formatMinutesToTime(item.startMinute);
    const eStr = formatMinutesToTime(item.endMinute);

    const slice: EventSlice = {
      slice_id: item.id,
      entity: evtRaw
        ? toTemporalEntity(evtRaw)
        : {
            id: item.id,
            title: item.title,
            start_at: Date.now(),
            end_at: Date.now() + 1800000,
            is_all_day: false,
            status: 'pending',
            color: catColor.border
          },
      phase: 'single',
      is_main: true,
      tense: 'now',
      progress: '1/1',
      geometry: {
        start_ratio: 0,
        duration_ratio: 1,
        lane_index: item.columnIndex,
        lane_total: item.totalColumns,
        time_text: `${sStr} - ${eStr}${evtRaw?.notes ? ` · ${evtRaw.notes}` : ''}`
      }
    };

    const evtBlock = renderSliceDOM(slice, { showToggle: false, showPreview: false });
    evtBlock.className = 'timeline-event-block blocko-slice';
    evtBlock.style.top = `${top}px`;
    evtBlock.style.height = `${height}px`;
    evtBlock.style.left = `${leftPercent}%`;
    evtBlock.style.width = `calc(${widthPercent}% - 4px)`;
    evtBlock.style.borderLeftColor = catColor.border;
    evtBlock.style.background = catColor.bg;

    const timeEl = evtBlock.querySelector('.part-time') as HTMLElement | null;
    if (timeEl) timeEl.style.display = 'block';

    evtBlock.addEventListener('click', (e) => {
      e.stopPropagation();
      linearGridTogglePreview(
        ctx,
        { type: 'event', eventId: item.id },
        handlers,
        `event-${item.id}`,
        e,
        allowToggle,
        undefined,
        () => {
          if (evtRaw) handlers.onOpenEditModal(evtRaw);
        }
      );
    });

    evtBlock.addEventListener('dblclick', (e) => {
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
      if (Date.now() - lastDoubleClickedTimestamp < 350) return;
      cancelPendingClick();
      const targetView = getNavigationJumpTarget(manifest, 'year', 'month');
      if (!targetView) return;
      ctx.currentMonth = monthData.month;
      linearGridJumpView(ctx, targetView, handlers);
    });

    container.appendChild(card);
  });
}

export function renderSidebarDetails(ctx: CalendarAppContext, handlers: DesktopViewHandlers) {
  const mainEl = document.getElementById('blocko-main');
  const previewHost = document.getElementById('blocko-global-preview-host');
  if (!mainEl || !previewHost) return;

  if (!ctx.activePreview) {
    if (mainEl.getAttribute('data-preview-state') !== 'closing') {
      mainEl.setAttribute('data-preview-active', 'false');
      previewHost.setAttribute('data-preview-active', 'false');
      mainEl.setAttribute('data-preview-state', 'closed');
      previewHost.setAttribute('data-preview-state', 'closed');
      previewHost.removeAttribute('data-preview-level');
      previewHost.replaceChildren();
    }
    return;
  }

  if (mainEl.getAttribute('data-preview-state') === 'closing') {
    return;
  }

  const manifest = getActiveSkinManifest(ctx);

  if (ctx.activePreview.type === 'day') {
    previewHost.setAttribute('data-preview-level', 'day');
    applyAnchorMetadata(previewHost, manifest, ctx.currentView, 'day', lastPreviewAnchorEl);
    const [y, m, d] = ctx.activePreview.dateKey.split('-').map(Number);
    if (!y || !m || !d) return;

    const lunar = getLunarDateInfo(y, m, d);
    const holiday = getHolidayStatus(y, m, d);
    const dayEvts = getEventsForDay(ctx.events, ctx.activePreview.dateKey);
    const slotStart = new Date(y, m - 1, d, 0, 0, 0).getTime();
    const slotEnd = new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
    const slotCtx = buildSlotSlices(ctx.activePreview.dateKey, slotStart, slotEnd, dayEvts.map(toTemporalEntity));

    const holidayDesc = holiday ? `${holiday.name} (${holiday.isWork ? '需调休补班' : '法定公休放假'})` : undefined;
    const dayCtx: DayPreviewContext = {
      slotId: ctx.activePreview.dateKey,
      dateKey: ctx.activePreview.dateKey,
      lunarText: `${lunar.lunarMonthChinese}${lunar.lunarDayChinese}`,
      ganZhiYear: `${lunar.yearGanZhi}年`,
      shengXiao: lunar.yearShengXiao,
      solarTerm: lunar.solarTerm || undefined,
      holidayText: holidayDesc,
      isWorkAdjust: holiday?.isWork,
      events: slotCtx.events
    };

    const dayDom = renderDayPreviewDOM(dayCtx, {
      onClose: () => {
        linearGridRetractPreview(ctx, handlers);
      },
      onOpenEdit: (slice) => {
        const raw = ctx.events.find((x) => x.id === slice.entity.id);
        if (raw) handlers.onOpenEditModal(raw);
      }
    });

    mainEl.setAttribute('data-preview-active', 'true');
    previewHost.setAttribute('data-preview-active', 'true');
    if (mainEl.getAttribute('data-preview-state') !== 'opening') {
      mainEl.setAttribute('data-preview-state', 'active');
      previewHost.setAttribute('data-preview-state', 'active');
    }
    previewHost.replaceChildren(dayDom);
  } else if (ctx.activePreview.type === 'month') {
    previewHost.setAttribute('data-preview-level', 'month');
    applyAnchorMetadata(previewHost, manifest, ctx.currentView, 'month', lastPreviewAnchorEl);
    const { year, month } = ctx.activePreview;
    const monthId = `${year}-${String(month).padStart(2, '0')}`;
    const startOfMonth = new Date(year, month - 1, 1).getTime();
    const endOfMonth = new Date(year, month, 0, 23, 59, 59, 999).getTime();

    const monthEvents = ctx.events.filter(
      (e) =>
        (e.start_timestamp >= startOfMonth && e.start_timestamp <= endOfMonth) ||
        (e.end_timestamp >= startOfMonth && e.end_timestamp <= endOfMonth) ||
        (e.start_timestamp < startOfMonth && e.end_timestamp > endOfMonth)
    );

    const completedCount = monthEvents.filter((e) => e.status === 'COMPLETED').length;
    const slices: EventSlice[] = monthEvents.map((e) => {
      const sDate = new Date(e.start_timestamp);
      const eDate = new Date(e.end_timestamp);
      const timeStr = e.is_all_day
        ? `${sDate.getDate()}日 全天`
        : `${sDate.getDate()}日 ${String(sDate.getHours()).padStart(2, '0')}:${String(sDate.getMinutes()).padStart(2, '0')} - ${String(eDate.getHours()).padStart(2, '0')}:${String(eDate.getMinutes()).padStart(2, '0')}`;

      return {
        slice_id: `${e.id}_slice`,
        entity: toTemporalEntity(e),
        phase: 'single',
        is_main: true,
        tense: 'now',
        progress: '1/1',
        geometry: {
          start_ratio: 0,
          duration_ratio: 1,
          lane_index: 0,
          lane_total: 1,
          time_text: timeStr
        }
      };
    });

    const monthCtx: MonthPreviewContext = {
      monthId,
      year,
      month,
      totalEvents: monthEvents.length,
      completedEvents: completedCount,
      events: slices
    };

    const monthDom = renderMonthPreviewDOM(monthCtx, {
      onClose: () => {
        linearGridRetractPreview(ctx, handlers);
      },
      onOpenEdit: (slice) => {
        const raw = ctx.events.find((x) => x.id === slice.entity.id);
        if (raw) handlers.onOpenEditModal(raw);
      }
    });

    mainEl.setAttribute('data-preview-active', 'true');
    previewHost.setAttribute('data-preview-active', 'true');
    if (mainEl.getAttribute('data-preview-state') !== 'opening') {
      mainEl.setAttribute('data-preview-state', 'active');
      previewHost.setAttribute('data-preview-state', 'active');
    }
    previewHost.replaceChildren(monthDom);
  } else if (ctx.activePreview.type === 'event') {
    previewHost.setAttribute('data-preview-level', 'event');
    applyAnchorMetadata(previewHost, manifest, ctx.currentView, 'event', lastPreviewAnchorEl);
    const targetEvt = ctx.events.find((x) => x.id === (ctx.activePreview as { type: 'event'; eventId: string }).eventId);
    if (!targetEvt) {
      ctx.activePreview = null;
      renderSidebarDetails(ctx, handlers);
      return;
    }

    const sDate = new Date(targetEvt.start_timestamp);
    const eDate = new Date(targetEvt.end_timestamp);
    const timeStr = targetEvt.is_all_day
      ? `${sDate.getFullYear()}-${String(sDate.getMonth() + 1).padStart(2, '0')}-${String(sDate.getDate()).padStart(2, '0')} 全天`
      : `${sDate.getFullYear()}-${String(sDate.getMonth() + 1).padStart(2, '0')}-${String(sDate.getDate()).padStart(2, '0')} ${String(sDate.getHours()).padStart(2, '0')}:${String(sDate.getMinutes()).padStart(2, '0')} - ${String(eDate.getHours()).padStart(2, '0')}:${String(eDate.getMinutes()).padStart(2, '0')}`;

    const slice: EventSlice = {
      slice_id: `${targetEvt.id}_slice`,
      entity: toTemporalEntity(targetEvt),
      phase: 'single',
      is_main: true,
      tense: 'now',
      progress: '1/1',
      geometry: {
        start_ratio: 0,
        duration_ratio: 1,
        lane_index: 0,
        lane_total: 1,
        time_text: timeStr
      }
    };

    const eventDom = renderEventPreviewDOM(slice, {
      onClose: () => {
        linearGridRetractPreview(ctx, handlers);
      },
      onOpenEdit: () => {
        handlers.onOpenEditModal(targetEvt);
      },
      onToggleStatus: () => {
        targetEvt.status = targetEvt.status === 'COMPLETED' ? 'CONFIRMED' : 'COMPLETED';
        saveStoredEvents(ctx.events);
        handlers.onRefreshView();
      },
      onDelete: () => {
        ctx.events = ctx.events.filter((x) => x.id !== targetEvt.id);
        saveStoredEvents(ctx.events);
        linearGridRetractPreview(ctx, handlers);
      }
    });

    mainEl.setAttribute('data-preview-active', 'true');
    previewHost.setAttribute('data-preview-active', 'true');
    if (mainEl.getAttribute('data-preview-state') !== 'opening') {
      mainEl.setAttribute('data-preview-state', 'active');
      previewHost.setAttribute('data-preview-state', 'active');
    }
    previewHost.replaceChildren(eventDom);
  }
}
