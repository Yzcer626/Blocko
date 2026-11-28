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
  MonthPreviewContext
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

export function cancelPendingPreviewRetract() {
  cancelPendingClick();
}

export function cancelOpeningAnimation() {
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

/**
 * DOM Selection Outline Updaters
 * Ensures the focus/selection ring ("光框指引") is immediately updated with 0ms delay on click
 */
export function updateActiveSelectionDOM(dateKey: string) {
  const monthGrid = document.getElementById('calendar-month-grid');
  if (monthGrid) {
    const cells = monthGrid.querySelectorAll('.calendar-cell');
    cells.forEach((c: any) => {
      const slotId = typeof c.getAttribute === 'function' ? c.getAttribute('data-slot-id') : (c.attributes?.['data-slot-id'] || c.dataset?.slotId);
      if (slotId === dateKey) {
        c.classList.add('selected');
      } else {
        c.classList.remove('selected');
      }
    });
    const slots = monthGrid.querySelectorAll('.blocko-slot');
    slots.forEach((c: any) => {
      const slotId = typeof c.getAttribute === 'function' ? c.getAttribute('data-slot-id') : (c.attributes?.['data-slot-id'] || c.dataset?.slotId);
      if (slotId === dateKey) {
        c.classList.add('selected');
      } else {
        c.classList.remove('selected');
      }
    });
  }

  const weekHeaderBar = document.getElementById('week-header-bar');
  if (weekHeaderBar) {
    const headers = weekHeaderBar.querySelectorAll('.week-header-item');
    headers.forEach((h: any) => {
      const dKey = typeof h.getAttribute === 'function' ? h.getAttribute('data-date-key') : (h.attributes?.['data-date-key'] || h.dataset?.dateKey);
      if (dKey === dateKey) {
        h.classList.add('selected');
      } else {
        h.classList.remove('selected');
      }
    });
  }
}

export function updateActiveMonthSelectionDOM(month: number | null) {
  const container = document.getElementById('year-months-grid');
  if (!container) return;
  const cards = container.querySelectorAll('.year-month-card');
  cards.forEach((c: any) => {
    const m = typeof c.getAttribute === 'function' ? c.getAttribute('data-month') : (c.attributes?.['data-month'] || c.dataset?.month);
    if (month !== null && m === String(month)) {
      c.classList.add('selected');
    } else {
      c.classList.remove('selected');
    }
  });
}

export function linearGridOpenPreview(
  ctx: CalendarAppContext,
  preview: NonNullable<ActivePreviewState>,
  handlers: ViewRendererHandlers
) {
  cancelPendingPreviewRetract();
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
  handlers: ViewRendererHandlers,
  options?: { immediate?: boolean }
) {
  cancelPendingPreviewRetract();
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
  handlers: ViewRendererHandlers,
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
      cancelPendingPreviewRetract();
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
  handlers: ViewRendererHandlers
) {
  cancelPendingClick();
  cancelOpeningAnimation();
  cancelClosingAnimation();
  linearGridRetractPreview(ctx, handlers, { immediate: true });
  ctx.currentView = targetView;
  handlers.onRefreshView();
}

export interface ViewRendererHandlers {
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
    const sStr = `${startD.getMonth() + 1}/${startD.getDate()}`;
    const eStr = `${endD.getMonth() + 1}/${endD.getDate()}`;
    label.textContent = `${ctx.currentYear}年 ${sStr} - ${eStr}`;
  } else if (ctx.currentView === 'day') {
    label.textContent = `${ctx.currentYear}年${ctx.currentMonth}月${ctx.currentDay}日`;
  }
}

function getNavigationJumpTarget(manifest: SkinManifest, currentView: CalendarViewType, fallback: CalendarViewType): CalendarViewType | null {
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

function renderRadialMonthGrid(
  grid: HTMLElement,
  ctx: CalendarAppContext,
  handlers: ViewRendererHandlers,
  manifest: SkinManifest
) {
  grid.classList.add('topology-radial-host');
  grid.setAttribute('data-topology-type', 'radial_ring');

  const size = Math.min(Math.max(420, (grid.clientWidth || 620) - 48), 560);
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.41;
  const innerRadius = size * 0.21;

  const dial = document.createElement('div');
  dial.className = 'astrolabe-dial-container astrolabe-web-dial';
  dial.style.width = `${size}px`;
  dial.style.height = `${size}px`;

  const svg = createSvgElement('svg');
  svg.setAttribute('class', 'astrolabe-celestial-canvas');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);

  const outerRing = createSvgElement('circle');
  outerRing.setAttribute('cx', String(cx));
  outerRing.setAttribute('cy', String(cy));
  outerRing.setAttribute('r', String(radius));
  outerRing.setAttribute('fill', 'none');
  outerRing.setAttribute('stroke', 'var(--accent, #818cf8)');
  outerRing.setAttribute('stroke-opacity', '0.35');
  outerRing.setAttribute('stroke-width', '1.5');
  outerRing.setAttribute('stroke-dasharray', '4 4');
  svg.appendChild(outerRing);

  const innerRing = createSvgElement('circle');
  innerRing.setAttribute('cx', String(cx));
  innerRing.setAttribute('cy', String(cy));
  innerRing.setAttribute('r', String(innerRadius));
  innerRing.setAttribute('fill', 'none');
  innerRing.setAttribute('stroke', 'var(--accent-soft, #38bdf8)');
  innerRing.setAttribute('stroke-opacity', '0.28');
  innerRing.setAttribute('stroke-width', '1');
  svg.appendChild(innerRing);

  dial.appendChild(svg);

  const totalDays = new Date(ctx.currentYear, ctx.currentMonth, 0).getDate();
  const [selY, selM, selD] = ctx.selectedDateKey.split('-').map(Number);
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const hub = document.createElement('div');
  hub.className = 'astrolabe-center-hub';
  hub.style.width = `${innerRadius * 1.55}px`;
  hub.style.height = `${innerRadius * 1.55}px`;
  hub.style.left = `${cx}px`;
  hub.style.top = `${cy}px`;
  const activeDay = selY === ctx.currentYear && selM === ctx.currentMonth && selD ? selD : 1;
  const initialLunar = getLunarDateInfo(ctx.currentYear, ctx.currentMonth, activeDay);

  const hubTitle = document.createElement('div');
  hubTitle.className = 'astrolabe-center-title';
  hubTitle.textContent = `${ctx.currentYear} · ${ctx.currentMonth}月`;
  const hubSub = document.createElement('div');
  hubSub.className = 'astrolabe-center-sub';
  hubSub.textContent = `${activeDay}日 · ${initialLunar.lunarDayChinese}`;
  hub.appendChild(hubTitle);
  hub.appendChild(hubSub);
  dial.appendChild(hub);

  const allowToggle = getToggleOnReclick(manifest, 'month', 'day');

  for (let day = 1; day <= totalDays; day++) {
    const angle = PolarGeometryEngine.monthDayToAngle(day, totalDays);
    const pos = PolarGeometryEngine.polarToCartesian(cx, cy, radius, angle);
    const dateKey = `${ctx.currentYear}-${String(ctx.currentMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dayEvts = getEventsForDay(ctx.events, dateKey);
    const isToday = dateKey === todayStr;
    const isSelected = dateKey === ctx.selectedDateKey;

    if (dayEvts.length > 0) {
      const arcSpan = Math.min(10, 360 / totalDays * 0.75);
      const arc = createSvgElement('path');
      arc.setAttribute('d', PolarGeometryEngine.describeArc(cx, cy, radius - 22, angle - arcSpan / 2, angle + arcSpan / 2));
      arc.setAttribute('stroke', 'var(--accent, #38bdf8)');
      arc.setAttribute('stroke-width', String(Math.min(7, 2 + dayEvts.length * 1.5)));
      arc.setAttribute('stroke-linecap', 'round');
      arc.setAttribute('fill', 'none');
      svg.appendChild(arc);
    }

    const node = document.createElement('div');
    node.className = `astrolabe-node blocko-slot ${isToday ? 'is-today today' : ''} ${isSelected ? 'selected' : ''}`;
    node.setAttribute('data-slot-id', dateKey);
    node.style.left = `${pos.x}px`;
    node.style.top = `${pos.y}px`;

    const dayLabel = document.createElement('span');
    dayLabel.className = 'astrolabe-node-day cell-day';
    dayLabel.textContent = String(day);
    node.appendChild(dayLabel);

    if (dayEvts.length > 0) {
      const dot = document.createElement('span');
      dot.className = 'astrolabe-node-dot';
      node.appendChild(dot);
    }

    node.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onSelectDate(dateKey, ctx.currentYear, ctx.currentMonth, day);
      updateActiveSelectionDOM(dateKey);
      hubSub.textContent = `${day}日 · ${getLunarDateInfo(ctx.currentYear, ctx.currentMonth, day).lunarDayChinese}`;

      linearGridTogglePreview(
        ctx,
        { type: 'day', dateKey },
        handlers,
        `day-${dateKey}`,
        e,
        allowToggle,
        () => handlers.onSelectDate(dateKey, ctx.currentYear, ctx.currentMonth, day),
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
      x: 16 + col * 176 + ((row % 2) * 10),
      y: 16 + row * 124 + ((idx % 3) * 6)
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
          time_text: evt.is_all_day ? '全天' : ''
        }
      };
      list.appendChild(renderSliceDOM(slice, { showToggle: false, showPreview: false }));
    });
    if (dayEvts.length > 2) {
      const more = document.createElement('div');
      more.className = 'month-event-more';
      more.textContent = `+${dayEvts.length - 2}项`;
      list.appendChild(more);
    }
    card.appendChild(list);

    makeBoardCardDraggable(card, board, posKey, () =>
      cardEls
        .filter((other) => other !== card)
        .map((other) => ({
          x: parseFloat(other.style.left || '0') || 0,
          y: parseFloat(other.style.top || '0') || 0,
          width: other.offsetWidth || 160,
          height: other.offsetHeight || 110
        }))
    );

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

export function renderMonthView(ctx: CalendarAppContext, handlers: ViewRendererHandlers) {
  const grid = document.getElementById('calendar-month-grid');
  if (!grid) return;
  grid.replaceChildren();
  grid.classList.remove('topology-radial-host', 'topology-free-board-host');

  const activeManifest = getActiveSkinManifest(ctx);
  const topology: TopologyMode = resolveViewTopology(activeManifest, 'month');
  grid.setAttribute('data-topology-type', topology);

  if (topology === 'radial_ring') {
    renderRadialMonthGrid(grid, ctx, handlers, activeManifest);
    return;
  }
  if (topology === 'free_board') {
    renderFreeBoardMonthGrid(grid, ctx, handlers, activeManifest);
    return;
  }

  const cells = generateMonthMatrix(ctx.currentYear, ctx.currentMonth, true);
  const rowCount = Math.ceil(cells.length / 7);
  grid.style.setProperty('--month-rows', String(rowCount));

  const allowToggle = getToggleOnReclick(activeManifest, 'month', 'day');

  cells.forEach((cell) => {
    const cellEl = document.createElement('div');
    const isSelected = cell.dateKey === ctx.selectedDateKey;
    const dayEvts = getEventsForDay(ctx.events, cell.dateKey);
    const [cy, cm, cd] = cell.dateKey.split('-').map(Number);
    const slotStart = new Date(cy!, cm! - 1, cd!, 0, 0, 0).getTime();
    const slotEnd = new Date(cy!, cm! - 1, cd!, 23, 59, 59, 999).getTime();

    const temporalEntities: TemporalEntity[] = dayEvts.map(toTemporalEntity);
    const slotCtx = buildSlotSlices(cell.dateKey, slotStart, slotEnd, temporalEntities);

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
    const dayNumEl = document.createElement('span');
    dayNumEl.className = 'cell-day';
    dayNumEl.textContent = String(cell.day);
    headerEl.appendChild(dayNumEl);

    if (cell.holiday) {
      const badgeEl = document.createElement('span');
      badgeEl.className = `cell-badge ${cell.holiday.isWork ? 'work' : 'rest'}`;
      badgeEl.textContent = cell.holiday.isWork ? '班' : '休';
      headerEl.appendChild(badgeEl);
    }

    const sliceContainer = document.createElement('div');
    sliceContainer.className = 'blocko-slice-container cell-events-indicator';

    if (slotCtx.events.length > 0) {
      if (slotCtx.events.length <= 2) {
        slotCtx.events.forEach((slice: EventSlice) => {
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

      if (target.closest('[data-action="delete"]')) {
        const sliceEl = target.closest('.blocko-slice');
        const entityId = sliceEl?.getAttribute('data-entity-id');
        if (entityId) {
          e.stopPropagation();
          ctx.events = ctx.events.filter((x) => x.id !== entityId);
          saveStoredEvents(ctx.events);
          handlers.onRefreshView();
        }
        return;
      }

      const sliceEl = target.closest('.blocko-slice');
      if (sliceEl) {
        const entityId = sliceEl.getAttribute('data-entity-id');
        if (entityId) {
          e.stopPropagation();
          handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
          updateActiveSelectionDOM(cell.dateKey);
          const sliceKey = `event-${entityId}`;
          linearGridTogglePreview(
            ctx,
            { type: 'event', eventId: entityId },
            handlers,
            sliceKey,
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

      const dayKey = `day-${cell.dateKey}`;
      linearGridTogglePreview(
        ctx,
        { type: 'day', dateKey: cell.dateKey },
        handlers,
        dayKey,
        e,
        allowToggle,
        () => {
          handlers.onSelectDate(cell.dateKey, cell.year, cell.month, cell.day);
        },
        () => {
          const targetView = getNavigationJumpTarget(activeManifest, 'month', 'day');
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
      if (Date.now() - lastDoubleClickedTimestamp < 350) {
        return;
      }
      cancelPendingPreviewRetract();
      const target = e.target as HTMLElement;
      const sliceEl = target.closest('.blocko-slice');
      if (sliceEl) {
        const entityId = sliceEl.getAttribute('data-entity-id');
        const raw = ctx.events.find((x) => x.id === entityId);
        if (raw) handlers.onOpenEditModal(raw);
        return;
      }

      const targetView = getNavigationJumpTarget(activeManifest, 'month', 'day');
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
let currentExpandedWeekCleanup: (() => void) | null = null;

function renderRadialWeekView(
  headerBar: HTMLElement,
  hoursCol: HTMLElement,
  columnsGrid: HTMLElement,
  ctx: CalendarAppContext,
  handlers: ViewRendererHandlers,
  manifest: SkinManifest
) {
  hoursCol.style.display = 'none';
  columnsGrid.classList.add('topology-radial-host');
  columnsGrid.setAttribute('data-topology-type', 'radial_ring');

  const [startD, endD] = getWeekRange(ctx.currentYear, ctx.currentMonth, ctx.currentDay);
  const weekDays: Date[] = [];
  for (let i = 0; i < 7; i++) {
    weekDays.push(new Date(startD.getTime() + i * 86400000));
  }

  const hdrInfo = document.createElement('div');
  hdrInfo.className = 'week-radial-header';
  hdrInfo.textContent = `星轨周环 · ${startD.getMonth() + 1}/${startD.getDate()} - ${endD.getMonth() + 1}/${endD.getDate()}`;
  headerBar.appendChild(hdrInfo);

  const size = Math.min(Math.max(400, (columnsGrid.clientWidth || 560) - 48), 520);
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.39;
  const innerRadius = size * 0.21;

  const dial = document.createElement('div');
  dial.className = 'astrolabe-dial-container astrolabe-web-dial';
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
  hubTitle.textContent = '七曜周环';
  hub.appendChild(hubTitle);
  dial.appendChild(hub);

  const dayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const allowToggle = getToggleOnReclick(manifest, 'week', 'day');

  weekDays.forEach((dateObj, idx) => {
    const dKey = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
    const angle = PolarGeometryEngine.dayOfWeekToAngle(idx);
    const pos = PolarGeometryEngine.polarToCartesian(cx, cy, radius, angle);
    const dayEvts = getEventsForDay(ctx.events, dKey);

    if (dayEvts.length > 0) {
      const arc = createSvgElement('path');
      arc.setAttribute('d', PolarGeometryEngine.describeArc(cx, cy, radius - 26, angle - 16, angle + 16));
      arc.setAttribute('stroke', 'var(--accent, #38bdf8)');
      arc.setAttribute('stroke-width', '4');
      arc.setAttribute('fill', 'none');
      svg.appendChild(arc);
    }

    const node = document.createElement('div');
    node.className = `astrolabe-node astrolabe-node-lg blocko-slot ${dKey === ctx.selectedDateKey ? 'selected' : ''}`;
    node.setAttribute('data-slot-id', dKey);
    node.style.left = `${pos.x}px`;
    node.style.top = `${pos.y}px`;

    const label = document.createElement('span');
    label.className = 'astrolabe-node-day';
    label.textContent = `${dateObj.getDate()} ${dayNames[idx]}`;
    node.appendChild(label);

    node.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
      linearGridTogglePreview(
        ctx,
        { type: 'day', dateKey: dKey },
        handlers,
        `day-${dKey}`,
        e,
        allowToggle,
        undefined,
        () => {
          const targetView = getNavigationJumpTarget(manifest, 'week', 'day');
          if (!targetView) return;
          ctx.selectedDateKey = dKey;
          ctx.currentYear = dateObj.getFullYear();
          ctx.currentMonth = dateObj.getMonth() + 1;
          ctx.currentDay = dateObj.getDate();
          linearGridJumpView(ctx, targetView, handlers);
        }
      );
    });

    dial.appendChild(node);
  });

  columnsGrid.appendChild(dial);
}

function renderFreeBoardWeekView(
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
          time_text: evt.is_all_day ? '全天' : ''
        }
      };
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

    makeBoardCardDraggable(card, board, posKey, () =>
      cardEls.filter((o) => o !== card).map((o) => ({
        x: parseFloat(o.style.left || '0') || 0,
        y: parseFloat(o.style.top || '0') || 0,
        width: o.offsetWidth || 180,
        height: o.offsetHeight || 150
      }))
    );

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

export function renderWeekView(ctx: CalendarAppContext, handlers: ViewRendererHandlers) {
  const headerBar = document.getElementById('week-header-bar');
  const hoursCol = document.getElementById('week-hours-col');
  const columnsGrid = document.getElementById('week-columns-grid');
  if (!headerBar || !hoursCol || !columnsGrid) return;

  if (currentExpandedWeekCleanup) {
    currentExpandedWeekCleanup();
    currentExpandedWeekCleanup = null;
  }

  headerBar.replaceChildren();
  hoursCol.replaceChildren();
  columnsGrid.replaceChildren();
  columnsGrid.classList.remove('topology-radial-host', 'topology-free-board-host');

  const manifest = getActiveSkinManifest(ctx);
  const topology = resolveViewTopology(manifest, 'week');
  columnsGrid.setAttribute('data-topology-type', topology);

  if (topology === 'radial_ring') {
    renderRadialWeekView(headerBar, hoursCol, columnsGrid, ctx, handlers, manifest);
    return;
  }
  if (topology === 'free_board') {
    renderFreeBoardWeekView(headerBar, hoursCol, columnsGrid, ctx, handlers, manifest);
    return;
  }

  hoursCol.style.display = '';
  const now = new Date();
  const cornerSpacer = document.createElement('div');
  cornerSpacer.style.cssText = 'width: 56px; min-width: 56px; max-width: 56px; flex: 0 0 56px; box-sizing: border-box;';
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
    const isDayExpanded = ctx.expandedWeekDayKey === dKey;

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

    const BASE_COL_WIDTH = 120;
    const expandedColWidth = Math.max(1, maxCols) * BASE_COL_WIDTH;
    const initialColWidth = isDayExpanded ? expandedColWidth : BASE_COL_WIDTH;
    const targetFlex = isDayExpanded ? `${Math.max(1, maxCols)} 1 0%` : '1 1 0%';
    const targetMinWidth = isDayExpanded ? `${Math.max(1, maxCols) * 90}px` : '70px';

    const hItem = document.createElement('div');
    hItem.className = `week-header-item ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;
    hItem.setAttribute('data-date-key', dKey);
    hItem.style.flex = targetFlex;
    hItem.style.width = `${initialColWidth}px`;
    hItem.style.minWidth = targetMinWidth;
    hItem.style.maxWidth = 'none';

    const wNameSpan = document.createElement('span');
    wNameSpan.textContent = weekDayNames[idx] || '';
    const wDaySpan = document.createElement('span');
    wDaySpan.className = 'week-header-day';
    wDaySpan.textContent = String(dateObj.getDate());
    hItem.appendChild(wNameSpan);
    hItem.appendChild(wDaySpan);

    hItem.addEventListener('click', () => {
      handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
      updateActiveSelectionDOM(dKey);
    });
    headerBar.appendChild(hItem);

    const colEl = document.createElement('div');
    colEl.className = 'week-col';
    colEl.style.flex = targetFlex;
    colEl.style.width = `${initialColWidth}px`;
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

    const crowdedBlocks: HTMLElement[] = [];

    function expandDayCluster() {
      if (ctx.expandedWeekDayKey === dKey) return;
      if (currentExpandedWeekCleanup) {
        currentExpandedWeekCleanup();
        currentExpandedWeekCleanup = null;
      }
      ctx.expandedWeekDayKey = dKey;
      ctx.selectedDateKey = dKey;
      updateActiveSelectionDOM(dKey);

      const expFlex = `${Math.max(1, maxCols)} 1 0%`;
      const expMinWidth = `${Math.max(1, maxCols) * 90}px`;

      colEl.style.flex = expFlex;
      colEl.style.width = `${expandedColWidth}px`;
      colEl.style.minWidth = expMinWidth;
      colEl.style.maxWidth = 'none';

      hItem.style.flex = expFlex;
      hItem.style.width = `${expandedColWidth}px`;
      hItem.style.minWidth = expMinWidth;
      hItem.style.maxWidth = 'none';

      crowdedBlocks.forEach((block) => {
        block.classList.remove('cluster-compressed', 'is-stacked-behind', 'is-cluster-hovered');
        block.classList.add('cluster-expanded');
        block.style.left = block.dataset.expLeft!;
        block.style.width = block.dataset.expWidth!;
        block.style.zIndex = '1';
        block.style.filter = 'none';
        block.style.boxShadow = 'none';
        block.style.transform = 'none';
      });

      const onOutsideClick = (e: MouseEvent) => {
        const target = e.target as HTMLElement;
        if (!target) return;
        const clickedInside = crowdedBlocks.some((b) => b === target || b.contains(target));
        if (!clickedInside) {
          retractDayCluster();
        }
      };

      setTimeout(() => {
        document.addEventListener('click', onOutsideClick, true);
      }, 0);

      currentExpandedWeekCleanup = () => {
        document.removeEventListener('click', onOutsideClick, true);
      };
    }

    function retractDayCluster() {
      if (ctx.expandedWeekDayKey !== dKey) return;
      if (currentExpandedWeekCleanup) {
        currentExpandedWeekCleanup();
        currentExpandedWeekCleanup = null;
      }
      ctx.expandedWeekDayKey = null;

      colEl.style.flex = '1 1 0%';
      colEl.style.width = `${BASE_COL_WIDTH}px`;
      colEl.style.minWidth = '70px';
      colEl.style.maxWidth = 'none';

      hItem.style.flex = '1 1 0%';
      hItem.style.width = `${BASE_COL_WIDTH}px`;
      hItem.style.minWidth = '70px';
      hItem.style.maxWidth = 'none';

      crowdedBlocks.forEach((block) => {
        block.classList.remove('cluster-expanded', 'is-cluster-hovered');
        block.classList.add('cluster-compressed');
        const colIdx = Number(block.dataset.columnIndex);
        if (colIdx > 0) {
          block.classList.add('is-stacked-behind');
        }
        block.style.left = block.dataset.compLeft!;
        block.style.width = block.dataset.compWidth!;
        block.style.zIndex = block.dataset.compZindex!;
        block.style.filter = block.dataset.compFilter!;
        block.style.boxShadow = block.dataset.compShadow!;
        block.style.transform = 'none';
      });
    }

    allocated.forEach((item) => {
      const evtRaw = dayEvts.find((x) => x.id === item.id);
      const top = TIMELINE_PAD_TOP + item.startMinute;
      const height = Math.max(22, item.endMinute - item.startMinute);

      const isClusterCrowded = item.totalColumns >= 3;
      const M = item.totalColumns;
      const k = item.columnIndex;

      const widthPercent = 100 / M;
      const expLeft = `${k * widthPercent}%`;
      const expWidth = `calc(${widthPercent}% - 2px)`;

      let compLeft = expLeft;
      let compWidth = expWidth;
      let compZIndex = '1';
      let compFilter = 'none';
      let compShadow = 'none';
      let isStackedBehind = false;

      if (isClusterCrowded) {
        if (k === 0) {
          compLeft = '0%';
          compWidth = 'calc(50% - 2px)';
          compZIndex = '10';
          compFilter = 'none';
          compShadow = '2px 0 6px rgba(0, 0, 0, 0.14)';
          isStackedBehind = false;
        } else {
          const step = 50 / (M - 1);
          compLeft = `${k * step}%`;
          compWidth = 'calc(50% - 2px)';
          compZIndex = String(10 - k);
          const gray = Math.min(100, Math.round(k * 28));
          const bright = Math.max(0.68, +(1 - k * 0.08).toFixed(2));
          compFilter = `grayscale(${gray}%) brightness(${bright})`;
          compShadow = k === M - 1 ? 'none' : '2px 0 6px rgba(0, 0, 0, 0.12)';
          isStackedBehind = true;
        }
      }

      const curLeft = isDayExpanded ? expLeft : compLeft;
      const curWidth = isDayExpanded ? expWidth : compWidth;
      const curZIndex = isDayExpanded ? '1' : compZIndex;
      const curFilter = isDayExpanded ? 'none' : compFilter;
      const curShadow = isDayExpanded ? 'none' : compShadow;
      const curStacked = isDayExpanded ? false : isStackedBehind;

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

      const evtBlock = renderSliceDOM(slice, { showToggle: false, showPreview: false });
      let blockClasses = 'timeline-event-block blocko-slice';
      if (isClusterCrowded) {
        blockClasses += isDayExpanded ? ' cluster-expanded' : ' cluster-compressed';
        if (curStacked) {
          blockClasses += ' is-stacked-behind';
        }
      }
      evtBlock.className = blockClasses;
      evtBlock.style.top = `${top}px`;
      evtBlock.style.height = `${height}px`;
      evtBlock.style.left = curLeft;
      evtBlock.style.width = curWidth;
      evtBlock.style.zIndex = curZIndex;
      evtBlock.style.filter = curFilter;
      evtBlock.style.boxShadow = curShadow;
      evtBlock.style.borderLeftColor = catColor.border;
      evtBlock.style.backgroundColor = 'var(--card-bg, var(--bg-surface, #ffffff))';
      evtBlock.style.backgroundImage = `linear-gradient(${catColor.bg}, ${catColor.bg})`;
      evtBlock.style.backgroundRepeat = 'no-repeat';
      evtBlock.title = `${item.title} (${sStr} - ${eStr})`;

      const timeEl = evtBlock.querySelector('.part-time') as HTMLElement | null;
      if (timeEl) timeEl.style.display = 'block';

      evtBlock.dataset.compLeft = compLeft;
      evtBlock.dataset.compWidth = compWidth;
      evtBlock.dataset.compZindex = compZIndex;
      evtBlock.dataset.compFilter = compFilter;
      evtBlock.dataset.compShadow = compShadow;
      evtBlock.dataset.expLeft = expLeft;
      evtBlock.dataset.expWidth = expWidth;
      evtBlock.dataset.expZindex = '1';
      evtBlock.dataset.expFilter = 'none';
      evtBlock.dataset.expShadow = 'none';
      evtBlock.dataset.isCrowded = String(isClusterCrowded);
      evtBlock.dataset.columnIndex = String(k);
      evtBlock.dataset.clusterId = item.clusterId || 'cluster_0';

      if (isClusterCrowded) {
        crowdedBlocks.push(evtBlock);
      }

      evtBlock.addEventListener('click', (e) => {
        e.stopPropagation();
        const target = e.target as HTMLElement;
        if (target.closest('[data-action="toggle"]')) {
          if (evtRaw) {
            evtRaw.status = evtRaw.status === 'COMPLETED' ? 'CONFIRMED' : 'COMPLETED';
            saveStoredEvents(ctx.events);
            handlers.onRefreshView();
          }
          return;
        }
        if (target.closest('[data-action="delete"]')) {
          if (evtRaw) {
            ctx.events = ctx.events.filter((x) => x.id !== evtRaw.id);
            saveStoredEvents(ctx.events);
            handlers.onRefreshView();
          }
          return;
        }

        if (isClusterCrowded && ctx.expandedWeekDayKey !== dKey) {
          expandDayCluster();
        } else {
          handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
          updateActiveSelectionDOM(dKey);
          const sliceKey = `event-${item.id}`;
          linearGridTogglePreview(
            ctx,
            { type: 'event', eventId: item.id },
            handlers,
            sliceKey,
            e,
            allowToggle,
            undefined,
            () => {
              if (evtRaw) handlers.onOpenEditModal(evtRaw);
            }
          );
        }
      });

      evtBlock.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        if (evtRaw) handlers.onOpenEditModal(evtRaw);
      });

      colEl.appendChild(evtBlock);
    });

    const clusterMap = new Map<string, HTMLElement[]>();
    crowdedBlocks.forEach((block) => {
      const cId = block.dataset.clusterId || 'default';
      if (!clusterMap.has(cId)) clusterMap.set(cId, []);
      clusterMap.get(cId)!.push(block);
    });

    clusterMap.forEach((blocks) => {
      blocks.forEach((block) => {
        block.addEventListener('mouseenter', () => {
          if (block.classList.contains('cluster-compressed')) {
            blocks.forEach((b) => b.classList.add('is-cluster-hovered'));
          }
        });

        block.addEventListener('mouseleave', (e) => {
          const related = e.relatedTarget as Node | null;
          if (related && blocks.some((b) => b === related || (typeof b.contains === 'function' && b.contains(related)))) {
            return;
          }
          blocks.forEach((b) => b.classList.remove('is-cluster-hovered'));
        });
      });
    });

    colEl.addEventListener('mouseleave', () => {
      crowdedBlocks.forEach((b) => b.classList.remove('is-cluster-hovered'));
    });

    if (isDayExpanded && crowdedBlocks.length > 0) {
      const onOutsideClick = (e: MouseEvent) => {
        const target = e.target as HTMLElement;
        if (!target) return;
        const clickedInside = crowdedBlocks.some((b) => b === target || b.contains(target));
        if (!clickedInside) {
          retractDayCluster();
        }
      };
      setTimeout(() => {
        document.addEventListener('click', onOutsideClick, true);
      }, 0);
      currentExpandedWeekCleanup = () => {
        document.removeEventListener('click', onOutsideClick, true);
      };
    }

    colEl.addEventListener('click', (e) => {
      if (e.target === colEl || (e.target as HTMLElement).classList.contains('timeline-hour-slot')) {
        if (ctx.expandedWeekDayKey === dKey) {
          retractDayCluster();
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

function renderRadialDayView(
  hoursCol: HTMLElement,
  colArea: HTMLElement,
  ctx: CalendarAppContext,
  handlers: ViewRendererHandlers,
  manifest: SkinManifest
) {
  hoursCol.style.display = 'none';
  colArea.classList.add('topology-radial-host');
  colArea.setAttribute('data-topology-type', 'radial_ring');

  const size = Math.min(Math.max(400, (colArea.clientWidth || 560) - 48), 520);
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.40;
  const innerRadius = size * 0.20;

  const dial = document.createElement('div');
  dial.className = 'astrolabe-dial-container astrolabe-web-dial';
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
  hubTitle.textContent = ctx.selectedDateKey;
  hub.appendChild(hubTitle);
  dial.appendChild(hub);

  const allowToggle = getToggleOnReclick(manifest, 'day', 'event');
  const dayEvts = getEventsForDay(ctx.events, ctx.selectedDateKey);

  dayEvts.forEach((evt, idx) => {
    const s = new Date(evt.start_timestamp);
    const e = new Date(evt.end_timestamp);
    const startMin = evt.is_all_day ? 0 : s.getHours() * 60 + s.getMinutes();
    const endMin = evt.is_all_day ? 1440 : Math.max(startMin + 30, e.getHours() * 60 + e.getMinutes());
    const a1 = PolarGeometryEngine.minuteToDayAngle(startMin);
    const a2 = PolarGeometryEngine.minuteToDayAngle(endMin);
    const catColor = getCategoryColor(evt.category_id || 'work');

    const arc = createSvgElement('path');
    arc.setAttribute('d', PolarGeometryEngine.describeArc(cx, cy, radius - 14 - (idx % 3) * 14, a1, a2));
    arc.setAttribute('stroke', catColor.border);
    arc.setAttribute('stroke-width', '8');
    arc.setAttribute('stroke-linecap', 'round');
    arc.setAttribute('fill', 'none');
    svg.appendChild(arc);

    const midPos = PolarGeometryEngine.polarToCartesian(cx, cy, radius - 14 - (idx % 3) * 14, (a1 + a2) / 2);
    const sliceDot = document.createElement('button');
    sliceDot.className = 'astrolabe-node astrolabe-event-chip blocko-slice';
    sliceDot.setAttribute('data-entity-id', evt.id);
    sliceDot.style.left = `${midPos.x}px`;
    sliceDot.style.top = `${midPos.y}px`;
    sliceDot.textContent = evt.title.slice(0, 6);
    sliceDot.addEventListener('click', (ev) => {
      ev.stopPropagation();
      linearGridTogglePreview(ctx, { type: 'event', eventId: evt.id }, handlers, `event-${evt.id}`, ev, allowToggle, undefined, () => {
        handlers.onOpenEditModal(evt);
      });
    });
    dial.appendChild(sliceDot);
  });

  for (let h = 0; h < 24; h += 3) {
    const ang = PolarGeometryEngine.minuteToDayAngle(h * 60);
    const pos = PolarGeometryEngine.polarToCartesian(cx, cy, radius + 18, ang);
    const tick = document.createElement('button');
    tick.className = 'astrolabe-node astrolabe-hour-tick';
    tick.style.left = `${pos.x}px`;
    tick.style.top = `${pos.y}px`;
    tick.textContent = `${h}`;
    tick.addEventListener('click', (ev) => {
      ev.stopPropagation();
      handlers.onOpenCreateModal(ctx.selectedDateKey, h * 60);
    });
    dial.appendChild(tick);
  }

  colArea.appendChild(dial);
}

function renderFreeBoardDayView(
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
        time_text: timeStr
      }
    };

    const card = document.createElement('div');
    card.className = 'blocko-free-board-card blocko-free-board-event';
    card.style.left = `${pos.x}px`;
    card.style.top = `${pos.y}px`;
    card.style.setProperty('--card-tilt', `${((idx % 5) - 2) * 1.2}deg`);
    const sliceDom = renderSliceDOM(slice, { showToggle: true, showPreview: false });
    card.appendChild(sliceDom);

    makeBoardCardDraggable(card, board, posKey, () =>
      cardEls.filter((o) => o !== card).map((o) => ({
        x: parseFloat(o.style.left || '0') || 0,
        y: parseFloat(o.style.top || '0') || 0,
        width: o.offsetWidth || 200,
        height: o.offsetHeight || 110
      }))
    );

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

export function renderDayView(ctx: CalendarAppContext, handlers: ViewRendererHandlers) {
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

  if (topology === 'radial_ring') {
    renderRadialDayView(hoursCol, colArea, ctx, handlers, manifest);
    return;
  }
  if (topology === 'free_board') {
    renderFreeBoardDayView(hoursCol, colArea, ctx, handlers, manifest);
    return;
  }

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
  const eventPreviewCfg = getPreviewSpec(manifest, 'day', 'event');
  const allowToggle = getToggleOnReclick(manifest, 'day', 'event');

  allocated.forEach((item) => {
    const evtRaw = dayEvts.find((x) => x.id === item.id);
    const top = TIMELINE_PAD_TOP + item.startMinute;
    const height = Math.max(26, item.endMinute - item.startMinute);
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

    const evtBlock = renderSliceDOM(slice, {
      showToggle: false,
      showPreview: eventPreviewCfg?.teleport === false
    });
    evtBlock.className = 'timeline-event-block blocko-slice';
    evtBlock.style.top = `${top}px`;
    evtBlock.style.height = `${height}px`;
    evtBlock.style.left = `${leftPercent}%`;
    evtBlock.style.width = `calc(${widthPercent}% - 6px)`;
    evtBlock.style.borderLeftColor = catColor.border;
    evtBlock.style.backgroundColor = 'var(--card-bg, var(--bg-surface, #ffffff))';
    evtBlock.style.backgroundImage = `linear-gradient(${catColor.bg}, ${catColor.bg})`;
    evtBlock.style.backgroundRepeat = 'no-repeat';

    const timeEl = evtBlock.querySelector('.part-time') as HTMLElement | null;
    if (timeEl) timeEl.style.display = 'block';

    evtBlock.addEventListener('click', (e) => {
      e.stopPropagation();
      const target = e.target as HTMLElement;
      if (target.closest('[data-action="toggle"]')) {
        if (evtRaw) {
          evtRaw.status = evtRaw.status === 'COMPLETED' ? 'CONFIRMED' : 'COMPLETED';
          saveStoredEvents(ctx.events);
          handlers.onRefreshView();
        }
        return;
      }
      if (target.closest('[data-action="delete"]')) {
        if (evtRaw) {
          ctx.events = ctx.events.filter((x) => x.id !== evtRaw.id);
          saveStoredEvents(ctx.events);
          handlers.onRefreshView();
        }
        return;
      }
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

function renderRadialYearView(
  container: HTMLElement,
  ctx: CalendarAppContext,
  handlers: ViewRendererHandlers,
  manifest: SkinManifest
) {
  container.classList.add('topology-radial-host');
  container.setAttribute('data-topology-type', 'radial_ring');

  const size = Math.min(Math.max(420, (container.clientWidth || 580) - 48), 540);
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.40;
  const innerRadius = size * 0.21;

  const dial = document.createElement('div');
  dial.className = 'astrolabe-dial-container astrolabe-web-dial';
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

  const lunar = getLunarDateInfo(ctx.currentYear, 1, 1);
  const hub = document.createElement('div');
  hub.className = 'astrolabe-center-hub';
  hub.style.width = `${innerRadius * 1.55}px`;
  hub.style.height = `${innerRadius * 1.55}px`;
  hub.style.left = `${cx}px`;
  hub.style.top = `${cy}px`;
  const hubTitle = document.createElement('div');
  hubTitle.className = 'astrolabe-center-title';
  hubTitle.textContent = `${ctx.currentYear}年`;
  const hubSub = document.createElement('div');
  hubSub.className = 'astrolabe-center-sub';
  hubSub.textContent = `${lunar.yearGanZhi}${lunar.yearShengXiao}`;
  hub.appendChild(hubTitle);
  hub.appendChild(hubSub);
  dial.appendChild(hub);

  const allowToggle = getToggleOnReclick(manifest, 'year', 'month');

  for (let m = 1; m <= 12; m++) {
    const angle = PolarGeometryEngine.monthToYearAngle(m);
    const pos = PolarGeometryEngine.polarToCartesian(cx, cy, radius, angle);
    const node = document.createElement('div');
    node.className = `astrolabe-node year-month-card blocko-month-cluster ${ctx.activePreview?.type === 'month' && ctx.activePreview.month === m ? 'selected' : ''}`;
    node.setAttribute('data-month', String(m));
    node.style.left = `${pos.x}px`;
    node.style.top = `${pos.y}px`;
    node.textContent = `${m}月`;

    node.addEventListener('click', (e) => {
      e.stopPropagation();
      updateActiveMonthSelectionDOM(m);
      linearGridTogglePreview(
        ctx,
        { type: 'month', year: ctx.currentYear, month: m },
        handlers,
        `year-month-${ctx.currentYear}-${m}`,
        e,
        allowToggle,
        undefined,
        () => {
          const targetView = getNavigationJumpTarget(manifest, 'year', 'month');
          if (!targetView) return;
          ctx.currentMonth = m;
          linearGridJumpView(ctx, targetView, handlers);
        }
      );
    });

    dial.appendChild(node);
  }

  container.appendChild(dial);
}

export function renderYearView(ctx: CalendarAppContext, handlers: ViewRendererHandlers) {
  const container = document.getElementById('year-months-grid');
  if (!container) return;
  container.replaceChildren();
  container.classList.remove('topology-radial-host', 'topology-free-board-host');

  const activeManifest = getActiveSkinManifest(ctx);
  const topology = resolveViewTopology(activeManifest, 'year');
  container.setAttribute('data-topology-type', topology);

  if (topology === 'radial_ring') {
    renderRadialYearView(container, ctx, handlers, activeManifest);
    return;
  }

  const now = new Date();
  const yearData = generateYearData(ctx.currentYear);
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const allowToggle = getToggleOnReclick(activeManifest, 'year', 'month');

  yearData.months.forEach((monthData) => {
    const card = document.createElement('div');
    card.className = 'year-month-card blocko-month-cluster';
    card.setAttribute('data-month', String(monthData.month));
    if (topology === 'free_board') {
      card.style.transform = `rotate(${((monthData.month % 5) - 2) * 0.9}deg)`;
    }

    let monthEventCount = 0;
    monthData.cells.forEach((cell) => {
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

    monthData.cells.forEach((cell) => {
      const miniDay = document.createElement('div');
      const hasEvents = cell.isCurrentMonth && getEventsForDay(ctx.events, cell.dateKey).length > 0;
      const isToday = cell.dateKey === todayStr;

      miniDay.className = `year-mini-day ${!cell.isCurrentMonth ? 'other-month' : ''} ${hasEvents ? 'has-events' : ''} ${isToday ? 'today' : ''}`;
      miniDay.textContent = String(cell.day);
      miniDay.title = `${cell.dateKey} ${cell.lunar.lunarDayChinese}`;
      miniGrid.appendChild(miniDay);
    });

    const inlineMount = document.createElement('div');
    inlineMount.className = 'part-inline-preview-mount';

    card.appendChild(hdr);
    card.appendChild(miniGrid);
    card.appendChild(inlineMount);

    const isSelectedMonth =
      ctx.activePreview?.type === 'month' &&
      ctx.activePreview.year === ctx.currentYear &&
      ctx.activePreview.month === monthData.month;
    if (isSelectedMonth) {
      card.classList.add('selected');
      card.setAttribute('data-month-preview-active', 'true');
    }

    const monthKey = `year-month-${ctx.currentYear}-${monthData.month}`;

    card.addEventListener('click', (e) => {
      updateActiveMonthSelectionDOM(monthData.month);
      linearGridTogglePreview(
        ctx,
        { type: 'month', year: ctx.currentYear, month: monthData.month },
        handlers,
        monthKey,
        e,
        allowToggle,
        undefined,
        () => {
          const targetView = getNavigationJumpTarget(activeManifest, 'year', 'month');
          if (!targetView) return;
          ctx.currentMonth = monthData.month;
          linearGridJumpView(ctx, targetView, handlers);
        }
      );
    });

    card.addEventListener('dblclick', () => {
      if (Date.now() - lastDoubleClickedTimestamp < 350) {
        return;
      }
      cancelPendingPreviewRetract();
      const targetView = getNavigationJumpTarget(activeManifest, 'year', 'month');
      if (!targetView) return;
      ctx.currentMonth = monthData.month;
      linearGridJumpView(ctx, targetView, handlers);
    });

    container.appendChild(card);
  });
}

function buildPreviewElement(ctx: CalendarAppContext, handlers: ViewRendererHandlers): { level: 'day' | 'month' | 'event'; dom: HTMLElement } | null {
  if (!ctx.activePreview) return null;

  if (ctx.activePreview.type === 'day') {
    const [y, m, d] = ctx.activePreview.dateKey.split('-').map(Number);
    if (!y || !m || !d) return null;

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
    return { level: 'day', dom: dayDom };
  }

  if (ctx.activePreview.type === 'month') {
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
    return { level: 'month', dom: monthDom };
  }

  const eventId = ctx.activePreview.eventId;
  const evt = ctx.events.find((x) => x.id === eventId);
  if (!evt) return null;

  const sDate = new Date(evt.start_timestamp);
  const eDate = new Date(evt.end_timestamp);
  const timeStr = evt.is_all_day
    ? `${sDate.getFullYear()}-${String(sDate.getMonth() + 1).padStart(2, '0')}-${String(sDate.getDate()).padStart(2, '0')} 全天`
    : `${sDate.getFullYear()}-${String(sDate.getMonth() + 1).padStart(2, '0')}-${String(sDate.getDate()).padStart(2, '0')} ${String(sDate.getHours()).padStart(2, '0')}:${String(sDate.getMinutes()).padStart(2, '0')} - ${String(eDate.getHours()).padStart(2, '0')}:${String(eDate.getMinutes()).padStart(2, '0')}`;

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
      time_text: timeStr
    }
  };

  const eventDom = renderEventPreviewDOM(slice, {
    onClose: () => {
      linearGridRetractPreview(ctx, handlers);
    },
    onOpenEdit: () => {
      handlers.onOpenEditModal(evt);
    },
    onToggleStatus: () => {
      evt.status = evt.status === 'COMPLETED' ? 'CONFIRMED' : 'COMPLETED';
      saveStoredEvents(ctx.events);
      handlers.onRefreshView();
    },
    onDelete: () => {
      ctx.events = ctx.events.filter((x) => x.id !== evt.id);
      saveStoredEvents(ctx.events);
      linearGridRetractPreview(ctx, handlers);
    }
  });
  return { level: 'event', dom: eventDom };
}

export function renderSidebarDetails(ctx: CalendarAppContext, handlers: ViewRendererHandlers) {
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

  const built = buildPreviewElement(ctx, handlers);
  if (!built) {
    cancelPendingPreviewRetract();
    ctx.activePreview = null;
    renderSidebarDetails(ctx, handlers);
    return;
  }

  const manifest = getActiveSkinManifest(ctx);
  const cfg = getPreviewSpec(manifest, ctx.currentView, built.level);
  const teleport = cfg?.teleport ?? true;

  if (!teleport && lastPreviewAnchorEl) {
    mainEl.setAttribute('data-preview-active', 'false');
    previewHost.setAttribute('data-preview-active', 'false');
    mainEl.setAttribute('data-preview-state', 'closed');
    previewHost.setAttribute('data-preview-state', 'closed');
    previewHost.replaceChildren();

    const mount = lastPreviewAnchorEl.querySelector('.part-inline-preview-mount') || lastPreviewAnchorEl;
    lastPreviewAnchorEl.setAttribute('data-preview-active', 'true');
    mount.replaceChildren(built.dom);
    return;
  }

  previewHost.setAttribute('data-preview-level', built.level);
  applyAnchorMetadata(previewHost, manifest, ctx.currentView, built.level, lastPreviewAnchorEl);
  mainEl.setAttribute('data-preview-active', 'true');
  previewHost.setAttribute('data-preview-active', 'true');
  if (mainEl.getAttribute('data-preview-state') !== 'opening') {
    mainEl.setAttribute('data-preview-state', 'active');
    previewHost.setAttribute('data-preview-state', 'active');
  }
  previewHost.replaceChildren(built.dom);
}
