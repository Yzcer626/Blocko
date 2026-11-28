import type { EventSlice, MonthClusterContext, SlotContext } from '@blocko/core';
import type { MonthMatrixCell } from '../../views/monthMatrix';
import { createEventPreviewCardElement, renderDayPreviewDOM, renderMonthPreviewDOM } from './previews';
import { createActionToggleButton, isSafeCssColor } from './svgIcons';
import type { MonthPreviewHandlers, RenderSliceOptions, RenderSlotOptions } from './types';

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
  const toggleBtn = createActionToggleButton(slice.entity.status === 'completed');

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
