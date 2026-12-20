import { CalendarEvent, CalendarEventSchema, detectConflicts, generateUUID } from '@blocko/core';
import { formatRRuleText } from '@blocko/ui';
import { bindRecurrenceForm } from './recurrence-form';
import { CalendarAppContext } from './calendar-state';
import { CalendarEditConflict, commitEventChanges } from './event-store';
import { deleteCalendarEvent, editableOccurrence, getSeries, syncEventReminders, updateSeries } from './event-actions';

export interface ModalController {
  openForDraft: (draft: CalendarEvent, onClose?: (saved?: CalendarEvent) => void, manual?: boolean) => void;
  openForDate: (dateKey: string) => void;
  openForDateAndTime: (dateKey: string, minute: number) => void;
  openForEdit: (evt: CalendarEvent, onClose?: (saved?: CalendarEvent) => void) => void;
  close: () => void;
  isOpen: () => boolean;
}

export function initEventModal(
  ctx: CalendarAppContext,
  onEventSavedOrDeleted: () => void
): ModalController {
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
  const recurrence = bindRecurrenceForm(rruleSelect, startDateInput);
  const reminderSelect = document.getElementById('event-input-reminder') as HTMLSelectElement;
  const deleteBtn = document.getElementById('btn-modal-delete') as HTMLButtonElement;
  const conflictBanner = document.getElementById('event-modal-conflict-banner') as HTMLElement | null;

  const scope = document.getElementById('event-scope') as HTMLSelectElement | null;
  const scopeGroup = document.getElementById('event-scope-group');
  const titleError = document.getElementById('event-title-error');
  const rangeError = document.getElementById('event-range-error');
  let openedEvent: CalendarEvent | null = null;
  let openedRecords: CalendarEvent[] = [];
  let saving = false;
  let baseline = '';
  function formSnapshot() {
    return JSON.stringify([titleInput.value, notesInput.value, startDateInput.value, endDateInput.value,
      startTimeInput.value, endTimeInput.value, allDayCheckbox.checked, categorySelect.value, rruleSelect.value, reminderSelect.value,
      ...recurrence.inputs.map(input => input.value)]);
  }

  function resetEditor() {
    openedEvent = null;
    openedRecords = [];
    if (scopeGroup) scopeGroup.hidden = true;
    rruleSelect.disabled = false;
    if (titleError) titleError.textContent = '';
    if (rangeError) rangeError.textContent = '';
    titleInput.removeAttribute('aria-invalid');
    endTimeInput.removeAttribute('aria-invalid');
    endDateInput.removeAttribute('aria-invalid');
  }

  function requestClose() {
    if (saving) return;
    if (formSnapshot() === baseline || window.confirm('放弃尚未保存的修改？')) closeModal();
  }

  function formatDateInputValue(d: Date): string {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function formatTimeInputValue(d: Date): string {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function ensureSelectOption(selectEl: HTMLSelectElement, value: string, label: string) {
    if (!Array.from(selectEl.options).some((opt) => opt.value === value)) {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = label;
      opt.setAttribute('data-temp-option', 'true');
      selectEl.appendChild(opt);
    }
    selectEl.value = value;
  }

  function resetTempOptions() {
    for (const selectEl of [rruleSelect, reminderSelect, categorySelect]) {
      if (!selectEl) continue;
      const tempOpts = Array.from(selectEl.options).filter(
        (opt) => opt.getAttribute('data-temp-option') === 'true'
      );
      for (const opt of tempOpts) {
        opt.remove();
      }
    }
  }

  function clearConflictBanner() {
    if (!conflictBanner) return;
    conflictBanner.style.display = 'none';
    if (typeof conflictBanner.replaceChildren === 'function') {
      conflictBanner.replaceChildren();
    } else {
      conflictBanner.textContent = '';
    }
  }

  function computeCandidateTimestamps(): { startTs: number; endTs: number } | null {
    const startDateStr = startDateInput.value;
    const endDateStr = endDateInput.value;
    if (!startDateStr || !endDateStr) return null;

    const [sy, sm, sd] = startDateStr.split('-').map(Number);
    const [ey, em, ed] = endDateStr.split('-').map(Number);
    if (!sy || !sm || !sd || !ey || !em || !ed) return null;

    if (allDayCheckbox.checked) {
      const startTs = new Date(sy, sm - 1, sd, 0, 0, 0).getTime();
      const endTs = new Date(ey, em - 1, ed, 23, 59, 59, 999).getTime();
      return endTs > startTs ? { startTs, endTs } : null;
    }

    const [sh, smin] = (startTimeInput.value || '').split(':').map(Number);
    const [eh, emin] = (endTimeInput.value || '').split(':').map(Number);
    if (sh === undefined || smin === undefined || eh === undefined || emin === undefined) return null;
    if (!Number.isFinite(sh) || !Number.isFinite(smin) || !Number.isFinite(eh) || !Number.isFinite(emin)) {
      return null;
    }

    const startTs = new Date(sy, sm - 1, sd, sh, smin).getTime();
    const endTs = new Date(ey, em - 1, ed, eh, emin).getTime();
    return endTs > startTs ? { startTs, endTs } : null;
  }

  function updateConflictBanner() {
    if (!conflictBanner) return;
    const range = computeCandidateTimestamps();
    if (!range) {
      clearConflictBanner();
      return;
    }

    const conflicts = detectConflicts(
      ctx.events,
      range.startTs,
      range.endTs,
      ctx.editingEventId ?? undefined
    );
    if (conflicts.length === 0) {
      clearConflictBanner();
      return;
    }

    const titleEl = document.createElement('strong');
    titleEl.textContent = `检测到 ${conflicts.length} 项日程时间冲突（仍可手动编辑并保存）：`;
    const listEl = document.createElement('ul');
    for (const c of conflicts) {
      const li = document.createElement('li');
      li.textContent = `${c.event.title}（重叠 ${c.overlapMinutes} 分钟）`;
      listEl.appendChild(li);
    }

    if (typeof conflictBanner.replaceChildren === 'function') {
      conflictBanner.replaceChildren(titleEl, listEl);
    } else {
      conflictBanner.textContent = '';
      conflictBanner.appendChild(titleEl);
      conflictBanner.appendChild(listEl);
    }
    conflictBanner.style.display = 'block';
  }

  let returnToChat: ((saved?: CalendarEvent) => void) | undefined;
  let restoreSource: CalendarEvent | undefined;
  let savedForChat: CalendarEvent | undefined;

  function closeModal() {
    if (modal) modal.style.display = 'none';
    resetTempOptions();
    clearConflictBanner();
    form?.reset();
    ctx.editingEventId = null;
    const done = returnToChat;
    const saved = savedForChat;
    returnToChat = undefined;
    restoreSource = undefined;
    savedForChat = undefined;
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
    if (titleHint) titleHint.textContent = `${titleInput.value.trim().length} / 100`;
    if (notesHint) notesHint.textContent = `${notesInput.value.length} / 2000`;
  }

  function openForDate(dateKey: string) {
    resetEditor();
    ctx.editingEventId = null;
    modalTitle.textContent = '新建日程';
    deleteBtn.style.display = 'none';
    resetTempOptions();
    form.reset();

    startDateInput.value = dateKey;
    endDateInput.value = dateKey;
    startTimeInput.value = '09:00';
    endTimeInput.value = '10:00';
    allDayCheckbox.checked = false;
    recurrence.load();
    updateAllDayState();
    updateCharCounts();
    updateConflictBanner();

    modal.style.display = 'flex';
    baseline = formSnapshot();
    titleInput.focus();
  }

  function openForDateAndTime(dateKey: string, minute: number) {
    resetEditor();
    ctx.editingEventId = null;
    modalTitle.textContent = '新建日程';
    deleteBtn.style.display = 'none';
    resetTempOptions();
    form.reset();

    const h = Math.min(23, Math.floor(minute / 60));
    const m = Math.floor((minute % 60) / 15) * 15;
    const startStr = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    const end = new Date(`${dateKey}T${startStr}`);
    end.setHours(end.getHours() + 1);
    const endStr = formatTimeInputValue(end);

    startDateInput.value = dateKey;
    endDateInput.value = formatDateInputValue(end);
    startTimeInput.value = startStr;
    endTimeInput.value = endStr;
    allDayCheckbox.checked = false;
    recurrence.load();
    updateAllDayState();
    updateCharCounts();
    updateConflictBanner();

    modal.style.display = 'flex';
    baseline = formSnapshot();
    titleInput.focus();
  }

  function populateFromEvent(evt: CalendarEvent, isEdit: boolean) {
    ctx.editingEventId = isEdit ? evt.id : null;
    modalTitle.textContent = isEdit ? '编辑日程' : '新建日程';
    deleteBtn.style.display = isEdit ? 'inline-block' : 'none';
    resetTempOptions();
    form.reset();

    titleInput.value = evt.title || '';
    notesInput.value = evt.notes || '';

    const s = new Date(evt.start_timestamp);
    const rawEnd = new Date(evt.end_timestamp);
    const e =
      evt.is_all_day &&
      rawEnd.getHours() === 0 &&
      rawEnd.getMinutes() === 0 &&
      rawEnd.getSeconds() === 0 &&
      rawEnd.getMilliseconds() === 0 &&
      evt.end_timestamp > evt.start_timestamp
        ? new Date(evt.end_timestamp - 1)
        : rawEnd;

    startDateInput.value = formatDateInputValue(s);
    endDateInput.value = formatDateInputValue(e);
    startTimeInput.value = evt.is_all_day ? '09:00' : formatTimeInputValue(s);
    endTimeInput.value = evt.is_all_day ? '10:00' : formatTimeInputValue(e);

    allDayCheckbox.checked = !!evt.is_all_day;
    ensureSelectOption(categorySelect, evt.category_id || 'work', evt.category_id || 'work');

    if (evt.rrule) {
      ensureSelectOption(rruleSelect, evt.rrule, formatRRuleText(evt.rrule.replace(/;(?:INTERVAL|COUNT|UNTIL)=[^;]+/gi, '')));
    } else {
      rruleSelect.value = '';
    }

    const firstReminder = evt.reminders && evt.reminders[0];
    recurrence.load();
    if (firstReminder) {
      const val = String(firstReminder.minutes_before);
      ensureSelectOption(
        reminderSelect,
        val,
        firstReminder.minutes_before === 0 ? '正点提醒' : `提前 ${val} 分钟`
      );
    } else {
      reminderSelect.value = '-1';
    }

    updateAllDayState();
    updateCharCounts();
    updateConflictBanner();
    modal.style.display = 'flex';
    baseline = formSnapshot();
    titleInput.focus();
  }

  function openForEdit(evt: CalendarEvent, onClose?: (saved?: CalendarEvent) => void) {
    returnToChat = onClose;
    restoreSource = undefined;
    resetEditor();
    openedEvent = structuredClone(evt);
    const series = getSeries(ctx.events, evt);
    openedRecords = structuredClone(ctx.events.filter(row => row.id === evt.id ||
      (series && (row.id === series.id || row.recurrence?.parent_id === series.id))));
    if (!series) openedRecords = [structuredClone(evt)];
    populateFromEvent(evt, true);
    if (getSeries(ctx.events, evt) && scope && scopeGroup) {
      scopeGroup.hidden = false;
      scope.value = 'occurrence';
      modalTitle.textContent = '编辑日程 · ' + formatDateInputValue(new Date(evt.start_timestamp));
      rruleSelect.disabled = true;
      recurrence.sync();
    }
  }

  function openForDraft(draft: CalendarEvent, onClose?: (saved?: CalendarEvent) => void, manual?: boolean) {
    returnToChat = onClose;
    restoreSource = onClose ? draft : undefined;
    resetEditor();
    populateFromEvent(draft, false);
    if (restoreSource) modalTitle.textContent = manual ? '手动填写日程' : '恢复并编辑日程';
  }

  scope?.addEventListener('change', () => {
    if (!openedEvent) return;
    const series = getSeries(ctx.events, openedEvent);
    if (!series) return;
    const fields = [titleInput, notesInput, startDateInput, endDateInput, startTimeInput,
      endTimeInput, allDayCheckbox, categorySelect, rruleSelect, reminderSelect, ...recurrence.inputs];
    const prior = JSON.parse(baseline) as Array<string | boolean>;
    const edits = JSON.parse(formSnapshot()) as Array<string | boolean>;
    const whole = scope.value === 'series';
    // Anchor dates to the chosen scope, retaining edits made before switching.
    populateFromEvent(whole ? series : openedEvent, true);
    scope.value = whole ? 'series' : 'occurrence';
    rruleSelect.disabled = !whole;
    modalTitle.textContent = whole ? '编辑整个系列' : '编辑日程 · ' + formatDateInputValue(new Date(openedEvent.start_timestamp));
    fields.forEach((field, index) => {
      if (edits[index] !== prior[index]) {
        if (field === allDayCheckbox) allDayCheckbox.checked = Boolean(edits[index]);
        else field.value = String(edits[index]);
      }
    });
    recurrence.sync();
    updateAllDayState();
    updateCharCounts();
    updateConflictBanner();
  });

  function showTitleError() {
    if (titleError) titleError.textContent = '请输入日程标题';
    titleInput.setAttribute('aria-invalid', 'true');
    titleInput.focus();
  }
  titleInput.addEventListener('invalid', showTitleError);
  titleInput.addEventListener('input', () => {
    updateCharCounts();
    if (titleInput.value.trim()) {
      if (titleError) titleError.textContent = '';
      titleInput.removeAttribute('aria-invalid');
    }
  });
  notesInput.addEventListener('input', updateCharCounts);
  allDayCheckbox.addEventListener('change', () => {
    updateAllDayState();
    updateConflictBanner();
  });
  for (const inputEl of [startDateInput, startTimeInput, endDateInput, endTimeInput]) {
    inputEl.addEventListener('input', () => {
      if (computeCandidateTimestamps()) {
        if (rangeError) rangeError.textContent = '';
        endDateInput.removeAttribute('aria-invalid');
        endTimeInput.removeAttribute('aria-invalid');
      }
      updateConflictBanner();
    });
    inputEl.addEventListener('change', updateConflictBanner);
  }

  document.getElementById('btn-modal-close')?.addEventListener('click', requestClose);
  document.getElementById('btn-modal-cancel')?.addEventListener('click', requestClose);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) requestClose();
  });

  deleteBtn.addEventListener('click', async () => {
    if (!openedEvent || saving) return;
    saving = true;
    try {
      if (await deleteCalendarEvent(ctx, openedEvent, scope?.value === 'series' ? 'series' : 'occurrence', onEventSavedOrDeleted, openedRecords)) closeModal();
    } finally { saving = false; }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (saving) return;

    const title = titleInput.value.trim();
    if (!title) {
      showTitleError();
      return;
    }

    const isAllDay = allDayCheckbox.checked;
    const range = computeCandidateTimestamps();
    if (!range) {
      if (rangeError) rangeError.textContent = '结束时间必须晚于开始时间';
      const field = isAllDay ? endDateInput : endTimeInput;
      field.setAttribute('aria-invalid', 'true');
      field.focus();
      return;
    }
    const { startTs: startTimestamp, endTs: endTimestamp } = range;
    const edited = structuredClone(openedRecords);
    const series = openedEvent && getSeries(edited, openedEvent);
    const single = !!series && scope?.value !== 'series';
    const original = series && !single ? series : openedEvent;
    if (original && !ctx.events.some(item => item.id === original.id && !item.is_deleted)) {
      if (rangeError) rangeError.textContent = '此日程已删除。输入已保留，可复制后关闭表单。';
      return;
    }
    const reminderVal = parseInt(reminderSelect.value, 10);
    const previous = original ?? restoreSource;
    const reminders = previous?.reminders[0]?.minutes_before === reminderVal
      ? previous.reminders : reminderVal >= 0 ? [{ minutes_before: reminderVal }] : [];

    const eventPayload: CalendarEvent = {
      ...restoreSource,
      ...original,
      id: original?.id ?? restoreSource?.id ?? generateUUID(),
      notes: notesInput.value.trim() || undefined,
      rrule: single ? undefined : recurrence.rule(),
      title,
      start_timestamp: startTimestamp,
      end_timestamp: endTimestamp,
      is_all_day: isAllDay,
      category_id: categorySelect.value || 'work',
      status: original?.status ?? restoreSource?.status ?? 'CONFIRMED',
      created_at: original?.created_at ?? restoreSource?.created_at ?? Date.now(),
      updated_at: Date.now(),
      is_deleted: 0,
      reminders
    };

    const parseResult = CalendarEventSchema.safeParse(eventPayload);
    if (!parseResult.success) {
      alert(`表单数据验证失败: ${parseResult.error.errors[0]?.message}`);
      return;
    }

    if (restoreSource && ctx.events.some(e => e.id === restoreSource!.id)) {
      alert('日程已变更，请重新打开编辑器。');
      return;
    }
    let saved = parseResult.data;
    const remindersToUpdate: CalendarEvent[] = [];
    if (original) {
      const collect = (row: CalendarEvent) => { remindersToUpdate.push(row); };
      const target = single ? editableOccurrence(edited, original, collect) : edited.find(e => e.id === original.id)!;
      if (series && !single) updateSeries(edited, series, saved, collect);
      Object.assign(target, saved, { id: target.id, recurrence: target.recurrence, created_at: target.created_at });
      saved = target;
    } else {
      edited.push(saved);
    }
    saving = true;
    try {
      await commitEventChanges(ctx, openedRecords, edited);
    } catch (error) {
      if (rangeError) rangeError.textContent = error instanceof CalendarEditConflict
        ? '日程已在其他位置变更，本次未保存。输入已保留，可复制后关闭，再打开最新日程编辑。'
        : '保存失败，输入已保留，请重试。';
      return;
    } finally {
      saving = false;
    }
    if (original && ctx.activePreview?.type === 'event') ctx.activePreview = { type: 'event', eventId: saved.id };
    remindersToUpdate.forEach(syncEventReminders);
    syncEventReminders(saved);
    savedForChat = saved;

    closeModal();
    onEventSavedOrDeleted();
  });

  return {
    openForDraft,
    openForDate,
    openForDateAndTime,
    openForEdit,
    close: requestClose,
    isOpen: () => modal.style.display === 'flex'
  };
}
