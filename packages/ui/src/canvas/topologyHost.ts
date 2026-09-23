import type { SlotContext, EventSlice, Dispatcher } from '@blocko/core';

export interface CanvasMountOptions {
  container: HTMLElement;
  dispatcher: Dispatcher;
  enableTeleport?: boolean;
}

export interface RenderSliceOptions {
  showToggle?: boolean;
  showPreview?: boolean;
}

/**
 * Renders a single normalized EventSlice adhering to SKIN_PROTOCOL_SPEC.md v4.6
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
  el.setAttribute('data-anchor-placement', 'bottom-right');

  // CSS variables injection (0.0 ~ 1.0 ratios and layout variables)
  el.style.setProperty('--start-ratio', String(slice.geometry.start_ratio));
  el.style.setProperty('--duration-ratio', String(slice.geometry.duration_ratio));
  el.style.setProperty('--lane-index', String(slice.geometry.lane_index));
  el.style.setProperty('--lane-total', String(slice.geometry.lane_total));
  if (slice.entity.color) {
    el.style.setProperty('--entity-color', slice.entity.color);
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

  // Primitive 6: Interactive preview card slot
  const previewCard = document.createElement('div');
  previewCard.className = 'part-preview-card';
  previewCard.setAttribute('role', 'dialog');
  previewCard.innerHTML = `
    <div class="preview-inner">
      <div class="preview-header">
        <span class="preview-tag-badge">${slice.entity.tags?.[0] || (slice.entity.type === 'task' ? '待办' : '日程')}</span>
        <span class="preview-status-badge ${slice.entity.status}">${slice.entity.status === 'completed' ? '已完成' : '进行中'}</span>
      </div>
      <h4 class="preview-title">${slice.entity.title}</h4>
      <div class="preview-time-bar">
        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
        <span>${slice.geometry.time_text}</span>
      </div>
      ${slice.entity.excerpt ? `<p class="preview-excerpt">${slice.entity.excerpt}</p>` : ''}
      <div class="preview-actions">
        <button class="preview-btn" data-action="toggle">${slice.entity.status === 'completed' ? '标记未完' : '标记完成'}</button>
        <button class="preview-btn danger" data-action="delete">删除</button>
      </div>
    </div>
  `;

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
    el.appendChild(previewCard);
  }

  return el;
}

/**
 * Renders a standard Slot container adhering to SKIN_PROTOCOL_SPEC.md v4.6
 */
export function renderSlotDOM(slot: SlotContext): HTMLElement {
  const slotEl = document.createElement('div');
  slotEl.className = 'blocko-slot';
  slotEl.setAttribute('data-slot-id', slot.slot_id);
  slotEl.setAttribute('data-is-today', String(slot.summary.is_today));
  slotEl.setAttribute('data-has-urgent', String(slot.summary.has_urgent));
  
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
    const sliceEl = renderSliceDOM(slice);
    sliceContainer.appendChild(sliceEl);
  }
  slotEl.appendChild(sliceContainer);

  // 3. Slot Popover slot for macro summary
  const popover = document.createElement('div');
  popover.className = 'blocko-slot-popover';
  popover.setAttribute('role', 'tooltip');
  slotEl.appendChild(popover);

  return slotEl;
}

/**
 * Canvas Topology Host & Dispatcher Bridge adhering to CANVAS_ENGINE_SPEC.md v2.0
 */
export class CanvasTopologyHost {
  private container: HTMLElement;
  private dispatcher: Dispatcher;
  private teleportHost: HTMLElement | null = null;

  constructor(options: CanvasMountOptions) {
    this.container = options.container;
    this.dispatcher = options.dispatcher;

    if (options.enableTeleport !== false) {
      this.ensureTeleportHost();
    }

    this.bindEvents();
  }

  private ensureTeleportHost(): void {
    let host = document.querySelector('.blocko-global-preview-host') as HTMLElement;
    if (!host) {
      host = document.createElement('div');
      host.className = 'blocko-global-preview-host';
      host.setAttribute('aria-live', 'polite');
      document.body.appendChild(host);
    }
    this.teleportHost = host;
  }

  private bindEvents(): void {
    // Delegated event listener for user interactions (Action Dispatcher)
    this.container.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      if (!target) return;

      const actionBtn = target.closest('[data-action]') as HTMLElement;
      if (!actionBtn) return;

      const actionType = actionBtn.getAttribute('data-action');
      const sliceEl = actionBtn.closest('.blocko-slice') as HTMLElement;
      const entityId = sliceEl?.getAttribute('data-entity-id');

      if (!entityId) return;

      if (actionType === 'toggle') {
        e.stopPropagation();
        this.dispatcher({ type: 'TOGGLE', id: entityId });
      } else if (actionType === 'delete') {
        e.stopPropagation();
        this.dispatcher({ type: 'DELETE', id: entityId });
      }
    });

    // Delegated hover/focus for preview activation
    this.container.addEventListener('mouseenter', (e) => {
      const target = e.target as HTMLElement;
      const sliceEl = target?.closest?.('.blocko-slice') as HTMLElement;
      if (sliceEl) {
        sliceEl.setAttribute('data-preview-active', 'true');
      }
    }, true);

    this.container.addEventListener('mouseleave', (e) => {
      const target = e.target as HTMLElement;
      const sliceEl = target?.closest?.('.blocko-slice') as HTMLElement;
      if (sliceEl) {
        sliceEl.setAttribute('data-preview-active', 'false');
      }
    }, true);
  }

  /**
   * Mounts slots into the viewport container
   */
  public mountSlots(slots: SlotContext[], targetContainer: HTMLElement = this.container): void {
    targetContainer.innerHTML = '';
    for (const slot of slots) {
      const slotEl = renderSlotDOM(slot);
      targetContainer.appendChild(slotEl);
    }
  }
}
