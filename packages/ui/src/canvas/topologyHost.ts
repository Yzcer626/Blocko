import {
  PreviewStateMachine,
  TOPOLOGY_MODES,
  calculateFlowGridLayout,
  calculateMagneticSnap,
  checkAABBCollision,
  clampPanBounds
} from '@blocko/core';
import type {
  AnchorMode,
  BoundingBox,
  Dispatcher,
  EventSlice,
  InteractivePreviewConfig,
  MonthClusterContext,
  PanBounds,
  PreviewLevel,
  PreviewStateMachineOptions,
  PreviewStateSnapshot,
  PreviewTarget,
  SkinManifest,
  SkinViewDefinition,
  SlotContext,
  TopologyMode,
  ViewId
} from '@blocko/core';
import { PolarGeometryEngine } from './polarGeometry';
import { CanvasHistoryManager } from './historyManager';
import type { MonthMatrixCell } from '../views/monthMatrix';

export interface CanvasMountOptions {
  container: HTMLElement;
  dispatcher: Dispatcher;
  enableTeleport?: boolean;
  manifest?: SkinManifest;
  viewId?: ViewId;
  onNavigateView?: (targetView: ViewId, context?: { dateKey?: string; monthId?: string }) => void;
  onPreviewRender?: (target: PreviewTarget) => HTMLElement | null;
  onOpenEdit?: (slice: EventSlice) => void;
  previewMachineOptions?: PreviewStateMachineOptions;
  freeBoardOptions?: {
    snapThresholdPx?: number;
    historyManager?: CanvasHistoryManager;
  };
}

export interface AnchorRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RenderSliceOptions {
  showToggle?: boolean;
  showPreview?: boolean;
  anchorPlacement?: string;
  anchorRect?: AnchorRect;
  handlers?: EventPreviewHandlers;
}

export interface RenderSlotOptions {
  tense?: 'past' | 'now' | 'future';
  nowTimestamp?: number;
  dayPreview?: DayPreviewContext;
  dayPreviewHandlers?: DayPreviewHandlers;
  sliceOptions?: RenderSliceOptions;
}

export interface FreeBoardItem {
  id: string;
  box: BoundingBox;
  zIndex?: number;
  element?: HTMLElement;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function isSafeCssColor(color: string): boolean {
  const trimmed = color.trim();
  if (!trimmed || trimmed.length > 64) return false;
  if (trimmed.includes('\0') || /[\r\n;{}<>]/.test(trimmed)) return false;
  if (/url\s*\(|expression\s*\(|javascript:|vbscript:/i.test(trimmed)) return false;
  return true;
}

function clearElementChildren(el: HTMLElement): void {
  if (typeof el.replaceChildren === 'function') {
    el.replaceChildren();
    return;
  }
  while (el.firstChild) {
    if (typeof el.removeChild === 'function') {
      el.removeChild(el.firstChild);
    } else {
      break;
    }
  }
  el.innerHTML = '';
}

function createSvgElement(
  tag: string,
  attrs: Record<string, string | number>
): Element {
  const el =
    typeof document.createElementNS === 'function'
      ? document.createElementNS(SVG_NS, tag)
      : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function createClockIcon(size: number): Element {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2
  });
  svg.appendChild(createSvgElement('circle', { cx: 12, cy: 12, r: 10 }));
  svg.appendChild(createSvgElement('polyline', { points: '12 6 12 12 16 14' }));
  return svg;
}

function createCalendarIcon(): Element {
  const svg = createSvgElement('svg', {
    class: 'section-icon',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2
  });
  svg.appendChild(createSvgElement('rect', { x: 3, y: 4, width: 18, height: 18, rx: 2, ry: 2 }));
  svg.appendChild(createSvgElement('line', { x1: 16, y1: 2, x2: 16, y2: 6 }));
  svg.appendChild(createSvgElement('line', { x1: 8, y1: 2, x2: 8, y2: 6 }));
  svg.appendChild(createSvgElement('line', { x1: 3, y1: 10, x2: 21, y2: 10 }));
  return svg;
}

function createChecklistIcon(): Element {
  const svg = createSvgElement('svg', {
    class: 'section-icon',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2
  });
  svg.appendChild(createSvgElement('polyline', { points: '9 11 12 14 22 4' }));
  svg.appendChild(createSvgElement('path', { d: 'M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11' }));
  return svg;
}

function createRepeatIcon(): Element {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: 13,
    height: 13,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2
  });
  svg.appendChild(createSvgElement('polyline', { points: '23 4 23 10 17 10' }));
  svg.appendChild(createSvgElement('polyline', { points: '1 20 1 14 7 14' }));
  svg.appendChild(createSvgElement('path', { d: 'M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15' }));
  return svg;
}

function createBellIcon(): Element {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: 13,
    height: 13,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2
  });
  svg.appendChild(createSvgElement('path', { d: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9' }));
  svg.appendChild(createSvgElement('path', { d: 'M13.73 21a2 2 0 0 1-3.46 0' }));
  return svg;
}

function createNotesIcon(): Element {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: 13,
    height: 13,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2
  });
  svg.appendChild(createSvgElement('path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }));
  svg.appendChild(createSvgElement('polyline', { points: '14 2 14 8 20 8' }));
  svg.appendChild(createSvgElement('line', { x1: 16, y1: 13, x2: 8, y2: 13 }));
  svg.appendChild(createSvgElement('line', { x1: 16, y1: 17, x2: 8, y2: 17 }));
  svg.appendChild(createSvgElement('polyline', { points: '10 9 9 9 8 9' }));
  return svg;
}

function createCloseButton(onClose?: () => void): HTMLButtonElement {
  const closeBtn = document.createElement('button');
  closeBtn.className = 'part-preview-close';
  closeBtn.setAttribute('data-action', 'close-preview');
  closeBtn.setAttribute('title', '关闭预览');
  closeBtn.setAttribute('aria-label', '关闭预览');

  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: 16,
    height: 16,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2
  });
  svg.appendChild(createSvgElement('line', { x1: 18, y1: 6, x2: 6, y2: 18 }));
  svg.appendChild(createSvgElement('line', { x1: 6, y1: 6, x2: 18, y2: 18 }));
  closeBtn.appendChild(svg);

  if (onClose) {
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onClose();
    });
  }

  return closeBtn;
}

function buildCategoryBadgeText(rawTag: string | undefined, type: 'event' | 'task' | undefined): {
  safeClass: string;
  label: string;
} {
  const catMap: Record<string, string> = { work: '工作', life: '生活', dev: '开发', health: '健康' };
  if (!rawTag) {
    return {
      safeClass: 'default',
      label: type === 'task' ? '待办' : '日程'
    };
  }
  const safeClass = rawTag.replace(/[^a-zA-Z0-9_-]/g, '') || 'custom';
  return {
    safeClass,
    label: catMap[rawTag] || rawTag
  };
}

function createEventPreviewCardElement(
  slice: EventSlice,
  options?: {
    handlers?: EventPreviewHandlers;
    rootClassName?: string;
    active?: boolean;
  }
): HTMLElement {
  const card = document.createElement('div');
  card.className = options?.rootClassName ?? 'part-preview-card blocko-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('data-preview-level', 'event');
  card.setAttribute('data-slice-id', slice.slice_id);
  card.setAttribute('data-entity-id', slice.entity.id);
  if (options?.active !== undefined) {
    card.setAttribute('data-preview-active', String(options.active));
  }

  const cardHeader = document.createElement('div');
  cardHeader.className = 'card-header';
  cardHeader.appendChild(createClockIcon(16) as unknown as Node);
  const headerHeading = document.createElement('h3');
  headerHeading.textContent = '日程详情';
  cardHeader.appendChild(headerHeading);
  cardHeader.appendChild(createCloseButton(options?.handlers?.onClose));
  card.appendChild(cardHeader);

  const inner = document.createElement('div');
  inner.className = 'preview-inner';

  // Header badges
  const previewHeader = document.createElement('div');
  previewHeader.className = 'preview-header';

  const badge = buildCategoryBadgeText(slice.entity.tags?.[0], slice.entity.type);
  const tagBadge = document.createElement('span');
  tagBadge.className = `preview-tag-badge cat-${badge.safeClass}`;
  tagBadge.textContent = badge.label;

  const statusBadge = document.createElement('span');
  const safeStatus = slice.entity.status === 'completed' || slice.entity.status === 'cancelled'
    ? slice.entity.status
    : 'pending';
  statusBadge.className = `preview-status-badge ${safeStatus}`;
  statusBadge.textContent =
    safeStatus === 'completed' ? '已完成' : safeStatus === 'cancelled' ? '已取消' : '进行中';

  previewHeader.appendChild(tagBadge);
  previewHeader.appendChild(statusBadge);
  inner.appendChild(previewHeader);

  // Title
  const titleHeading = document.createElement('h4');
  titleHeading.className = 'preview-title';
  titleHeading.textContent = slice.entity.title;
  inner.appendChild(titleHeading);

  // Time bar
  const timeBar = document.createElement('div');
  timeBar.className = 'preview-time-bar';
  timeBar.appendChild(createClockIcon(14) as unknown as Node);
  const timeSpan = document.createElement('span');
  timeSpan.textContent = slice.geometry.time_text;
  timeBar.appendChild(timeSpan);
  inner.appendChild(timeBar);

  // Meta section (rrule & reminders)
  const rawRRule = typeof slice.entity.metadata?.['rrule'] === 'string'
    ? (slice.entity.metadata['rrule'] as string)
    : undefined;
  const rawReminders = Array.isArray(slice.entity.metadata?.['reminders'])
    ? (slice.entity.metadata['reminders'] as Array<{ minutes_before: number }>)
    : undefined;

  const metaSection = document.createElement('div');
  metaSection.className = 'preview-meta-section';

  const rruleRow = document.createElement('div');
  rruleRow.className = 'preview-meta-row';
  const rruleLabel = document.createElement('span');
  rruleLabel.className = 'meta-label';
  rruleLabel.appendChild(createRepeatIcon() as unknown as Node);
  rruleLabel.appendChild(document.createTextNode(' 重复规则'));
  const rruleValue = document.createElement('span');
  rruleValue.className = 'meta-value';
  rruleValue.textContent = formatRRuleText(rawRRule);
  rruleRow.appendChild(rruleLabel);
  rruleRow.appendChild(rruleValue);

  const reminderRow = document.createElement('div');
  reminderRow.className = 'preview-meta-row';
  const reminderLabel = document.createElement('span');
  reminderLabel.className = 'meta-label';
  reminderLabel.appendChild(createBellIcon() as unknown as Node);
  reminderLabel.appendChild(document.createTextNode(' 提前提醒'));
  const reminderValue = document.createElement('span');
  reminderValue.className = 'meta-value';
  reminderValue.textContent = formatReminderText(rawReminders);
  reminderRow.appendChild(reminderLabel);
  reminderRow.appendChild(reminderValue);

  metaSection.appendChild(rruleRow);
  metaSection.appendChild(reminderRow);
  inner.appendChild(metaSection);

  // Notes / Excerpt
  const rawNotes = typeof slice.entity.metadata?.['notes'] === 'string'
    ? (slice.entity.metadata['notes'] as string)
    : slice.entity.excerpt;
  const notesText = rawNotes && rawNotes.trim().length > 0 ? rawNotes.trim() : '无';

  if (slice.entity.excerpt) {
    const excerptEl = document.createElement('p');
    excerptEl.className = 'preview-excerpt';
    excerptEl.textContent = slice.entity.excerpt;
    inner.appendChild(excerptEl);
  }

  const notesSection = document.createElement('div');
  notesSection.className = 'preview-notes-section';
  const notesHeader = document.createElement('div');
  notesHeader.className = 'notes-header';
  const notesLabel = document.createElement('span');
  notesLabel.className = 'notes-label';
  notesLabel.appendChild(createNotesIcon() as unknown as Node);
  notesLabel.appendChild(document.createTextNode(' 详细备注'));
  notesHeader.appendChild(notesLabel);
  const notesBody = document.createElement('div');
  notesBody.className = `preview-notes-body ${notesText === '无' ? 'is-empty' : ''}`;
  notesBody.textContent = notesText;
  notesSection.appendChild(notesHeader);
  notesSection.appendChild(notesBody);
  inner.appendChild(notesSection);

  // Actions
  const actions = document.createElement('div');
  actions.className = 'preview-actions';

  const toggleBtn = document.createElement('button');
  toggleBtn.className = 'btn btn-primary preview-btn btn-toggle';
  toggleBtn.setAttribute('data-action', 'toggle');
  toggleBtn.textContent = slice.entity.status === 'completed' ? '标记未完' : '标记完成';

  const editBtn = document.createElement('button');
  editBtn.className = 'btn btn-secondary preview-btn btn-edit';
  editBtn.setAttribute('data-action', 'edit');
  editBtn.textContent = '编辑详情';

  const postponeBtn = document.createElement('button');
  postponeBtn.className = 'btn btn-secondary preview-btn btn-postpone';
  postponeBtn.setAttribute('data-action', 'postpone');
  postponeBtn.setAttribute('data-postpone-mins', '15');
  postponeBtn.textContent = '顺延15分';

  const deleteBtn = document.createElement('button');
  deleteBtn.className = 'btn btn-danger preview-btn btn-delete';
  deleteBtn.setAttribute('data-action', 'delete');
  deleteBtn.textContent = '删除';

  if (options?.handlers?.onToggleStatus) {
    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      options.handlers?.onToggleStatus?.(slice);
    });
  }
  if (options?.handlers?.onOpenEdit) {
    editBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      options.handlers?.onOpenEdit?.(slice);
    });
  }
  if (options?.handlers?.onPostpone) {
    postponeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      options.handlers?.onPostpone?.(slice, 15);
    });
  }
  if (options?.handlers?.onDelete) {
    deleteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      options.handlers?.onDelete?.(slice);
    });
  }

  actions.appendChild(toggleBtn);
  actions.appendChild(editBtn);
  actions.appendChild(postponeBtn);
  actions.appendChild(deleteBtn);
  inner.appendChild(actions);

  card.appendChild(inner);
  return card;
}

/**
 * Renders a single normalized EventSlice adhering to SKIN_PROTOCOL_SPEC.md v4.7
 * Using Semantic Primitives (part-progress, part-time, part-title, part-excerpt, part-priority, part-tags, part-action-toggle, part-preview-card)
 */
export function renderSliceDOM(slice: EventSlice, options?: RenderSliceOptions): HTMLElement {
  const showToggle = options?.showToggle ?? true;
  const showPreview = options?.showPreview ?? true;
  const el = document.createElement('div');
  el.className = 'blocko-slice';
  el.title = slice.entity.title;
  el.setAttribute('data-slice-id', slice.slice_id);
  el.setAttribute('data-entity-id', slice.entity.id);
  el.setAttribute('data-type', slice.entity.type || 'event');
  el.setAttribute('data-phase', slice.phase);
  el.setAttribute('data-is-main', String(slice.is_main));
  el.setAttribute('data-tense', slice.tense);
  el.setAttribute('data-priority', String(slice.entity.priority ?? 0));
  el.setAttribute('data-status', slice.entity.status);
  el.setAttribute('data-preview-active', 'false');
  el.setAttribute('data-preview-state', 'closed');
  el.setAttribute('data-anchor-placement', options?.anchorPlacement ?? 'bottom-right');

  // CSS variables injection (0.0 ~ 1.0 ratios and layout variables)
  el.style.setProperty('--start-ratio', String(slice.geometry.start_ratio));
  el.style.setProperty('--duration-ratio', String(slice.geometry.duration_ratio));
  el.style.setProperty('--lane-index', String(slice.geometry.lane_index));
  el.style.setProperty('--lane-total', String(slice.geometry.lane_total));
  if (slice.entity.color && isSafeCssColor(slice.entity.color)) {
    el.style.setProperty('--entity-color', slice.entity.color);
  }
  if (options?.anchorRect) {
    el.style.setProperty('--anchor-x', `${options.anchorRect.x}px`);
    el.style.setProperty('--anchor-y', `${options.anchorRect.y}px`);
    el.style.setProperty('--anchor-width', `${options.anchorRect.width}px`);
    el.style.setProperty('--anchor-height', `${options.anchorRect.height}px`);
  }

  // Primitive 1: Progress indicator for multi-day
  const progressSpan = document.createElement('span');
  progressSpan.className = 'part-progress';
  progressSpan.setAttribute('data-value', slice.progress);
  progressSpan.textContent = slice.progress;

  // Primitive 2: Time display with metadata
  const timeElem = document.createElement('time');
  timeElem.className = 'part-time';
  timeElem.setAttribute('data-text', slice.geometry.time_text);
  timeElem.textContent = slice.geometry.time_text;

  // Primitive 3: Title & Excerpt
  const titleSpan = document.createElement('span');
  titleSpan.className = 'part-title';
  titleSpan.textContent = slice.entity.title;

  const excerptSpan = document.createElement('span');
  excerptSpan.className = 'part-excerpt';
  if (slice.entity.excerpt) {
    excerptSpan.textContent = slice.entity.excerpt;
  }

  // Primitive 4: Priority & Tags
  const priorityIcon = document.createElement('i');
  priorityIcon.className = 'part-priority';
  priorityIcon.setAttribute('data-level', String(slice.entity.priority ?? 0));

  const tagsContainer = document.createElement('div');
  tagsContainer.className = 'part-tags';
  if (slice.entity.tags && slice.entity.tags.length > 0) {
    for (const tag of slice.entity.tags) {
      const tagSpan = document.createElement('span');
      tagSpan.className = 'part-tag';
      tagSpan.setAttribute('data-tag', tag);
      tagSpan.textContent = tag;
      tagsContainer.appendChild(tagSpan);
    }
  }

  // Primitive 5: Action toggle button (checkbox/toggle)
  const toggleBtn = document.createElement('button');
  toggleBtn.className = 'part-action-toggle';
  toggleBtn.setAttribute('role', 'checkbox');
  toggleBtn.setAttribute('aria-checked', slice.entity.status === 'completed' ? 'true' : 'false');
  toggleBtn.setAttribute('aria-label', '完成状态切换');
  toggleBtn.setAttribute('data-action', 'toggle');

  // Assemble into slice
  if (showToggle) {
    el.appendChild(toggleBtn);
  }
  el.appendChild(progressSpan);
  el.appendChild(timeElem);
  el.appendChild(titleSpan);
  el.appendChild(excerptSpan);
  el.appendChild(priorityIcon);
  el.appendChild(tagsContainer);

  if (showPreview) {
    const previewCard = createEventPreviewCardElement(slice, {
      ...(options?.handlers !== undefined ? { handlers: options.handlers } : {}),
      rootClassName: 'part-preview-card'
    });
    el.appendChild(previewCard);
  }

  return el;
}

function resolveSlotTense(slot: SlotContext, options?: RenderSlotOptions): 'past' | 'now' | 'future' {
  if (options?.tense) return options.tense;
  if (slot.summary.is_today) return 'now';
  const now = options?.nowTimestamp ?? Date.now();
  if (slot.end_time < now) return 'past';
  if (slot.start_time > now) return 'future';
  return 'now';
}

/**
 * Renders a standard Slot container adhering to SKIN_PROTOCOL_SPEC.md v4.7 & CANVAS_ENGINE_SPEC.md v2.0
 */
export function renderSlotDOM(slot: SlotContext, options?: RenderSlotOptions): HTMLElement {
  const slotEl = document.createElement('div');
  slotEl.className = 'blocko-slot';
  slotEl.setAttribute('data-slot-id', slot.slot_id);
  slotEl.setAttribute('data-is-today', String(slot.summary.is_today));
  slotEl.setAttribute('data-has-urgent', String(slot.summary.has_urgent));
  slotEl.setAttribute('data-slot-preview-active', 'false');
  slotEl.setAttribute('data-tense', resolveSlotTense(slot, options));

  // Inject Slot custom CSS load variables
  slotEl.style.setProperty('--slot-count-load', String(slot.summary.count_load));
  slotEl.style.setProperty('--slot-time-load', String(slot.summary.time_load));
  slotEl.style.setProperty('--slot-total-count', String(slot.summary.total));
  slotEl.style.setProperty('--slot-pending-count', String(slot.summary.pending));

  // 1. Macro indicator
  const indicator = document.createElement('div');
  indicator.className = 'blocko-slot-indicator';
  slotEl.appendChild(indicator);

  // 2. Slice Container
  const sliceContainer = document.createElement('div');
  sliceContainer.className = 'blocko-slice-container';

  for (const slice of slot.events) {
    const sliceEl = renderSliceDOM(slice, options?.sliceOptions);
    sliceContainer.appendChild(sliceEl);
  }
  slotEl.appendChild(sliceContainer);

  // 3. Day-level preview slot (.part-slot-preview)
  if (options?.dayPreview) {
    const dayPreview = renderDayPreviewDOM(options.dayPreview, options.dayPreviewHandlers);
    dayPreview.setAttribute('data-preview-active', 'false');
    slotEl.appendChild(dayPreview);
  } else {
    const dayPreviewSlot = document.createElement('div');
    dayPreviewSlot.className = 'part-slot-preview';
    dayPreviewSlot.setAttribute('role', 'dialog');
    dayPreviewSlot.setAttribute('data-preview-level', 'day');
    dayPreviewSlot.setAttribute('data-slot-id', slot.slot_id);
    dayPreviewSlot.setAttribute('data-preview-active', 'false');
    slotEl.appendChild(dayPreviewSlot);
  }

  return slotEl;
}

/**
 * Context for rendering Day & Day-Agenda Preview adhering to SKIN_PROTOCOL_SPEC.md v4.7
 */
export interface DayPreviewContext {
  slotId: string;
  dateKey: string;
  lunarText?: string | undefined;
  ganZhiYear?: string | undefined;
  shengXiao?: string | undefined;
  solarTerm?: string | undefined;
  holidayText?: string | undefined;
  isWorkAdjust?: boolean | undefined;
  events: EventSlice[];
}

/**
 * Context for rendering Month Agenda Preview in Year View adhering to SKIN_PROTOCOL_SPEC.md v4.7
 */
export interface MonthPreviewContext {
  monthId: string; // e.g., "2026-09"
  year: number;
  month: number;
  totalEvents: number;
  completedEvents?: number | undefined;
  events: EventSlice[];
}

export interface DayPreviewHandlers {
  onClose?: () => void;
  onOpenEdit?: (slice: EventSlice) => void;
  onToggleStatus?: (slice: EventSlice) => void;
}

export interface MonthPreviewHandlers {
  onClose?: () => void;
  onOpenEdit?: (slice: EventSlice) => void;
}

export interface EventPreviewHandlers {
  onClose?: () => void;
  onOpenEdit?: (slice: EventSlice) => void;
  onToggleStatus?: (slice: EventSlice) => void;
  onPostpone?: (slice: EventSlice, minutes: number) => void;
  onDelete?: (slice: EventSlice) => void;
}

/**
 * Renders Day and Day-Agenda preview DOM with atomic semantic primitives (part-*)
 * Display, placement and popup animations are 100% defined by the skin package's CSS.
 */
export function renderDayPreviewDOM(ctx: DayPreviewContext, handlers?: DayPreviewHandlers): HTMLElement {
  const container = document.createElement('div');
  container.className = 'part-slot-preview';
  container.setAttribute('role', 'dialog');
  container.setAttribute('data-preview-level', 'day');
  container.setAttribute('data-slot-id', ctx.slotId);
  container.setAttribute('data-preview-active', 'true');

  // Card 1: Day Details & Lunar Calendar
  const dayCard = document.createElement('div');
  dayCard.className = 'part-day-card blocko-card';

  const dayCardHeader = document.createElement('div');
  dayCardHeader.className = 'card-header';
  dayCardHeader.appendChild(createCalendarIcon() as unknown as Node);
  const dayHeading = document.createElement('h3');
  dayHeading.textContent = '当日详情与中国历法';
  dayCardHeader.appendChild(dayHeading);
  dayCardHeader.appendChild(createCloseButton(handlers?.onClose));
  dayCard.appendChild(dayCardHeader);

  // Day Header Date
  const header = document.createElement('div');
  header.className = 'part-day-header';
  const dateSpan = document.createElement('span');
  dateSpan.className = 'part-day-date';
  dateSpan.textContent = ctx.dateKey;
  header.appendChild(dateSpan);
  dayCard.appendChild(header);

  // Lunar & Traditional Calendar Primitives
  const lunarGroup = document.createElement('div');
  lunarGroup.className = 'part-day-lunar-group';

  if (ctx.lunarText) {
    const lunarSpan = document.createElement('span');
    lunarSpan.className = 'part-day-lunar';
    lunarSpan.textContent = `农历：${ctx.lunarText}`;
    lunarGroup.appendChild(lunarSpan);
  }

  if (ctx.ganZhiYear) {
    const ganzhiSpan = document.createElement('span');
    ganzhiSpan.className = 'part-day-ganzhi';
    ganzhiSpan.textContent = `干支：${ctx.ganZhiYear} 【${ctx.shengXiao || ''}】`;
    lunarGroup.appendChild(ganzhiSpan);
  }

  if (ctx.solarTerm) {
    const solarSpan = document.createElement('span');
    solarSpan.className = 'part-day-solarterm';
    solarSpan.textContent = `节气：${ctx.solarTerm}`;
    lunarGroup.appendChild(solarSpan);
  }

  if (ctx.holidayText) {
    const holidaySpan = document.createElement('span');
    holidaySpan.className = `part-day-holiday ${ctx.isWorkAdjust ? 'work-adjust' : 'rest'}`;
    holidaySpan.textContent = ctx.holidayText;
    lunarGroup.appendChild(holidaySpan);
  }
  dayCard.appendChild(lunarGroup);
  container.appendChild(dayCard);

  // Card 2: Day Agenda List
  const agendaCard = document.createElement('div');
  agendaCard.className = 'part-agenda-card blocko-card';

  const agendaCardHeader = document.createElement('div');
  agendaCardHeader.className = 'card-header';
  agendaCardHeader.appendChild(createChecklistIcon() as unknown as Node);
  const agendaHeading = document.createElement('h3');
  agendaHeading.className = 'part-agenda-title';
  agendaHeading.textContent = `${ctx.dateKey} 日程列表`;
  agendaCardHeader.appendChild(agendaHeading);
  agendaCard.appendChild(agendaCardHeader);

  const agendaList = document.createElement('div');
  agendaList.className = 'part-day-agenda-list';

  if (ctx.events.length === 0) {
    const emptyMsg = document.createElement('div');
    emptyMsg.className = 'part-agenda-empty';
    emptyMsg.textContent = '当日暂无日程';
    agendaList.appendChild(emptyMsg);
  } else {
    for (const slice of ctx.events) {
      const itemEl = document.createElement('div');
      itemEl.className = 'part-agenda-item';
      itemEl.setAttribute('data-slice-id', slice.slice_id);
      itemEl.setAttribute('data-entity-id', slice.entity.id);
      itemEl.setAttribute('data-status', slice.entity.status);

      const metaDiv = document.createElement('div');
      metaDiv.className = 'part-agenda-meta';

      const titleSpan = document.createElement('span');
      titleSpan.className = 'part-title';
      titleSpan.textContent = slice.entity.title;

      const timeElem = document.createElement('time');
      timeElem.className = 'part-time';
      timeElem.textContent = slice.geometry.time_text;

      metaDiv.appendChild(titleSpan);
      metaDiv.appendChild(timeElem);

      const tagsEl = document.createElement('div');
      tagsEl.className = 'part-tags';
      if (slice.entity.tags && slice.entity.tags.length > 0) {
        const catMap: Record<string, string> = { work: '工作', life: '生活', dev: '开发', health: '健康' };
        for (const rawTag of slice.entity.tags) {
          const safeClass = rawTag.replace(/[^a-zA-Z0-9_-]/g, '') || 'custom';
          const tag = document.createElement('span');
          tag.className = `part-tag cat-${safeClass}`;
          tag.setAttribute('data-tag', rawTag);
          tag.textContent = catMap[rawTag] || rawTag;
          tagsEl.appendChild(tag);
        }
      }

      const toggleBtn = document.createElement('button');
      toggleBtn.className = 'part-action-toggle';
      toggleBtn.setAttribute('role', 'checkbox');
      toggleBtn.setAttribute('aria-checked', slice.entity.status === 'completed' ? 'true' : 'false');
      toggleBtn.setAttribute('aria-label', '完成状态切换');
      toggleBtn.setAttribute('data-action', 'toggle');
      toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        handlers?.onToggleStatus?.(slice);
      });

      itemEl.appendChild(metaDiv);
      itemEl.appendChild(tagsEl);
      itemEl.appendChild(toggleBtn);

      itemEl.addEventListener('click', () => {
        handlers?.onOpenEdit?.(slice);
      });

      agendaList.appendChild(itemEl);
    }
  }
  agendaCard.appendChild(agendaList);
  container.appendChild(agendaCard);

  return container;
}

/**
 * Renders Month Agenda preview DOM in Year View with atomic semantic primitives (part-*)
 * Display, layout and popup animations are 100% defined by the skin package's CSS.
 */
export function renderMonthPreviewDOM(ctx: MonthPreviewContext, handlers?: MonthPreviewHandlers): HTMLElement {
  const container = document.createElement('div');
  container.className = 'part-month-preview';
  container.setAttribute('role', 'dialog');
  container.setAttribute('data-preview-level', 'month');
  container.setAttribute('data-month-id', ctx.monthId);
  container.setAttribute('data-preview-active', 'true');

  // Card 1: Month Overview
  const monthCard = document.createElement('div');
  monthCard.className = 'part-month-card blocko-card';

  const monthCardHeader = document.createElement('div');
  monthCardHeader.className = 'card-header';
  monthCardHeader.appendChild(createCalendarIcon() as unknown as Node);
  const overviewHeading = document.createElement('h3');
  overviewHeading.textContent = `${ctx.year}年${ctx.month}月 概览`;
  monthCardHeader.appendChild(overviewHeading);
  monthCardHeader.appendChild(createCloseButton(handlers?.onClose));
  monthCard.appendChild(monthCardHeader);

  // Month Header
  const header = document.createElement('div');
  header.className = 'part-month-header';
  const titleSpan = document.createElement('span');
  titleSpan.className = 'part-month-title';
  titleSpan.textContent = `${ctx.year}年${ctx.month}月`;
  header.appendChild(titleSpan);
  monthCard.appendChild(header);

  // Month Statistics & Completion Metrics
  const statsEl = document.createElement('div');
  statsEl.className = 'part-month-stats';
  const completed = ctx.completedEvents ?? 0;
  const rate = ctx.totalEvents > 0 ? Math.round((completed / ctx.totalEvents) * 100) : 0;
  statsEl.style.setProperty('--month-completion-rate', `${rate}%`);
  container.style.setProperty('--month-completion-rate', `${rate}%`);

  const statTotal = document.createElement('span');
  statTotal.className = 'part-stat-total';
  statTotal.textContent = `总日程: ${ctx.totalEvents} 项`;

  const statCompleted = document.createElement('span');
  statCompleted.className = 'part-stat-completed';
  statCompleted.textContent = `已完成: ${completed} 项 (${rate}%)`;

  statsEl.appendChild(statTotal);
  statsEl.appendChild(statCompleted);
  monthCard.appendChild(statsEl);
  container.appendChild(monthCard);

  // Card 2: Month Agenda List
  const agendaCard = document.createElement('div');
  agendaCard.className = 'part-month-agenda-card blocko-card';

  const agendaCardHeader = document.createElement('div');
  agendaCardHeader.className = 'card-header';
  agendaCardHeader.appendChild(createChecklistIcon() as unknown as Node);
  const agendaHeading = document.createElement('h3');
  agendaHeading.textContent = `${ctx.month}月日程列表`;
  agendaCardHeader.appendChild(agendaHeading);
  agendaCard.appendChild(agendaCardHeader);

  const agendaList = document.createElement('div');
  agendaList.className = 'part-month-agenda-list';

  if (ctx.events.length === 0) {
    const emptyMsg = document.createElement('div');
    emptyMsg.className = 'part-agenda-empty';
    emptyMsg.textContent = '当月暂无日程安排';
    agendaList.appendChild(emptyMsg);
  } else {
    for (const slice of ctx.events) {
      const itemEl = document.createElement('div');
      itemEl.className = 'part-month-agenda-item';
      itemEl.setAttribute('data-slice-id', slice.slice_id);
      itemEl.setAttribute('data-entity-id', slice.entity.id);

      const metaDiv = document.createElement('div');
      metaDiv.className = 'part-agenda-meta';

      const title = document.createElement('span');
      title.className = 'part-title';
      title.textContent = slice.entity.title;

      const timeElem = document.createElement('time');
      timeElem.className = 'part-time';
      timeElem.textContent = slice.geometry.time_text;

      metaDiv.appendChild(title);
      metaDiv.appendChild(timeElem);
      itemEl.appendChild(metaDiv);

      itemEl.addEventListener('click', () => {
        handlers?.onOpenEdit?.(slice);
      });

      agendaList.appendChild(itemEl);
    }
  }
  agendaCard.appendChild(agendaList);
  container.appendChild(agendaCard);

  return container;
}

/**
 * Renders a Year View Month Cluster unit (.blocko-month-cluster) adhering to SKIN_PROTOCOL_SPEC.md §4.3
 */
export function renderMonthClusterDOM(
  cluster: MonthClusterContext,
  options?: {
    miniMatrixDays?: MonthMatrixCell[];
    previewHandlers?: MonthPreviewHandlers;
  }
): HTMLElement {
  const el = document.createElement('div');
  el.className = 'blocko-month-cluster';
  el.setAttribute('data-month-id', cluster.month_id);
  el.setAttribute('data-month-preview-active', 'false');

  const ratePct = Math.round(cluster.completion_rate * 100);
  el.style.setProperty('--month-completion-rate', `${ratePct}%`);

  const header = document.createElement('div');
  header.className = 'cluster-header';

  const title = document.createElement('span');
  title.className = 'cluster-title';
  title.textContent = `${cluster.month}月`;

  const badge = document.createElement('span');
  badge.className = 'cluster-badge';
  badge.textContent = `${cluster.total_events} 项`;

  header.appendChild(title);
  header.appendChild(badge);
  el.appendChild(header);

  const miniMatrix = document.createElement('div');
  miniMatrix.className = 'cluster-mini-matrix';
  if (options?.miniMatrixDays) {
    for (const cell of options.miniMatrixDays) {
      if (!cell.isCurrentMonth) continue;
      const dot = document.createElement('span');
      dot.className = 'cluster-mini-day';
      dot.setAttribute('data-date-key', cell.dateKey);
      dot.setAttribute('data-is-today', String(cell.isToday));
      dot.textContent = String(cell.day);
      miniMatrix.appendChild(dot);
    }
  }
  el.appendChild(miniMatrix);

  const previewEl = renderMonthPreviewDOM(
    {
      monthId: cluster.month_id,
      year: cluster.year,
      month: cluster.month,
      totalEvents: cluster.total_events,
      completedEvents: cluster.completed_events,
      events: cluster.events
    },
    options?.previewHandlers
  );
  previewEl.setAttribute('data-preview-active', 'false');
  el.appendChild(previewEl);

  return el;
}

export function formatRRuleText(rrule?: string): string {
  if (!rrule || !rrule.trim()) return '不重复';
  if (rrule.includes('FREQ=DAILY')) return '每天重复';
  if (rrule.includes('BYDAY=MO,TU,WE,TH,FR')) return '工作日 (周一至周五)';
  if (rrule.includes('FREQ=WEEKLY')) return '每周重复';
  if (rrule.includes('FREQ=MONTHLY')) return '每月重复';
  if (rrule.includes('FREQ=YEARLY')) return '每年重复';
  return rrule;
}

export function formatReminderText(reminders?: Array<{ minutes_before: number }>): string {
  if (!reminders || reminders.length === 0) return '无提醒';
  const min = reminders[0]?.minutes_before;
  if (min === undefined || min < 0) return '无提醒';
  if (min === 0) return '正点提醒';
  if (min % 1440 === 0) return `提前 ${min / 1440} 天`;
  if (min % 60 === 0) return `提前 ${min / 60} 小时`;
  return `提前 ${min} 分钟`;
}

/**
 * Renders Event Detail preview DOM adhering to SKIN_PROTOCOL_SPEC.md v4.7
 * Uses unified .part-preview-card root (plus .part-event-detail-preview alias without colliding with .part-slot-preview)
 */
export function renderEventPreviewDOM(slice: EventSlice, handlers?: EventPreviewHandlers): HTMLElement {
  return createEventPreviewCardElement(slice, {
    ...(handlers !== undefined ? { handlers } : {}),
    rootClassName: 'part-preview-card part-event-detail-preview blocko-card',
    active: true
  });
}

function getDefaultPreviewConfig(level: PreviewLevel): InteractivePreviewConfig {
  if (level === 'day') {
    return {
      trigger: 'click',
      anchor_mode: 'drawer_side',
      teleport: true,
      toggle_on_reclick: true
    };
  }
  if (level === 'month') {
    return {
      trigger: 'click',
      anchor_mode: 'viewport_modal',
      teleport: true,
      toggle_on_reclick: true
    };
  }
  return {
    trigger: 'hover_and_focus',
    anchor_mode: 'slice_relative',
    teleport: false,
    toggle_on_reclick: true
  };
}

/**
 * Canvas Topology Host & Dispatcher Bridge adhering to CANVAS_ENGINE_SPEC.md v2.0 & SKIN_PROTOCOL_SPEC.md v4.7
 */
export class CanvasTopologyHost {
  private container: HTMLElement;
  private viewportEl: HTMLElement;
  private worldEl: HTMLElement;
  private dispatcher: Dispatcher;
  private teleportHost: HTMLElement | null = null;
  private ownsViewport = false;
  private ownsTeleportHost = false;
  private manifest: SkinManifest | null = null;
  private viewId: ViewId = 'month';
  private topologyType: TopologyMode = 'linear_grid';
  private previewMachine: PreviewStateMachine;
  private unsubPreview: () => void;
  private abortController: AbortController;
  private historyManager: CanvasHistoryManager;
  private snapThresholdPx: number;
  private freeBoardItems: Map<string, FreeBoardItem> = new Map();
  private slotPool: Map<string, HTMLElement> = new Map();
  private sliceDataMap: Map<string, EventSlice> = new Map();
  private slotDataMap: Map<string, SlotContext> = new Map();
  private monthClusterMap: Map<string, MonthClusterContext> = new Map();
  private customPreviewProvider: ((target: PreviewTarget) => HTMLElement | null) | undefined;
  private onNavigateView: ((targetView: ViewId, context?: { dateKey?: string; monthId?: string }) => void) | undefined;
  private onOpenEdit: ((slice: EventSlice) => void) | undefined;
  private forceTeleportOnce = false;

  private zoom = 1;
  private panX = 0;
  private panY = 0;
  private isDraggingPan = false;
  private panStartPointer = { x: 0, y: 0 };
  private panStartOffset = { x: 0, y: 0 };
  private disposed = false;

  constructor(options: CanvasMountOptions) {
    this.container = options.container;
    this.dispatcher = options.dispatcher;
    this.manifest = options.manifest ?? null;
    this.viewId = options.viewId ?? (options.manifest?.navigation?.default_view as ViewId | undefined) ?? 'month';
    this.onNavigateView = options.onNavigateView;
    this.onOpenEdit = options.onOpenEdit;
    this.customPreviewProvider = options.onPreviewRender;
    this.snapThresholdPx = options.freeBoardOptions?.snapThresholdPx ?? 8;
    this.historyManager = options.freeBoardOptions?.historyManager ?? new CanvasHistoryManager(30);
    this.abortController = new AbortController();
    this.previewMachine = new PreviewStateMachine(options.previewMachineOptions);

    // Initialize viewport + world structure
    const hasViewportClass =
      typeof this.container.className === 'string' &&
      this.container.className.split(/\s+/).includes('blocko-canvas-viewport');

    if (hasViewportClass) {
      this.viewportEl = this.container;
      this.ownsViewport = false;
    } else {
      const vp = document.createElement('div');
      vp.className = 'blocko-canvas-viewport';
      this.container.appendChild(vp);
      this.viewportEl = vp;
      this.ownsViewport = true;
    }

    const existingWorld =
      typeof this.viewportEl.querySelector === 'function'
        ? (this.viewportEl.querySelector('.blocko-canvas-world') as HTMLElement | null)
        : null;
    if (existingWorld) {
      this.worldEl = existingWorld;
    } else {
      const world = document.createElement('div');
      world.className = 'blocko-canvas-world';
      this.viewportEl.appendChild(world);
      this.worldEl = world;
    }

    if (options.enableTeleport !== false) {
      this.ensureTeleportHost();
    }

    this.applyManifestToViewport();

    this.unsubPreview = this.previewMachine.subscribe((snap) => {
      this.syncPreviewStateToDOM(snap);
    });

    this.bindEvents();
  }

  getViewport(): HTMLElement {
    return this.viewportEl;
  }

  getWorld(): HTMLElement {
    return this.worldEl;
  }

  getTeleportHost(): HTMLElement | null {
    return this.teleportHost;
  }

  getTopologyType(): TopologyMode {
    return this.topologyType;
  }

  getHistoryManager(): CanvasHistoryManager {
    return this.historyManager;
  }

  getPreviewSnapshot(): PreviewStateSnapshot {
    return this.previewMachine.getSnapshot();
  }

  setManifest(manifest: SkinManifest, viewId?: ViewId): void {
    this.manifest = manifest;
    if (viewId) {
      this.viewId = viewId;
    } else if (manifest.navigation?.default_view) {
      this.viewId = manifest.navigation.default_view;
    }
    this.applyManifestToViewport();
  }

  setView(viewId: ViewId): void {
    this.viewId = viewId;
    this.closePreview(true);
    this.applyManifestToViewport();
  }

  private getActiveViewDef(): SkinViewDefinition | undefined {
    return this.manifest?.views?.[this.viewId];
  }

  private resolvePreviewConfig(level: PreviewLevel): InteractivePreviewConfig {
    const viewPreview = this.getActiveViewDef()?.preview;
    const base = getDefaultPreviewConfig(level);
    const specific =
      level === 'event'
        ? viewPreview?.event_preview
        : level === 'day'
          ? viewPreview?.day_preview
          : viewPreview?.month_preview;
    const fallback = level === 'event' ? viewPreview?.interactive_preview : undefined;
    return {
      ...base,
      ...(fallback ?? {}),
      ...(specific ?? {})
    };
  }

  private applyManifestToViewport(): void {
    const viewDef = this.getActiveViewDef();
    const rawTopology = viewDef?.topology?.type ?? 'linear_grid';

    if (!(TOPOLOGY_MODES as readonly string[]).includes(rawTopology)) {
      throw new Error(
        `[Topology] 非法画布拓扑模式 "${String(rawTopology)}"，仅支持: ${TOPOLOGY_MODES.join(', ')}`
      );
    }

    this.topologyType = rawTopology;
    const pannable = viewDef?.viewport?.pannable ?? true;

    this.viewportEl.setAttribute('data-skin-id', this.manifest?.id ?? 'default-light');
    this.viewportEl.setAttribute('data-view-id', this.viewId);
    this.viewportEl.setAttribute('data-topology-type', this.topologyType);
    this.viewportEl.setAttribute('data-pannable', String(pannable));
    this.applyViewportTransform();
  }

  private applyViewportTransform(): void {
    this.viewportEl.style.setProperty('--canvas-zoom', String(this.zoom));
    this.viewportEl.style.setProperty('--canvas-pan-x', `${this.panX}px`);
    this.viewportEl.style.setProperty('--canvas-pan-y', `${this.panY}px`);
  }

  private ensureTeleportHost(): void {
    // Scope teleport host strictly per viewport instance so multiple hosts never collide
    const existing =
      typeof this.viewportEl.querySelector === 'function'
        ? (this.viewportEl.querySelector('.blocko-global-preview-host') as HTMLElement | null)
        : null;

    if (existing) {
      this.teleportHost = existing;
      this.ownsTeleportHost = false;
    } else {
      const host = document.createElement('div');
      host.className = 'blocko-global-preview-host';
      host.setAttribute('aria-live', 'polite');
      host.setAttribute('data-preview-active', 'false');
      host.setAttribute('data-preview-state', 'closed');
      this.viewportEl.appendChild(host);
      this.teleportHost = host;
      this.ownsTeleportHost = true;
    }
  }

  private getPanBounds(): 'unlimited' | PanBounds {
    return this.getActiveViewDef()?.viewport?.pan_bounds ?? 'unlimited';
  }

  panBy(dx: number, dy: number, isPointerUp: boolean = false): { x: number; y: number } {
    const viewDef = this.getActiveViewDef();
    if (viewDef?.viewport?.pannable === false) {
      return { x: this.panX, y: this.panY };
    }
    const clamped = clampPanBounds(this.panX + dx, this.panY + dy, this.getPanBounds(), !isPointerUp);
    this.panX = clamped.x;
    this.panY = clamped.y;
    this.applyViewportTransform();
    return { x: this.panX, y: this.panY };
  }

  setPan(x: number, y: number, applyDamping: boolean = false): { x: number; y: number } {
    const clamped = clampPanBounds(x, y, this.getPanBounds(), applyDamping);
    this.panX = clamped.x;
    this.panY = clamped.y;
    this.applyViewportTransform();
    return { x: this.panX, y: this.panY };
  }

  setZoom(zoom: number): number {
    const viewDef = this.getActiveViewDef();
    if (viewDef?.viewport?.zoomable === false) {
      return this.zoom;
    }
    const range = viewDef?.viewport?.zoom_range;
    let next = Number.isFinite(zoom) ? zoom : 1;
    if (range) {
      next = Math.max(range[0], Math.min(range[1], next));
    } else {
      next = Math.max(0.25, Math.min(4, next));
    }
    this.zoom = next;
    this.applyViewportTransform();
    return this.zoom;
  }

  private computeAnchorGeometry(
    anchorEl: HTMLElement | null,
    config: InteractivePreviewConfig
  ): { rect: AnchorRect; placement: string } {
    const offset = config.offset ?? [0, 0];
    if (!anchorEl || typeof anchorEl.getBoundingClientRect !== 'function') {
      return {
        rect: { x: offset[0], y: offset[1], width: 0, height: 0 },
        placement: 'bottom-right'
      };
    }

    const box = anchorEl.getBoundingClientRect();
    const vpBox =
      typeof this.viewportEl.getBoundingClientRect === 'function'
        ? this.viewportEl.getBoundingClientRect()
        : { left: 0, top: 0, width: 1280, height: 800, right: 1280, bottom: 800 };

    const relX = box.left - vpBox.left + offset[0];
    const relY = box.top - vpBox.top + offset[1];
    const vpW = vpBox.width || 1280;
    const vpH = vpBox.height || 800;

    const placeVertical = relY + box.height + 240 > vpH && relY > 240 ? 'top' : 'bottom';
    const placeHorizontal = relX + 300 > vpW && relX > 300 ? 'left' : 'right';
    const placement = `${placeVertical}-${placeHorizontal}`;

    return {
      rect: {
        x: Math.round(relX),
        y: Math.round(relY),
        width: Math.round(box.width),
        height: Math.round(box.height)
      },
      placement
    };
  }

  private injectAnchorProperties(el: HTMLElement, rect: AnchorRect, placement: string, anchorMode: AnchorMode): void {
    el.style.setProperty('--anchor-x', `${rect.x}px`);
    el.style.setProperty('--anchor-y', `${rect.y}px`);
    el.style.setProperty('--anchor-width', `${rect.width}px`);
    el.style.setProperty('--anchor-height', `${rect.height}px`);
    el.setAttribute('data-anchor-placement', placement);
    el.setAttribute('data-anchor-mode', anchorMode);
  }

  private findTargetElement(target: PreviewTarget): HTMLElement | null {
    const className =
      target.level === 'event'
        ? '.blocko-slice'
        : target.level === 'day'
          ? '.blocko-slot'
          : '.blocko-month-cluster';
    const attrName =
      target.level === 'event'
        ? 'data-slice-id'
        : target.level === 'day'
          ? 'data-slot-id'
          : 'data-month-id';

    if (typeof this.worldEl.querySelectorAll === 'function') {
      const nodes = this.worldEl.querySelectorAll(className);
      for (let i = 0; i < nodes.length; i++) {
        const node = nodes[i] as HTMLElement;
        if (node.getAttribute(attrName) === target.targetId) {
          return node;
        }
      }
    }
    return null;
  }

  private buildFallbackPreviewNode(target: PreviewTarget): HTMLElement | null {
    if (this.customPreviewProvider) {
      const custom = this.customPreviewProvider(target);
      if (custom) return custom;
    }

    if (target.level === 'event') {
      const slice = this.sliceDataMap.get(target.targetId);
      if (!slice) return null;
      return renderEventPreviewDOM(slice, {
        onClose: () => this.closePreview(),
        ...(this.onOpenEdit !== undefined ? { onOpenEdit: this.onOpenEdit } : {}),
        onToggleStatus: (s) => this.dispatcher({ type: 'TOGGLE', id: s.entity.id }),
        onPostpone: (s, mins) => this.dispatcher({ type: 'POSTPONE', id: s.entity.id, minutes: mins }),
        onDelete: (s) => this.dispatcher({ type: 'DELETE', id: s.entity.id })
      });
    }

    if (target.level === 'day') {
      const slot = this.slotDataMap.get(target.targetId);
      if (!slot) return null;
      return renderDayPreviewDOM(
        {
          slotId: slot.slot_id,
          dateKey: slot.slot_id,
          events: slot.events
        },
        {
          onClose: () => this.closePreview(),
          ...(this.onOpenEdit !== undefined ? { onOpenEdit: this.onOpenEdit } : {}),
          onToggleStatus: (s) => this.dispatcher({ type: 'TOGGLE', id: s.entity.id })
        }
      );
    }

    const cluster = this.monthClusterMap.get(target.targetId);
    if (!cluster) return null;
    return renderMonthPreviewDOM(
      {
        monthId: cluster.month_id,
        year: cluster.year,
        month: cluster.month,
        totalEvents: cluster.total_events,
        completedEvents: cluster.completed_events,
        events: cluster.events
      },
      {
        onClose: () => this.closePreview(),
        ...(this.onOpenEdit !== undefined ? { onOpenEdit: this.onOpenEdit } : {})
      }
    );
  }

  private clearActiveTargetMarkers(): void {
    if (typeof this.worldEl.querySelectorAll === 'function') {
      this.worldEl.querySelectorAll('[data-preview-active="true"]').forEach((n) => {
        n.setAttribute('data-preview-active', 'false');
        n.setAttribute('data-preview-state', 'closed');
      });
      this.worldEl.querySelectorAll('[data-slot-preview-active="true"]').forEach((n) => {
        n.setAttribute('data-slot-preview-active', 'false');
        n.setAttribute('data-preview-state', 'closed');
      });
      this.worldEl.querySelectorAll('[data-month-preview-active="true"]').forEach((n) => {
        n.setAttribute('data-month-preview-active', 'false');
        n.setAttribute('data-preview-state', 'closed');
      });
    }
  }

  private syncPreviewStateToDOM(snap: PreviewStateSnapshot): void {
    this.viewportEl.setAttribute('data-preview-state', snap.state);
    this.viewportEl.setAttribute('data-preview-active', String(snap.active));

    if (snap.state === 'closed' || !snap.target) {
      this.clearActiveTargetMarkers();
      if (this.teleportHost) {
        this.teleportHost.setAttribute('data-preview-state', 'closed');
        this.teleportHost.setAttribute('data-preview-active', 'false');
        if (typeof this.teleportHost.removeAttribute === 'function') {
          this.teleportHost.removeAttribute('data-preview-level');
          this.teleportHost.removeAttribute('data-anchor-mode');
        }
        clearElementChildren(this.teleportHost);
      }
      return;
    }

    const config = this.resolvePreviewConfig(snap.target.level);
    const targetEl = this.findTargetElement(snap.target);
    const { rect, placement } = this.computeAnchorGeometry(targetEl, config);

    if (targetEl) {
      const attrName =
        snap.target.level === 'day'
          ? 'data-slot-preview-active'
          : snap.target.level === 'month'
            ? 'data-month-preview-active'
            : 'data-preview-active';
      targetEl.setAttribute(attrName, String(snap.active));
      targetEl.setAttribute('data-preview-state', snap.state);
      this.injectAnchorProperties(targetEl, rect, placement, config.anchor_mode);
    }

    if (this.teleportHost) {
      this.teleportHost.setAttribute('data-preview-level', snap.target.level);
      this.teleportHost.setAttribute('data-preview-active', String(snap.active));
      this.teleportHost.setAttribute('data-preview-state', snap.state);
      this.injectAnchorProperties(this.teleportHost, rect, placement, config.anchor_mode);

      // Keep DOM alive during 'closing' so exit animation completes cleanly
      if (snap.state === 'opening' && (config.teleport || this.forceTeleportOnce)) {
        this.forceTeleportOnce = false;
        const previewNode = this.buildFallbackPreviewNode(snap.target);
        if (previewNode) {
          previewNode.setAttribute('data-preview-state', snap.state);
          this.injectAnchorProperties(previewNode, rect, placement, config.anchor_mode);
          clearElementChildren(this.teleportHost);
          this.teleportHost.appendChild(previewNode);
        }
      } else if (snap.state === 'active' || snap.state === 'closing') {
        const child = this.teleportHost.firstChild as HTMLElement | null;
        if (child && typeof child.setAttribute === 'function') {
          child.setAttribute('data-preview-state', snap.state);
        }
      }
    }
  }

  openPreview(target: PreviewTarget, anchorEl?: HTMLElement | null, customNode?: HTMLElement | null): void {
    if (this.disposed) return;
    if (customNode && this.teleportHost) {
      const prevProvider = this.customPreviewProvider;
      this.customPreviewProvider = () => customNode;
      this.forceTeleportOnce = true;
      this.previewMachine.open(target);
      this.customPreviewProvider = prevProvider;
    } else {
      this.previewMachine.open(target);
    }

    if (anchorEl) {
      const config = this.resolvePreviewConfig(target.level);
      const { rect, placement } = this.computeAnchorGeometry(anchorEl, config);
      this.injectAnchorProperties(anchorEl, rect, placement, config.anchor_mode);
      if (this.teleportHost) {
        this.injectAnchorProperties(this.teleportHost, rect, placement, config.anchor_mode);
      }
    }

    if (target.level === 'event') {
      this.dispatcher({ type: 'PREVIEW_EVENT', slice_id: target.targetId });
    } else if (target.level === 'day') {
      this.dispatcher({ type: 'PREVIEW_DAY', slot_id: target.targetId });
    } else {
      this.dispatcher({ type: 'PREVIEW_MONTH', month_id: target.targetId });
    }
  }

  closePreview(immediate: boolean = false): void {
    if (this.disposed) return;
    if (immediate) {
      this.previewMachine.retract();
      this.previewMachine.notifyAnimationEnd();
    } else {
      this.previewMachine.retract();
    }
    this.dispatcher({ type: 'CLOSE_PREVIEW' });
  }

  notifyPreviewAnimationEnd(): void {
    this.previewMachine.notifyAnimationEnd();
  }

  private handleDelegatedClick(e: Event): void {
    const target = e.target as HTMLElement | null;
    if (!target || typeof target.closest !== 'function') return;

    // 1. Check semantic action buttons first (works in both worldEl and teleportHost)
    const actionBtn = target.closest('[data-action]') as HTMLElement | null;
    if (actionBtn) {
      const actionType = actionBtn.getAttribute('data-action');
      if (actionType === 'close-preview') {
        e.stopPropagation();
        this.closePreview();
        return;
      }

      const entityContainer =
        (actionBtn.closest('[data-entity-id]') as HTMLElement | null) ??
        (actionBtn.closest('.blocko-slice') as HTMLElement | null);
      const entityId = entityContainer?.getAttribute('data-entity-id');

      if (entityId) {
        if (actionType === 'toggle') {
          e.stopPropagation();
          this.dispatcher({ type: 'TOGGLE', id: entityId });
          return;
        }
        if (actionType === 'delete') {
          e.stopPropagation();
          this.dispatcher({ type: 'DELETE', id: entityId });
          return;
        }
        if (actionType === 'postpone') {
          e.stopPropagation();
          const minsRaw = Number(actionBtn.getAttribute('data-postpone-mins') ?? '15');
          const mins = Number.isFinite(minsRaw) && minsRaw > 0 ? minsRaw : 15;
          this.dispatcher({ type: 'POSTPONE', id: entityId, minutes: mins });
          return;
        }
        if (actionType === 'edit') {
          e.stopPropagation();
          const sliceId = entityContainer?.getAttribute('data-slice-id') ?? '';
          const slice = this.sliceDataMap.get(sliceId);
          if (slice && this.onOpenEdit) {
            this.onOpenEdit(slice);
          }
          return;
        }
      }
    }

    // 2. Check click-triggered 3-level previews (event > day > month)
    const sliceEl = target.closest('.blocko-slice') as HTMLElement | null;
    if (sliceEl) {
      const sliceId = sliceEl.getAttribute('data-slice-id');
      const cfg = this.resolvePreviewConfig('event');
      if (sliceId && cfg.trigger === 'click') {
        e.stopPropagation();
        this.clearActiveTargetMarkers();
        this.previewMachine.handleToggleClick({ level: 'event', targetId: sliceId }, cfg.toggle_on_reclick ?? true);
        this.dispatcher({ type: 'PREVIEW_EVENT', slice_id: sliceId });
      }
      return;
    }

    const slotEl = target.closest('.blocko-slot') as HTMLElement | null;
    if (slotEl) {
      const slotId = slotEl.getAttribute('data-slot-id');
      const cfg = this.resolvePreviewConfig('day');
      if (slotId && cfg.trigger === 'click') {
        this.clearActiveTargetMarkers();
        this.previewMachine.handleToggleClick({ level: 'day', targetId: slotId }, cfg.toggle_on_reclick ?? true);
        this.dispatcher({ type: 'PREVIEW_DAY', slot_id: slotId });
      }
      return;
    }

    const clusterEl = target.closest('.blocko-month-cluster') as HTMLElement | null;
    if (clusterEl) {
      const monthId = clusterEl.getAttribute('data-month-id');
      const cfg = this.resolvePreviewConfig('month');
      if (monthId && cfg.trigger === 'click') {
        this.clearActiveTargetMarkers();
        this.previewMachine.handleToggleClick({ level: 'month', targetId: monthId }, cfg.toggle_on_reclick ?? true);
        this.dispatcher({ type: 'PREVIEW_MONTH', month_id: monthId });
      }
    }
  }

  private handleDelegatedDoubleClick(e: Event): void {
    const target = e.target as HTMLElement | null;
    if (!target || typeof target.closest !== 'function') return;

    this.previewMachine.notifyDoubleClick();

    const jump = this.getActiveViewDef()?.navigation_jump;
    if (!jump || jump.enabled === false || jump.trigger !== 'dblclick') return;

    const slotEl = target.closest('.blocko-slot') as HTMLElement | null;
    if (slotEl) {
      const dateKey = slotEl.getAttribute('data-slot-id') ?? undefined;
      this.closePreview(true);
      this.onNavigateView?.(jump.target_view, dateKey ? { dateKey } : undefined);
      return;
    }

    const clusterEl = target.closest('.blocko-month-cluster') as HTMLElement | null;
    if (clusterEl) {
      const monthId = clusterEl.getAttribute('data-month-id') ?? undefined;
      this.closePreview(true);
      this.onNavigateView?.(jump.target_view, monthId ? { monthId } : undefined);
    }
  }

  private bindEvents(): void {
    const { signal } = this.abortController;

    const attachDelegation = (root: HTMLElement) => {
      root.addEventListener('click', (e) => this.handleDelegatedClick(e), { signal });
    };

    attachDelegation(this.worldEl);
    if (this.teleportHost && this.teleportHost !== this.worldEl) {
      attachDelegation(this.teleportHost);
      this.teleportHost.addEventListener(
        'animationend',
        () => {
          this.previewMachine.notifyAnimationEnd();
        },
        { signal }
      );
    }

    this.worldEl.addEventListener('dblclick', (e) => this.handleDelegatedDoubleClick(e), { signal });

    // Hover & focus activation when configured
    this.worldEl.addEventListener(
      'mouseenter',
      (e) => {
        const target = e.target as HTMLElement | null;
        const sliceEl = target?.closest?.('.blocko-slice') as HTMLElement | null;
        if (!sliceEl) return;
        const cfg = this.resolvePreviewConfig('event');
        if (cfg.trigger === 'hover_and_focus') {
          const sliceId = sliceEl.getAttribute('data-slice-id');
          if (sliceId) {
            this.previewMachine.open({ level: 'event', targetId: sliceId });
          } else {
            sliceEl.setAttribute('data-preview-active', 'true');
          }
        }
      },
      { capture: true, signal }
    );

    this.worldEl.addEventListener(
      'mouseleave',
      (e) => {
        const target = e.target as HTMLElement | null;
        const sliceEl = target?.closest?.('.blocko-slice') as HTMLElement | null;
        if (!sliceEl) return;
        const cfg = this.resolvePreviewConfig('event');
        if (cfg.trigger === 'hover_and_focus') {
          this.previewMachine.retract();
          sliceEl.setAttribute('data-preview-active', 'false');
        }
      },
      { capture: true, signal }
    );

    this.worldEl.addEventListener(
      'focusin',
      (e) => {
        const target = e.target as HTMLElement | null;
        const sliceEl = target?.closest?.('.blocko-slice') as HTMLElement | null;
        if (!sliceEl) return;
        const cfg = this.resolvePreviewConfig('event');
        if (cfg.trigger === 'hover_and_focus') {
          const sliceId = sliceEl.getAttribute('data-slice-id');
          if (sliceId) {
            this.previewMachine.open({ level: 'event', targetId: sliceId });
          }
        }
      },
      { signal }
    );

    this.viewportEl.addEventListener(
      'keydown',
      (e: Event) => {
        const ke = e as KeyboardEvent;
        if (ke.key === 'Escape') {
          this.closePreview();
        }
      },
      { signal }
    );

    // Viewport pan runtime (CANVAS_ENGINE_SPEC.md §2.4)
    this.viewportEl.addEventListener(
      'pointerdown',
      (e: Event) => {
        const pe = e as PointerEvent;
        const viewDef = this.getActiveViewDef();
        if (viewDef?.viewport?.pannable === false) return;
        const target = pe.target as HTMLElement | null;
        if (target?.closest?.('.blocko-slice, .blocko-global-preview-host, button, input')) {
          return;
        }
        this.isDraggingPan = true;
        this.panStartPointer = { x: pe.clientX ?? 0, y: pe.clientY ?? 0 };
        this.panStartOffset = { x: this.panX, y: this.panY };
      },
      { signal }
    );

    this.viewportEl.addEventListener(
      'pointermove',
      (e: Event) => {
        if (!this.isDraggingPan) return;
        const pe = e as PointerEvent;
        const dx = (pe.clientX ?? 0) - this.panStartPointer.x;
        const dy = (pe.clientY ?? 0) - this.panStartPointer.y;
        this.setPan(this.panStartOffset.x + dx, this.panStartOffset.y + dy, true);
      },
      { signal }
    );

    const endPan = () => {
      if (!this.isDraggingPan) return;
      this.isDraggingPan = false;
      this.setPan(this.panX, this.panY, false);
    };

    this.viewportEl.addEventListener('pointerup', endPan, { signal });
    this.viewportEl.addEventListener('pointercancel', endPan, { signal });
  }

  /**
   * Mounts slots into the world container (or explicit targetContainer) with topology-specific layout and node pooling.
   */
  public mountSlots(slots: SlotContext[], targetContainer: HTMLElement = this.worldEl): void {
    const viewDef = this.getActiveViewDef();
    const radiusPx = viewDef?.topology?.radius_px ?? 220;
    const centerOffset = viewDef?.topology?.center_offset ?? [0, 0];
    const cx = radiusPx + centerOffset[0];
    const cy = radiusPx + centerOffset[1];

    // Linear grid dynamic row count (--month-rows) & flow grid placement
    let flowLayoutMap: Map<string, { column: number; row: number; colSpan: number }> | null = null;
    if (this.topologyType === 'linear_grid') {
      const rows = Math.max(1, Math.ceil(slots.length / 7));
      targetContainer.style.setProperty('--month-rows', String(rows));

      const flowLayout = calculateFlowGridLayout(
        slots.map(s => ({ id: s.slot_id, colSpan: 1 })),
        48
      );
      flowLayoutMap = new Map(flowLayout.map(item => [item.id, item]));
    }

    // Reuse pooled slot elements when mounting into worldEl
    const isDefaultWorld = targetContainer === this.worldEl;
    clearElementChildren(targetContainer);

    const nextIds = new Set<string>();
    const totalSlots = Math.max(1, slots.length);

    for (let idx = 0; idx < slots.length; idx++) {
      const slot = slots[idx]!;
      nextIds.add(slot.slot_id);
      this.slotDataMap.set(slot.slot_id, slot);
      for (const slice of slot.events) {
        this.sliceDataMap.set(slice.slice_id, slice);
      }

      // Reuse pooled wrapper or create fresh slot DOM
      const slotEl = renderSlotDOM(slot);
      if (isDefaultWorld) {
        this.slotPool.set(slot.slot_id, slotEl);
      }

      if (flowLayoutMap) {
        const placed = flowLayoutMap.get(slot.slot_id);
        if (placed) {
          slotEl.style.setProperty('--flow-col', String(placed.column));
          slotEl.style.setProperty('--flow-row', String(placed.row));
          slotEl.style.setProperty('--flow-col-span', String(placed.colSpan));
        }
      }

      if (this.topologyType === 'radial_ring') {
        const angle =
          this.viewId === 'week'
            ? PolarGeometryEngine.dayOfWeekToAngle(idx)
            : this.viewId === 'month'
              ? PolarGeometryEngine.monthDayToAngle(idx + 1, totalSlots)
              : (idx / totalSlots) * 360;

        const pt = PolarGeometryEngine.polarToCartesian(cx, cy, radiusPx, angle);
        slotEl.style.setProperty('--polar-angle', `${angle}deg`);
        slotEl.style.setProperty('--polar-radius', `${radiusPx}px`);
        slotEl.style.setProperty('--polar-x', `${Math.round(pt.x)}px`);
        slotEl.style.setProperty('--polar-y', `${Math.round(pt.y)}px`);
        slotEl.style.position = 'absolute';
        slotEl.style.left = `${Math.round(pt.x)}px`;
        slotEl.style.top = `${Math.round(pt.y)}px`;
        slotEl.style.transform = `translate(-50%, -50%) rotate(${angle}deg)`;

        // Radial lane offsets for slices inside radial_ring
        if (typeof slotEl.querySelectorAll === 'function') {
          const sliceNodes = slotEl.querySelectorAll('.blocko-slice');
          sliceNodes.forEach((sNode) => {
            const elNode = sNode as HTMLElement;
            const laneIdx = Number(elNode.style.getPropertyValue('--lane-index') || '0');
            elNode.style.setProperty('--polar-lane-radius', `${radiusPx + laneIdx * 24}px`);
          });
        }
      } else if (this.topologyType === 'free_board') {
        const existingItem = this.freeBoardItems.get(slot.slot_id);
        const col = idx % 7;
        const row = Math.floor(idx / 7);
        const box: BoundingBox = existingItem?.box ?? {
          x: col * 180 + 16,
          y: row * 140 + 16,
          width: 164,
          height: 124
        };
        this.freeBoardItems.set(slot.slot_id, {
          id: slot.slot_id,
          box,
          zIndex: existingItem?.zIndex ?? idx + 1,
          element: slotEl
        });
        this.applyFreeBoardBoxToElement(slotEl, box, existingItem?.zIndex ?? idx + 1);
      }

      targetContainer.appendChild(slotEl);
    }

    if (isDefaultWorld) {
      for (const pooledId of Array.from(this.slotPool.keys())) {
        if (!nextIds.has(pooledId)) {
          this.slotPool.delete(pooledId);
        }
      }
    }
  }

  /**
   * Mounts Year View Month Clusters into world container (supporting linear_grid & radial_ring)
   */
  public mountMonthClusters(
    clusters: MonthClusterContext[],
    targetContainer: HTMLElement = this.worldEl
  ): void {
    const viewDef = this.getActiveViewDef();
    const radiusPx = viewDef?.topology?.radius_px ?? 240;
    const centerOffset = viewDef?.topology?.center_offset ?? [0, 0];
    const cx = radiusPx + centerOffset[0];
    const cy = radiusPx + centerOffset[1];

    clearElementChildren(targetContainer);

    for (const cluster of clusters) {
      this.monthClusterMap.set(cluster.month_id, cluster);
      for (const slice of cluster.events) {
        this.sliceDataMap.set(slice.slice_id, slice);
      }
      const clusterEl = renderMonthClusterDOM(cluster);

      if (this.topologyType === 'radial_ring') {
        const angle = PolarGeometryEngine.monthToYearAngle(cluster.month);
        const pt = PolarGeometryEngine.polarToCartesian(cx, cy, radiusPx, angle);
        clusterEl.style.setProperty('--polar-angle', `${angle}deg`);
        clusterEl.style.setProperty('--polar-radius', `${radiusPx}px`);
        clusterEl.style.position = 'absolute';
        clusterEl.style.left = `${Math.round(pt.x)}px`;
        clusterEl.style.top = `${Math.round(pt.y)}px`;
        clusterEl.style.transform = 'translate(-50%, -50%)';
      }

      targetContainer.appendChild(clusterEl);
    }
  }

  private applyFreeBoardBoxToElement(el: HTMLElement, box: BoundingBox, zIndex: number): void {
    el.style.position = 'absolute';
    el.style.left = `${box.x}px`;
    el.style.top = `${box.y}px`;
    el.style.width = `${box.width}px`;
    el.style.height = `${box.height}px`;
    el.style.zIndex = String(zIndex);
    el.style.setProperty('--anchor-x', `${box.x}px`);
    el.style.setProperty('--anchor-y', `${box.y}px`);
    el.style.setProperty('--anchor-width', `${box.width}px`);
    el.style.setProperty('--anchor-height', `${box.height}px`);
  }

  /**
   * Mounts explicit free_board items with absolute (x, y, width, height, zIndex) coordinates
   */
  public mountFreeBoardItems(items: FreeBoardItem[], targetContainer: HTMLElement = this.worldEl): HTMLElement[] {
    this.freeBoardItems.clear();
    clearElementChildren(targetContainer);
    const mounted: HTMLElement[] = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i]!;
      const el = item.element ?? document.createElement('div');
      if (!el.className) {
        el.className = 'blocko-slot blocko-freeboard-item';
      }
      el.setAttribute('data-slot-id', item.id);
      const zIndex = item.zIndex ?? i + 1;
      this.applyFreeBoardBoxToElement(el, item.box, zIndex);
      this.freeBoardItems.set(item.id, { ...item, zIndex, element: el });
      targetContainer.appendChild(el);
      mounted.push(el);
    }
    return mounted;
  }

  /**
   * Moves a free_board item using magnetic snap, AABB collision detection, and CanvasHistoryManager
   */
  public moveFreeBoardItem(
    id: string,
    targetX: number,
    targetY: number,
    options?: { allowOverlap?: boolean }
  ): BoundingBox | null {
    const item = this.freeBoardItems.get(id);
    if (!item) return null;

    const refs: BoundingBox[] = [];
    for (const [otherId, other] of this.freeBoardItems.entries()) {
      if (otherId !== id) refs.push(other.box);
    }

    const candidate: BoundingBox = {
      x: targetX,
      y: targetY,
      width: item.box.width,
      height: item.box.height
    };
    const snapped = calculateMagneticSnap(candidate, refs, this.snapThresholdPx);
    const nextBox: BoundingBox = {
      x: snapped.x,
      y: snapped.y,
      width: item.box.width,
      height: item.box.height
    };

    if (!options?.allowOverlap) {
      const collides = refs.some(ref => checkAABBCollision(nextBox, ref));
      if (collides) {
        return null;
      }
    }

    const prevBox = { ...item.box };
    item.box = nextBox;
    if (item.element) {
      this.applyFreeBoardBoxToElement(item.element, nextBox, item.zIndex ?? 1);
    }

    this.historyManager.push({
      type: 'MOVE',
      blockId: id,
      before: {
        id,
        type: 'event_card',
        x: prevBox.x,
        y: prevBox.y,
        width: prevBox.width,
        height: prevBox.height,
        z_index: item.zIndex ?? 1,
        flow_col_span: 12,
        content: {},
        created_at: 0,
        updated_at: Date.now(),
        is_deleted: 0
      },
      after: {
        id,
        type: 'event_card',
        x: nextBox.x,
        y: nextBox.y,
        width: nextBox.width,
        height: nextBox.height,
        z_index: item.zIndex ?? 1,
        flow_col_span: 12,
        content: {},
        created_at: 0,
        updated_at: Date.now(),
        is_deleted: 0
      },
      timestamp: Date.now()
    });

    return nextBox;
  }

  public destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.abortController.abort();
    this.unsubPreview();
    this.previewMachine.dispose();
    this.slotPool.clear();
    this.freeBoardItems.clear();
    this.sliceDataMap.clear();
    this.slotDataMap.clear();
    this.monthClusterMap.clear();

    if (this.ownsTeleportHost && this.teleportHost && typeof this.teleportHost.remove === 'function') {
      this.teleportHost.remove();
    }
    if (this.ownsViewport && typeof this.viewportEl.remove === 'function') {
      this.viewportEl.remove();
    }
    this.teleportHost = null;
  }
}
