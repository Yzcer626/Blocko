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
  dayCardHeader.innerHTML = `
    <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
    <h3>当日详情与中国历法</h3>
  `;

  // Close button
  const closeBtn = document.createElement('button');
  closeBtn.className = 'part-preview-close';
  closeBtn.setAttribute('data-action', 'close-preview');
  closeBtn.setAttribute('title', '关闭预览');
  closeBtn.innerHTML = `
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
  `;
  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    handlers?.onClose?.();
  });
  dayCardHeader.appendChild(closeBtn);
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
  agendaCardHeader.innerHTML = `
    <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
    <h3 class="part-agenda-title">${ctx.dateKey} 日程列表</h3>
  `;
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
      if (slice.entity.tags?.[0]) {
        const tag = document.createElement('span');
        tag.className = `part-tag cat-${slice.entity.tags[0]}`;
        const catMap: Record<string, string> = { work: '工作', life: '生活', dev: '开发', health: '健康' };
        tag.textContent = catMap[slice.entity.tags[0]] || slice.entity.tags[0];
        tagsEl.appendChild(tag);
      }

      itemEl.appendChild(metaDiv);
      itemEl.appendChild(tagsEl);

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
  monthCardHeader.innerHTML = `
    <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
    <h3>${ctx.year}年${ctx.month}月 概览</h3>
  `;

  // Close button
  const closeBtn = document.createElement('button');
  closeBtn.className = 'part-preview-close';
  closeBtn.setAttribute('data-action', 'close-preview');
  closeBtn.setAttribute('title', '关闭预览');
  closeBtn.innerHTML = `
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
  `;
  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    handlers?.onClose?.();
  });
  monthCardHeader.appendChild(closeBtn);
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
  statsEl.innerHTML = `
    <span class="part-stat-total">总日程: ${ctx.totalEvents} 项</span>
    <span class="part-stat-completed">已完成: ${completed} 项 (${rate}%)</span>
  `;
  monthCard.appendChild(statsEl);
  container.appendChild(monthCard);

  // Card 2: Month Agenda List
  const agendaCard = document.createElement('div');
  agendaCard.className = 'part-month-agenda-card blocko-card';

  const agendaCardHeader = document.createElement('div');
  agendaCardHeader.className = 'card-header';
  agendaCardHeader.innerHTML = `
    <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
    <h3>${ctx.month}月日程列表</h3>
  `;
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

      const titleSpan = document.createElement('span');
      titleSpan.className = 'part-title';
      titleSpan.textContent = slice.entity.title;

      const timeElem = document.createElement('time');
      timeElem.className = 'part-time';
      timeElem.textContent = slice.geometry.time_text;

      metaDiv.appendChild(titleSpan);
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
 * Renders Event Detail preview DOM adhering to SKIN_PROTOCOL_SPEC v4.7
 */
export function renderEventPreviewDOM(slice: EventSlice, handlers?: EventPreviewHandlers): HTMLElement {
  const container = document.createElement('div');
  container.className = 'part-slot-preview part-event-detail-preview';
  container.setAttribute('role', 'dialog');
  container.setAttribute('data-preview-level', 'event');
  container.setAttribute('data-preview-active', 'true');
  container.setAttribute('data-entity-id', slice.entity.id);

  const card = document.createElement('div');
  card.className = 'part-preview-card blocko-card';

  const cardHeader = document.createElement('div');
  cardHeader.className = 'card-header';
  cardHeader.innerHTML = `
    <svg class="section-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
    <h3>日程详情</h3>
  `;

  const closeBtn = document.createElement('button');
  closeBtn.className = 'part-preview-close';
  closeBtn.setAttribute('data-action', 'close-preview');
  closeBtn.setAttribute('title', '关闭预览');
  closeBtn.innerHTML = `
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
  `;
  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    handlers?.onClose?.();
  });
  cardHeader.appendChild(closeBtn);
  card.appendChild(cardHeader);

  const inner = document.createElement('div');
  inner.className = 'preview-inner';

  const catTag = slice.entity.tags?.[0] || 'work';
  const catMap: Record<string, string> = { work: '工作', life: '生活', dev: '开发', health: '健康' };

  const rawRRule = (slice.entity.metadata?.rrule as string) || undefined;
  const rawReminders = (slice.entity.metadata?.reminders as Array<{ minutes_before: number }>) || undefined;
  const rawNotes = (slice.entity.metadata?.notes as string) ?? slice.entity.excerpt;
  const notesText = rawNotes && rawNotes.trim().length > 0 ? rawNotes.trim() : '无';

  const rruleText = formatRRuleText(rawRRule);
  const reminderText = formatReminderText(rawReminders);

  inner.innerHTML = `
    <div class="preview-header">
      <span class="preview-tag-badge cat-${catTag}">${catMap[catTag] || catTag}</span>
      <span class="preview-status-badge ${slice.entity.status}">${slice.entity.status === 'completed' ? '已完成' : '进行中'}</span>
    </div>
    <h4 class="preview-title">${slice.entity.title}</h4>
    <div class="preview-time-bar">
      <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
      <span>${slice.geometry.time_text}</span>
    </div>
    <div class="preview-meta-section">
      <div class="preview-meta-row">
        <span class="meta-label">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
          重复规则
        </span>
        <span class="meta-value">${rruleText}</span>
      </div>
      <div class="preview-meta-row">
        <span class="meta-label">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
          提前提醒
        </span>
        <span class="meta-value">${reminderText}</span>
      </div>
    </div>
    <div class="preview-notes-section">
      <div class="notes-header">
        <span class="notes-label">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><polyline points="10 9 9 9 8 9"/></svg>
          详细备注
        </span>
      </div>
      <div class="preview-notes-body ${notesText === '无' ? 'is-empty' : ''}">${notesText}</div>
    </div>
    <div class="preview-actions">
      <button class="btn btn-primary preview-btn btn-toggle" data-action="toggle">${slice.entity.status === 'completed' ? '标记未完' : '标记完成'}</button>
      <button class="btn btn-secondary preview-btn btn-edit" data-action="edit">编辑详情</button>
      <button class="btn btn-danger preview-btn btn-delete" data-action="delete">删除</button>
    </div>
  `;

  inner.querySelector('[data-action="toggle"]')?.addEventListener('click', () => {
    handlers?.onToggleStatus?.(slice);
  });
  inner.querySelector('[data-action="edit"]')?.addEventListener('click', () => {
    handlers?.onOpenEdit?.(slice);
  });
  inner.querySelector('[data-action="delete"]')?.addEventListener('click', () => {
    handlers?.onDelete?.(slice);
  });

  card.appendChild(inner);
  container.appendChild(card);
  return container;
}
