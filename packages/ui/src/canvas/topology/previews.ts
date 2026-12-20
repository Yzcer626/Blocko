import type { EventSlice } from '@blocko/core';
import { formatRRuleText } from '../../views/recurrence';
export { formatRRuleText } from '../../views/recurrence';
import {
  createActionToggleButton,
  createBellIcon,
  createCalendarIcon,
  createCardHeader,
  createChecklistIcon,
  createClockIcon,
  createNotesIcon,
  createRepeatIcon
} from './svgIcons';
import type {
  DayPreviewContext,
  DayPreviewHandlers,
  EventPreviewHandlers,
  MonthPreviewContext,
  MonthPreviewHandlers
} from './types';

const CATEGORY_LABELS: Record<string, string> = {
  work: '工作',
  life: '生活',
  dev: '开发',
  health: '健康',
  study: '学习'
};

function formatCategoryBadge(rawTag: string): { safeClass: string; label: string } {
  const safeClass = rawTag.replace(/[^a-zA-Z0-9_-]/g, '') || 'custom';
  return {
    safeClass,
    label: CATEGORY_LABELS[rawTag] || rawTag
  };
}

function buildCategoryBadgeText(
  rawTag: string | undefined,
  type: 'event' | 'task' | undefined
): { safeClass: string; label: string } {
  if (!rawTag) {
    return {
      safeClass: 'default',
      label: type === 'task' ? '待办' : '日程'
    };
  }
  return formatCategoryBadge(rawTag);
}

export function formatReminderText(reminders?: Array<{ minutes_before: number }>): string {
  const offsets = new Set(reminders?.map(item => item.minutes_before).filter(min => Number.isInteger(min) && min >= 0));
  return [...offsets].sort((a, b) => a - b).map(min => {
    if (min === 0) return '正点提醒';
    if (min % 1440 === 0) return `提前 ${min / 1440} 天`;
    if (min % 60 === 0) return `提前 ${min / 60} 小时`;
    return `提前 ${min} 分钟`;
  }).join('、') || '无提醒';
}

function createMetaRow(icon: Element, labelText: string, valueText: string): HTMLDivElement {
  const row = document.createElement('div');
  row.className = 'preview-meta-row';
  const label = document.createElement('span');
  label.className = 'meta-label';
  label.appendChild(icon as unknown as Node);
  label.appendChild(document.createTextNode(` ${labelText}`));
  const value = document.createElement('span');
  value.className = 'meta-value';
  value.textContent = valueText;
  row.appendChild(label);
  row.appendChild(value);
  return row;
}

function createPreviewActionButton(
  className: string,
  action: string,
  label: string,
  onClick?: () => void
): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.className = className;
  btn.setAttribute('data-action', action);
  btn.textContent = label;
  if (onClick) {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
  }
  return btn;
}

export function createEventPreviewCardElement(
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

  card.appendChild(
    createCardHeader(createClockIcon(16), '日程详情', {
      showClose: true,
      onClose: options?.handlers?.onClose
    })
  );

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
  const timezone = slice.entity.metadata?.['timezone'];
  metaSection.appendChild(createMetaRow(createRepeatIcon(), '重复规则', formatRRuleText(rawRRule, typeof timezone === 'string' ? timezone : undefined)));
  metaSection.appendChild(createMetaRow(createBellIcon(), '提前提醒', formatReminderText(rawReminders)));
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
  const handlers = options?.handlers;
  const toggleBtn = createPreviewActionButton(
    'btn btn-primary preview-btn btn-toggle',
    'toggle',
    slice.entity.status === 'completed' ? '标记未完' : '标记完成',
    handlers?.onToggleStatus ? () => handlers.onToggleStatus?.(slice) : undefined
  );
  const editBtn = createPreviewActionButton(
    'btn btn-secondary preview-btn btn-edit',
    'edit',
    '编辑详情',
    handlers?.onOpenEdit ? () => handlers.onOpenEdit?.(slice) : undefined
  );
  const postponeBtn = createPreviewActionButton(
    'btn btn-secondary preview-btn btn-postpone',
    'postpone',
    '顺延15分',
    handlers?.onPostpone ? () => handlers.onPostpone?.(slice, 15) : undefined
  );
  postponeBtn.setAttribute('data-postpone-mins', '15');
  const deleteBtn = createPreviewActionButton(
    'btn btn-danger preview-btn btn-delete',
    'delete',
    '删除',
    handlers?.onDelete ? () => handlers.onDelete?.(slice) : undefined
  );

  actions.appendChild(toggleBtn);
  actions.appendChild(editBtn);
  actions.appendChild(postponeBtn);
  actions.appendChild(deleteBtn);
  inner.appendChild(actions);

  card.appendChild(inner);
  return card;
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
  dayCard.appendChild(
    createCardHeader(createCalendarIcon(), '当日详情与中国历法', {
      showClose: true,
      onClose: handlers?.onClose
    })
  );

  const header = document.createElement('div');
  header.className = 'part-day-header';
  const dateSpan = document.createElement('span');
  dateSpan.className = 'part-day-date';
  dateSpan.textContent = ctx.dateKey;
  header.appendChild(dateSpan);
  dayCard.appendChild(header);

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
  agendaCard.appendChild(
    createCardHeader(createChecklistIcon(), `${ctx.dateKey} 日程列表`, {
      titleClassName: 'part-agenda-title'
    })
  );

  const agendaList = document.createElement('div');
  agendaList.className = 'part-day-agenda-list';

  if (ctx.events.length === 0) {
    const emptyMsg = document.createElement('div');
    emptyMsg.className = 'part-agenda-empty';
    emptyMsg.textContent = '当日暂无日程';
    agendaList.appendChild(emptyMsg);
  } else {
    const pending = ctx.events.filter(slice => slice.entity.status !== 'completed');
    const completed = ctx.events.filter(slice => slice.entity.status === 'completed');
    for (const slice of [...pending, ...completed]) {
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
        for (const rawTag of slice.entity.tags) {
          const formatted = formatCategoryBadge(rawTag);
          const tag = document.createElement('span');
          tag.className = `part-tag cat-${formatted.safeClass}`;
          tag.setAttribute('data-tag', rawTag);
          tag.textContent = formatted.label;
          tagsEl.appendChild(tag);
        }
      }

      const toggleBtn = createActionToggleButton(slice.entity.status === 'completed', () => {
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
  monthCard.appendChild(
    createCardHeader(createCalendarIcon(), `${ctx.year}年${ctx.month}月 概览`, {
      showClose: true,
      onClose: handlers?.onClose
    })
  );

  const header = document.createElement('div');
  header.className = 'part-month-header';
  const titleSpan = document.createElement('span');
  titleSpan.className = 'part-month-title';
  titleSpan.textContent = `${ctx.year}年${ctx.month}月`;
  header.appendChild(titleSpan);
  monthCard.appendChild(header);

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
  agendaCard.appendChild(createCardHeader(createChecklistIcon(), `${ctx.month}月日程列表`));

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
