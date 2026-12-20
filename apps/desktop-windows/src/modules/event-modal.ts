import {
  CalendarEvent,
  CalendarEventSchema,
  changeSingleOccurrence,
  detectConflicts,
  expandOccurrences,
  generateUUID,
  getRecurringSeries,
  materializeOccurrence
} from '@blocko/core';
import { calendarTimezone, CalendarAppContext } from './calendar-state';
import { CalendarEditConflict, commitEventChanges, commitEventChangesSync } from './event-store';
import { scheduleEventReminders, syncOccurrenceReminders } from './event-reminders';

export interface DesktopModalController {
  openForDate: (dateKey: string) => void;
  openForDateAndTime: (dateKey: string, minute: number) => void;
  openForEdit: (evt: CalendarEvent, onClose?: (saved?: CalendarEvent) => void, fromCalendar?: boolean) => void;
  openForDraft: (draft: CalendarEvent, onClose?: (saved?: CalendarEvent) => void, manual?: boolean) => void;
  close: () => void;
  isOpen: () => boolean;
}

function ensureSelectOption(
  selectEl: HTMLSelectElement | null,
  value: string,
  label: string
): void {
  if (!selectEl) return;
  const options = Array.from(selectEl.options ?? []);
  if (options.some((opt) => opt.value === value)) return;

  const opt = document.createElement('option');
  opt.value = value;
  opt.textContent = label;
  selectEl.appendChild(opt);
}

function updateSeriesExceptions(
  events: CalendarEvent[],
  previous: CalendarEvent,
  saved: CalendarEvent,
  remind: (event: CalendarEvent, prev: CalendarEvent) => void = syncOccurrenceReminders
) {
  const shift = saved.start_timestamp - previous.start_timestamp;
  const duration = previous.end_timestamp - previous.start_timestamp;
  const nextDuration = saved.end_timestamp - saved.start_timestamp;
  if (!saved.rrule) saved.recurrence = undefined;
  else if (saved.recurrence?.excluded_starts && shift) {
    saved.recurrence.excluded_starts = saved.recurrence.excluded_starts.map(start => start + shift);
  }
  for (const child of events) {
    const link = child.recurrence;
    if (link?.parent_id !== saved.id || link.original_start === undefined) continue;
    const before = structuredClone(child);
    if (child.title === previous.title) child.title = saved.title;
    if (child.notes === previous.notes) child.notes = saved.notes;
    if (child.category_id === previous.category_id) child.category_id = saved.category_id;
    if (child.is_all_day === previous.is_all_day) child.is_all_day = saved.is_all_day;
    if (JSON.stringify(child.reminders) === JSON.stringify(previous.reminders)) child.reminders = saved.reminders;
    const childShift = child.start_timestamp === link.original_start ? shift : 0;
    const childDuration = child.end_timestamp - child.start_timestamp;
    child.start_timestamp += childShift;
    child.end_timestamp = child.start_timestamp + (childDuration === duration ? nextDuration : childDuration);
    if (saved.rrule) link.original_start += shift;
    else child.recurrence = undefined;
    child.updated_at = saved.updated_at;
    if (!child.is_deleted) remind(child, before);
  }
}

export function initDesktopEventModal(
  ctx: CalendarAppContext,
  onEventSavedOrDeleted: () => void
): DesktopModalController {
  const modal = document.getElementById('event-modal') as HTMLElement;
  const modalTitle = document.getElementById('modal-title-text') as HTMLElement;
  const form = document.getElementById('event-form') as HTMLFormElement;
  const titleInput = document.getElementById('event-input-title') as HTMLInputElement;
  const notesInput = document.getElementById('event-input-notes') as HTMLTextAreaElement;
  const titleHint = document.getElementById('title-hint') as HTMLElement;
  const notesHint = document.getElementById('notes-hint') as HTMLElement;
  const startDateInput = document.getElementById('event-input-start-date') as HTMLInputElement;
  const startTimeInput = document.getElementById('event-input-start-time') as HTMLInputElement;
  const endDateInput = document.getElementById('event-input-end-date') as HTMLInputElement;
  const endTimeInput = document.getElementById('event-input-end-time') as HTMLInputElement;
  const allDayCheckbox = document.getElementById('event-input-all-day') as HTMLInputElement;
  const categorySelect = document.getElementById('event-input-category') as HTMLSelectElement;
  const rruleSelect = document.getElementById('event-input-rrule') as HTMLSelectElement;
  const reminderSelect = document.getElementById('event-input-reminder') as HTMLSelectElement;
  const deleteBtn = document.getElementById('btn-modal-delete') as HTMLButtonElement;
  const scopeGroup = document.getElementById('event-scope-group');
  const scopeSelect = document.getElementById('event-scope') as HTMLSelectElement | null;

  function getConflictBanner(): HTMLElement | null {
    let banner = document.getElementById('event-conflict-banner');
    if (!banner && form && typeof document.createElement === 'function') {
      banner = document.createElement('div');
      banner.id = 'event-conflict-banner';
      banner.className = 'event-conflict-banner';
      banner.setAttribute('role', 'alert');
      banner.style.display = 'none';
      const actionsEl = form.querySelector?.('.modal-actions') ?? null;
      if (actionsEl && typeof form.insertBefore === 'function') {
        form.insertBefore(banner, actionsEl);
      } else if (typeof form.appendChild === 'function') {
        form.appendChild(banner);
      }
    }
    return banner;
  }

  function clearConflictBanner(): void {
    const banner = document.getElementById('event-conflict-banner');
    if (banner) {
      banner.style.display = 'none';
      banner.replaceChildren?.();
    }
  }

  function renderConflictBanner(
    startTimestamp: number,
    endTimestamp: number,
    excludeEventId?: string
  ): void {
    const banner = getConflictBanner();
    if (!banner) return;

    if (!Number.isFinite(startTimestamp) || !Number.isFinite(endTimestamp) || endTimestamp <= startTimestamp) {
      clearConflictBanner();
      return;
    }

    const conflicts = detectConflicts(ctx.events, startTimestamp, endTimestamp, excludeEventId);
    if (conflicts.length === 0) {
      clearConflictBanner();
      return;
    }

    banner.replaceChildren?.();
    const strong = document.createElement('strong');
    strong.textContent = `检测到 ${conflicts.length} 项日程时间冲突（仍可继续保存）：`;
    banner.appendChild(strong);

    const list = document.createElement('ul');
    list.className = 'event-conflict-list';
    for (const conflict of conflicts) {
      const li = document.createElement('li');
      li.textContent = `${conflict.event.title}（重叠 ${conflict.overlapMinutes} 分钟）`;
      list.appendChild(li);
    }
    banner.appendChild(list);
    banner.style.display = 'block';
  }

  function computeFormTimestamps(): { startTimestamp: number; endTimestamp: number } | null {
    if (!startDateInput.value || !endDateInput.value) return null;
    const [sy, sm, sd] = startDateInput.value.split('-').map(Number);
    const [ey, em, ed] = endDateInput.value.split('-').map(Number);
    if (!sy || !sm || !sd || !ey || !em || !ed) return null;

    let startTimestamp: number;
    let endTimestamp: number;

    if (allDayCheckbox.checked) {
      startTimestamp = new Date(sy, sm - 1, sd, 0, 0, 0, 0).getTime();
      endTimestamp = new Date(ey, em - 1, ed, 23, 59, 59, 999).getTime();
    } else {
      const [sh = 0, smin = 0] = (startTimeInput.value || '09:00').split(':').map(Number);
      const [eh = 0, emin = 0] = (endTimeInput.value || '10:00').split(':').map(Number);
      startTimestamp = new Date(sy, sm - 1, sd, sh, smin, 0, 0).getTime();
      endTimestamp = new Date(ey, em - 1, ed, eh, emin, 0, 0).getTime();
    }

    if (endTimestamp < startTimestamp) {
      endTimestamp = startTimestamp + 30 * 60 * 1000;
    }
    return { startTimestamp, endTimestamp };
  }

  function refreshLiveConflicts(): void {
    const range = computeFormTimestamps();
    if (!range) {
      clearConflictBanner();
      return;
    }
    renderConflictBanner(range.startTimestamp, range.endTimestamp, ctx.editingEventId ?? undefined);
  }

  let returnToChat: ((saved?: CalendarEvent) => void) | undefined;
  let restoreSource: CalendarEvent | undefined;
  let savedForChat: CalendarEvent | undefined;
  let scoped: { occurrence: CalendarEvent; series: CalendarEvent } | undefined;

  function resetScope() {
    scoped = undefined;
    if (scopeGroup) scopeGroup.style.display = 'none';
    rruleSelect.disabled = false;
  }

  function singleOccurrence() {
    return scopeSelect?.value === 'occurrence' ? scoped?.occurrence : undefined;
  }

  function applyScope() {
    if (!scoped) return;
    const single = singleOccurrence();
    const selected = single ?? scoped.series;
    ctx.editingEventId = selected.id;
    populateFromEvent(selected);
    rruleSelect.disabled = !!single;
    if (single) rruleSelect.value = '';
    modalTitle.textContent = single ? '编辑日程 · 仅本次' : '编辑日程 · 整个系列';
    refreshLiveConflicts();
  }

  function scopeIsCurrent(): boolean {
    if (!scoped) return true;
    const isCurrent = (snapshot: CalendarEvent) => ctx.events.some(
      event => event.id === snapshot.id && !event.is_deleted && event.updated_at === snapshot.updated_at
    );
    const single = singleOccurrence();
    if (isCurrent(scoped.series) && isCurrent(single ?? scoped.series)) {
      if (!single?.rrule) return true;
      const start = single.start_timestamp;
      const series = getRecurringSeries(ctx.events, single);
      try {
        if (series && expandOccurrences(series, start, start, calendarTimezone).some(occ => occ.start_timestamp === start)) return true;
      } catch {
        // A legacy rule that cannot expand has no verifiable instance to change.
      }
    }
    alert('日程已变更，请重新打开编辑器。');
    return false;
  }

  function closeModal() {
    if (modal) modal.style.display = 'none';
    form?.reset();
    clearConflictBanner();
    ctx.editingEventId = null;
    const done = returnToChat;
    const saved = savedForChat;
    returnToChat = undefined;
    restoreSource = undefined;
    savedForChat = undefined;
    resetScope();
    done?.(saved);
  }

  function updateAllDayState() {
    const isAllDay = allDayCheckbox.checked;
    const sGroup = document.getElementById('group-start-time');
    const eGroup = document.getElementById('group-end-time');
    if (sGroup && eGroup) {
      sGroup.style.display = isAllDay ? 'none' : 'flex';
      eGroup.style.display = isAllDay ? 'none' : 'flex';
    }
  }

  function updateCharCounts() {
    if (titleHint) titleHint.textContent = `${titleInput.value.length} / 100`;
    if (notesHint) notesHint.textContent = `${notesInput.value.length} / 2000`;
  }

  function populateFromEvent(evt: CalendarEvent) {
    titleInput.value = evt.title || '';
    notesInput.value = evt.notes || '';

    const s = new Date(evt.start_timestamp);
    const e = new Date(evt.end_timestamp);

    startDateInput.value = `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, '0')}-${String(s.getDate()).padStart(2, '0')}`;
    endDateInput.value = `${e.getFullYear()}-${String(e.getMonth() + 1).padStart(2, '0')}-${String(e.getDate()).padStart(2, '0')}`;
    startTimeInput.value = `${String(s.getHours()).padStart(2, '0')}:${String(s.getMinutes()).padStart(2, '0')}`;
    endTimeInput.value = `${String(e.getHours()).padStart(2, '0')}:${String(e.getMinutes()).padStart(2, '0')}`;

    allDayCheckbox.checked = !!evt.is_all_day;

    const categoryVal = evt.category_id || 'work';
    ensureSelectOption(categorySelect, categoryVal, categoryVal);
    categorySelect.value = categoryVal;

    const rruleVal = evt.rrule || '';
    if (rruleVal) {
      ensureSelectOption(rruleSelect, rruleVal, `自定义规则 (${rruleVal})`);
    }
    rruleSelect.value = rruleVal;

    const firstReminder = evt.reminders && evt.reminders[0];
    const reminderVal = firstReminder ? String(firstReminder.minutes_before) : '-1';
    if (firstReminder) {
      ensureSelectOption(reminderSelect, reminderVal, `提前 ${firstReminder.minutes_before} 分钟`);
    }
    reminderSelect.value = reminderVal;

    updateAllDayState();
    updateCharCounts();
  }

  let openGeneration = 0;

  function openForDate(dateKey: string) {
    openGeneration += 1;
    resetScope();
    ctx.editingEventId = null;
    modalTitle.textContent = '新建日程';
    deleteBtn.style.display = 'none';
    form.reset();

    startDateInput.value = dateKey;
    endDateInput.value = dateKey;
    startTimeInput.value = '09:00';
    endTimeInput.value = '10:00';
    allDayCheckbox.checked = false;
    updateAllDayState();
    updateCharCounts();
    refreshLiveConflicts();

    modal.style.display = 'flex';
    titleInput.focus?.();
  }

  function openForDateAndTime(dateKey: string, minute: number) {
    openGeneration += 1;
    resetScope();
    ctx.editingEventId = null;
    modalTitle.textContent = '新建日程';
    deleteBtn.style.display = 'none';
    form.reset();

    const h = Math.min(23, Math.floor(minute / 60));
    const m = Math.floor((minute % 60) / 15) * 15;
    const startStr = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    const endH = Math.min(23, h + 1);
    const endStr = `${String(endH).padStart(2, '0')}:${String(m).padStart(2, '0')}`;

    startDateInput.value = dateKey;
    endDateInput.value = dateKey;
    startTimeInput.value = startStr;
    endTimeInput.value = endStr;
    allDayCheckbox.checked = false;
    updateAllDayState();
    updateCharCounts();
    refreshLiveConflicts();

    modal.style.display = 'flex';
    titleInput.focus?.();
  }

  function openForEdit(evt: CalendarEvent, onClose?: (saved?: CalendarEvent) => void, fromCalendar = false) {
    openGeneration += 1;
    resetScope();
    returnToChat = onClose;
    restoreSource = undefined;
    ctx.editingEventId = evt.id;
    modalTitle.textContent = '编辑日程';
    deleteBtn.style.display = 'inline-block';

    populateFromEvent(evt);
    renderConflictBanner(evt.start_timestamp, evt.end_timestamp, evt.id);
    const series = fromCalendar && getRecurringSeries(ctx.events, evt);
    if (series && scopeSelect && scopeGroup) {
      scoped = structuredClone({ occurrence: evt, series });
      scopeGroup.style.display = 'flex';
      scopeSelect.value = 'occurrence';
      applyScope();
    }
    modal.style.display = 'flex';
    titleInput.focus?.();
  }

  function openForDraft(draft: CalendarEvent, onClose?: (saved?: CalendarEvent) => void, manual?: boolean) {
    openGeneration += 1;
    resetScope();
    returnToChat = onClose;
    restoreSource = onClose ? draft : undefined;
    ctx.editingEventId = null;
    modalTitle.textContent = '新建日程';
    deleteBtn.style.display = 'none';
    form.reset();

    populateFromEvent(draft);
    renderConflictBanner(draft.start_timestamp, draft.end_timestamp);
    modal.style.display = 'flex';
    titleInput.focus?.();
    if (restoreSource) modalTitle.textContent = manual ? '手动填写日程' : '恢复并编辑日程';
  }

  titleInput.addEventListener('input', updateCharCounts);
  notesInput.addEventListener('input', updateCharCounts);
  allDayCheckbox.addEventListener('change', () => {
    updateAllDayState();
    refreshLiveConflicts();
  });
  startDateInput.addEventListener('change', refreshLiveConflicts);
  startTimeInput.addEventListener('change', refreshLiveConflicts);
  endDateInput.addEventListener('change', refreshLiveConflicts);
  endTimeInput.addEventListener('change', refreshLiveConflicts);
  scopeSelect?.addEventListener('change', applyScope);

  document.getElementById('btn-modal-close')?.addEventListener('click', closeModal);
  document.getElementById('btn-modal-cancel')?.addEventListener('click', closeModal);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  function canCommitSyncFallback(): boolean {
    return typeof indexedDB === 'undefined';
  }

  function handleCommitError(error: unknown, isDelete: boolean): void {
    alert(
      error instanceof CalendarEditConflict
        ? isDelete
          ? '日程已在其他位置变更，本次未删除。请重新打开最新日程。'
          : '日程已在其他位置变更，本次未保存。输入已保留，请重新打开最新日程编辑。'
        : isDelete
          ? '删除失败，请重试。'
          : '保存失败，输入已保留，请重试。'
    );
  }

  deleteBtn.addEventListener('click', () => {
    if (!ctx.editingEventId || !scopeIsCurrent()) return;
    const gen = openGeneration;
    const before = ctx.events;
    let edited = structuredClone(before);
    const pendingReminders: CalendarEvent[] = [];
    const single = singleOccurrence();
    if (single) {
      changeSingleOccurrence(edited, single, undefined, row => pendingReminders.push(row));
    } else {
      const id = ctx.editingEventId;
      edited = edited.filter(event => {
        if (event.id !== id && event.recurrence?.parent_id !== id) return true;
        pendingReminders.push({ ...event, is_deleted: 1 });
        return false;
      });
    }
    const finalize = () => {
      for (const row of pendingReminders) syncOccurrenceReminders(row);
      ctx.activePreview = null;
      if (gen === openGeneration) closeModal();
      onEventSavedOrDeleted();
    };
    if (canCommitSyncFallback()) {
      try {
        commitEventChangesSync(ctx, before, edited);
      } catch (error) {
        handleCommitError(error, true);
        return;
      }
      finalize();
      return;
    }
    void commitEventChanges(ctx, before, edited).then(finalize, error => handleCommitError(error, true));
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const title = titleInput.value.trim();
    if (!title || !scopeIsCurrent()) return;

    const range = computeFormTimestamps();
    if (!range) return;
    const { startTimestamp, endTimestamp } = range;

    const gen = openGeneration;
    const before = ctx.events;
    const edited = structuredClone(before);
    const reminderVal = parseInt(reminderSelect.value, 10);
    const previous = restoreSource ?? edited.find(e => e.id === ctx.editingEventId);
    const reminders = previous?.reminders[0]?.minutes_before === reminderVal
      ? previous.reminders : reminderVal >= 0 ? [{ minutes_before: reminderVal }] : [];
    if (ctx.editingEventId && !previous || restoreSource && edited.some(e => e.id === restoreSource!.id)) {
      alert('日程已变更，请重新打开编辑器。');
      return;
    }
    const eventPayload: CalendarEvent = {
      ...previous,
      id: previous?.id ?? generateUUID(),
      title,
      notes: notesInput.value.trim() || undefined,
      start_timestamp: startTimestamp,
      end_timestamp: endTimestamp,
      is_all_day: allDayCheckbox.checked,
      category_id: categorySelect.value || 'work',
      rrule: rruleSelect.value || undefined,
      status: previous?.status ?? 'CONFIRMED',
      created_at: previous?.created_at ?? Date.now(),
      updated_at: Date.now(),
      is_deleted: 0,
      reminders
    };

    const parseResult = CalendarEventSchema.safeParse(eventPayload);
    if (!parseResult.success) {
      alert(`表单数据验证失败: ${parseResult.error.errors[0]?.message}`);
      return;
    }

    const single = singleOccurrence();
    let saved = parseResult.data;
    const queuedReminders: Array<{ next: CalendarEvent; prev?: CalendarEvent }> = [];
    if (single) {
      const instance = materializeOccurrence(edited, single, next => {
        queuedReminders.push({ next });
      });
      const oldInstance = { ...instance };
      Object.assign(instance, saved, { id: instance.id, created_at: instance.created_at, recurrence: instance.recurrence, rrule: undefined });
      saved = instance;
      queuedReminders.push({ next: saved, prev: oldInstance });
    } else if (ctx.editingEventId) {
      if (previous?.rrule) {
        updateSeriesExceptions(edited, previous, saved, (next, prev) => {
          queuedReminders.push({ next, prev });
        });
      }
      const idx = edited.findIndex((x) => x.id === ctx.editingEventId);
      if (idx !== -1) edited[idx] = parseResult.data;
    } else {
      edited.push(parseResult.data);
    }

    const finalize = () => {
      if (single || (ctx.editingEventId && previous?.rrule)) {
        ctx.activePreview = { type: 'event', eventId: saved.id };
      }
      for (const item of queuedReminders) {
        syncOccurrenceReminders(item.next, item.prev);
      }
      if (!single && previous) syncOccurrenceReminders(saved, previous);
      if (!single && !previous) void scheduleEventReminders(saved);

      savedForChat = saved;
      if (gen === openGeneration) closeModal();
      onEventSavedOrDeleted();
    };

    if (canCommitSyncFallback()) {
      try {
        commitEventChangesSync(ctx, before, edited);
      } catch (error) {
        handleCommitError(error, false);
        return;
      }
      finalize();
      return;
    }
    void commitEventChanges(ctx, before, edited).then(finalize, error => handleCommitError(error, false));
  });

  return {
    openForDate,
    openForDateAndTime,
    openForEdit,
    openForDraft,
    close: closeModal,
    isOpen: () => modal.style.display === 'flex'
  };
}
