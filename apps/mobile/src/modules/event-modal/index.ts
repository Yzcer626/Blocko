import {
  CalendarEvent,
  CalendarEventSchema,
  detectConflicts,
  generateUUID
} from '@blocko/core';
import { CalendarAppContext, formatMinutesToTime } from '../calendar-state';
import { CalendarEditConflict, commitEventChanges } from '../event-store';
import {
  checkAndPromptRemindersExemptionIfNeeded,
  ensureNotificationPermission,
  syncAllEventsToScheduler
} from '../services';
import { createCustomPickerController } from './customPicker';
import {
  formatDateInputValue,
  formatTimeInputValue,
  getReminderLabel,
  getRruleLabel,
  parseReminderValues
} from './formatters';
import { createTimeControls } from './timeControls';
import { MobileModalController, REMINDER_OPTIONS, RRULE_OPTIONS } from './types';

function promptReminderSettings(interactive: boolean) {
  void ensureNotificationPermission(interactive)
    .then(granted => granted ? checkAndPromptRemindersExemptionIfNeeded() : undefined)
    .catch(err => console.warn('无法检查提醒权限', err));
}

export function initMobileEventModal(
  ctx: CalendarAppContext,
  onEventSavedOrDeleted: () => void
): MobileModalController {
  const modal = document.getElementById('m-event-modal') as HTMLElement;
  const modalTitle = document.getElementById('m-modal-title') as HTMLElement;
  const form = document.getElementById('m-event-form') as HTMLFormElement;
  const titleInput = document.getElementById('m-input-title') as HTMLInputElement;
  const titleClearBtn = document.getElementById('m-btn-title-clear') as HTMLButtonElement;
  const notesInput = document.getElementById('m-input-notes') as HTMLTextAreaElement;
  const notesCounter = document.getElementById('m-notes-counter') as HTMLElement;
  const startDateInput = document.getElementById('m-input-start-date') as HTMLInputElement;
  const startTimeInput = document.getElementById('m-input-start-time') as HTMLInputElement;
  const endDateInput = document.getElementById('m-input-end-date') as HTMLInputElement;
  const endTimeInput = document.getElementById('m-input-end-time') as HTMLInputElement;
  const allDayCheckbox = document.getElementById('m-input-all-day') as HTMLInputElement;
  const durationBar = document.getElementById('m-duration-bar') as HTMLElement;
  const durationLabel = document.getElementById('m-duration-label') as HTMLElement;
  const categoryInput = document.getElementById('m-input-category') as HTMLInputElement;

  const reminderInput = document.getElementById('m-input-reminder') as HTMLInputElement;
  const reminderLabel = document.getElementById('m-label-reminder') as HTMLElement;
  const reminderTrigger = document.getElementById('m-btn-reminder-trigger') as HTMLButtonElement;

  const rruleInput = document.getElementById('m-input-rrule') as HTMLInputElement;
  const rruleLabel = document.getElementById('m-label-rrule') as HTMLElement;
  const rruleTrigger = document.getElementById('m-btn-rrule-trigger') as HTMLButtonElement;

  const pickerSheet = document.getElementById('m-custom-picker-sheet') as HTMLElement;
  const pickerTitle = document.getElementById('m-picker-sheet-title') as HTMLElement;
  const pickerCloseBtn = document.getElementById('m-picker-sheet-close') as HTMLButtonElement;
  const pickerOptionsList = document.getElementById('m-picker-sheet-options') as HTMLElement;

  const deleteBtn = document.getElementById('m-btn-delete') as HTMLButtonElement;
  const cancelBtn = document.getElementById('m-btn-cancel') as HTMLButtonElement;
  const modalCloseBtn = document.getElementById('m-btn-modal-close') as HTMLButtonElement;
  const saveBtn = document.getElementById('m-btn-save') as HTMLButtonElement;

  const categoryChips = document.querySelectorAll<HTMLButtonElement>('#m-category-selector .m-cat-chip');
  const presetChips = document.querySelectorAll<HTMLButtonElement>('#m-preset-chips .m-preset-chip');
  const durationButtons = document.querySelectorAll<HTMLButtonElement>('#m-duration-bar .m-dur-btn');

  let initialValues = '';
  let closingTimer: ReturnType<typeof setTimeout> | undefined;

  function blurActiveInput() {
    if (document.activeElement === titleInput || document.activeElement === notesInput) {
      (document.activeElement as HTMLElement).blur();
    }
  }

  function formValues(): string {
    return JSON.stringify([
      titleInput?.value, notesInput?.value, categoryInput?.value, allDayCheckbox?.checked,
      startDateInput?.value, startTimeInput?.value, endDateInput?.value, endTimeInput?.value,
      reminderInput?.value, rruleInput?.value
    ]);
  }

  function syncCategoryUI(cat: string) {
    if (categoryInput) categoryInput.value = cat;
    categoryChips.forEach((chip) => {
      if (chip.getAttribute('data-cat') === cat) {
        chip.classList.add('is-selected');
      } else {
        chip.classList.remove('is-selected');
      }
    });
  }

  function setReminder(values: string | string[]) {
    const arr = parseReminderValues(values);
    const nonNegative = arr.filter((v) => v !== '-1' && v !== '');
    const finalVal = nonNegative.length > 0 ? nonNegative.join(',') : '-1';
    if (reminderInput) reminderInput.value = finalVal;
    if (reminderLabel) reminderLabel.textContent = getReminderLabel(arr);
  }

  function setRrule(val: string) {
    if (rruleInput) rruleInput.value = val;
    if (rruleLabel) rruleLabel.textContent = getRruleLabel(val);
  }

  function updateTitleClearBtn() {
    if (titleClearBtn) {
      titleClearBtn.style.display = titleInput.value.length > 0 ? 'flex' : 'none';
    }
  }

  function updateNotesCounter() {
    if (notesCounter && notesInput) {
      notesCounter.textContent = `${notesInput.value.length} / 2000`;
    }
  }

  const customPicker = createCustomPickerController({
    pickerSheet,
    pickerTitle,
    pickerCloseBtn,
    pickerOptionsList,
    blurActiveInput
  });

  const timeControls = createTimeControls({
    startDateInput,
    startTimeInput,
    endDateInput,
    endTimeInput,
    allDayCheckbox,
    durationBar,
    durationLabel,
    durationButtons,
    blurActiveInput
  });

  function getConflictBanner(): HTMLElement | null {
    let banner = document.getElementById('m-event-conflict-banner');
    if (!banner && form && typeof document.createElement === 'function') {
      banner = document.createElement('div');
      banner.id = 'm-event-conflict-banner';
      banner.className = 'm-event-conflict-banner';
      banner.setAttribute('role', 'alert');
      banner.style.display = 'none';
      form.appendChild?.(banner);
    }
    return banner;
  }

  function clearConflictBanner(): void {
    const banner = document.getElementById('m-event-conflict-banner');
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
    list.className = 'm-event-conflict-list';
    for (const conflict of conflicts) {
      const li = document.createElement('li');
      li.textContent = `${conflict.event.title}（重叠 ${conflict.overlapMinutes} 分钟）`;
      list.appendChild(li);
    }
    banner.appendChild(list);
    banner.style.display = 'block';
  }

  function refreshLiveConflicts(): void {
    const startTs = timeControls.getStartMillis();
    const endTs = timeControls.getEndMillis();
    renderConflictBanner(startTs, endTs, ctx.editingEventId ?? undefined);
  }

  let returnToChat: ((saved?: CalendarEvent) => void) | undefined;
  let restoreSource: CalendarEvent | undefined;
  let savedForChat: CalendarEvent | undefined;
  let openGeneration = 0;
  let saving = false;

  function closeModal(force = false) {
    blurActiveInput();
    if (!force && initialValues !== formValues()) {
      const confirmDiscard = confirm('当前有未保存的日程内容，确定要退出吗？');
      if (!confirmDiscard) return false;
    }

    customPicker.closeCustomPicker();
    clearConflictBanner();
    if (modal) {
      modal.classList.remove('is-open');
      clearTimeout(closingTimer);
      closingTimer = setTimeout(() => {
        modal.style.display = 'none';
        form?.reset();
        ctx.editingEventId = null;
      }, 260);
    }
    const done = returnToChat;
    const saved = savedForChat;
    returnToChat = undefined;
    restoreSource = undefined;
    savedForChat = undefined;
    done?.(saved);
    return true;
  }

  function showModal() {
    clearTimeout(closingTimer);
    initialValues = formValues();
    if (modal) {
      modal.style.display = 'flex';
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          modal.classList.add('is-open');
        });
      } else {
        modal.classList.add('is-open');
      }
    }
  }

  function openForDate(dateKey: string, initialMinute?: number) {
    openGeneration += 1;
    saving = false;
    ctx.editingEventId = null;
    modalTitle.textContent = '新建日程';
    deleteBtn.style.display = 'none';
    form.reset();

    startDateInput.value = dateKey;
    endDateInput.value = dateKey;

    if (initialMinute !== undefined && initialMinute >= 0) {
      startTimeInput.value = formatMinutesToTime(initialMinute);
      endTimeInput.value = formatMinutesToTime(Math.min(1440, initialMinute + 60));
    } else {
      const now = new Date();
      const todayStr = formatDateInputValue(now);
      if (dateKey === todayStr) {
        const curM = now.getHours() * 60 + now.getMinutes();
        const nextM = Math.min(1410, Math.ceil((curM + 5) / 5) * 5);
        startTimeInput.value = formatMinutesToTime(nextM);
        endTimeInput.value = formatMinutesToTime(Math.min(1440, nextM + 60));
      } else {
        startTimeInput.value = '09:00';
        endTimeInput.value = '10:00';
      }
    }
    timeControls.setLastDurationMinutes(60);

    allDayCheckbox.checked = false;
    syncCategoryUI('work');
    setReminder('0');
    setRrule('');

    timeControls.updateAllDayState();
    updateTitleClearBtn();
    updateNotesCounter();
    refreshLiveConflicts();
    showModal();
  }

  function populateFromEvent(evt: CalendarEvent) {
    titleInput.value = evt.title || '';
    notesInput.value = evt.notes || '';

    const s = new Date(evt.start_timestamp);
    const e = new Date(evt.end_timestamp);

    startDateInput.value = formatDateInputValue(s);
    endDateInput.value = formatDateInputValue(e);
    startTimeInput.value = formatTimeInputValue(s);
    endTimeInput.value = formatTimeInputValue(e);

    timeControls.setLastDurationMinutes(
      Math.max(15, Math.round((evt.end_timestamp - evt.start_timestamp) / 60000))
    );

    allDayCheckbox.checked = !!evt.is_all_day;
    syncCategoryUI(evt.category_id || 'work');
    setRrule(evt.rrule || '');

    const existingReminders =
      evt.reminders && evt.reminders.length > 0
        ? evt.reminders.map((r) => String(r.minutes_before))
        : ['-1'];
    setReminder(existingReminders);

    timeControls.updateAllDayState();
    updateTitleClearBtn();
    updateNotesCounter();
  }

  function openForEdit(evt: CalendarEvent, onClose?: (saved?: CalendarEvent) => void) {
    openGeneration += 1;
    saving = false;
    returnToChat = onClose;
    restoreSource = undefined;
    ctx.editingEventId = evt.id;
    modalTitle.textContent = '编辑日程';
    deleteBtn.style.display = 'flex';

    populateFromEvent(evt);
    renderConflictBanner(evt.start_timestamp, evt.end_timestamp, evt.id);
    showModal();
  }

  function openForDraft(draft: CalendarEvent, onClose?: (saved?: CalendarEvent) => void, manual?: boolean) {
    openGeneration += 1;
    saving = false;
    returnToChat = onClose;
    restoreSource = onClose ? draft : undefined;
    ctx.editingEventId = null;
    modalTitle.textContent = '新建日程';
    deleteBtn.style.display = 'none';

    populateFromEvent(draft);
    renderConflictBanner(draft.start_timestamp, draft.end_timestamp);
    showModal();
    if (restoreSource) modalTitle.textContent = manual ? '手动填写日程' : '恢复并编辑日程';
  }

  titleInput?.addEventListener('input', updateTitleClearBtn);
  titleClearBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    titleInput.value = '';
    updateTitleClearBtn();
    blurActiveInput();
  });

  notesInput?.addEventListener('input', updateNotesCounter);
  startDateInput?.addEventListener('change', refreshLiveConflicts);
  startTimeInput?.addEventListener('change', refreshLiveConflicts);
  endDateInput?.addEventListener('change', refreshLiveConflicts);
  endTimeInput?.addEventListener('change', refreshLiveConflicts);
  allDayCheckbox?.addEventListener('change', refreshLiveConflicts);
  durationButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      refreshLiveConflicts();
    });
  });

  presetChips.forEach((chip) => {
    chip.addEventListener('click', (e) => {
      e.preventDefault();
      blurActiveInput();
      const pTitle = chip.getAttribute('data-title');
      const pCat = chip.getAttribute('data-cat');
      if (pTitle) {
        if (titleInput.value.trim() && titleInput.value !== pTitle &&
            !confirm(`将现有标题替换为「${pTitle}」？`)) return;
        titleInput.value = pTitle;
        updateTitleClearBtn();
      }
      if (pCat) syncCategoryUI(pCat);
    });
  });

  categoryChips.forEach((chip) => {
    chip.addEventListener('click', (e) => {
      e.preventDefault();
      blurActiveInput();
      const cat = chip.getAttribute('data-cat');
      if (cat) syncCategoryUI(cat);
    });
  });

  reminderTrigger?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    blurActiveInput();
    promptReminderSettings(true);
    customPicker.openCustomPicker(
      '事件提醒 (可多选)',
      REMINDER_OPTIONS,
      reminderInput?.value || '-1',
      (val) => setReminder(val),
      true
    );
  });

  rruleTrigger?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    blurActiveInput();
    customPicker.openCustomPicker(
      '重复规则',
      RRULE_OPTIONS,
      rruleInput?.value || '',
      (val) => setRrule(val as string)
    );
  });

  cancelBtn?.addEventListener('click', () => {
    blurActiveInput();
    closeModal(false);
  });

  modalCloseBtn?.addEventListener('click', () => {
    blurActiveInput();
    closeModal(false);
  });

  saveBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    blurActiveInput();
    if (!form) return;
    if (form.reportValidity && !form.reportValidity()) return;
    if (form.requestSubmit) {
      form.requestSubmit();
    } else {
      form.dispatchEvent(new Event('submit', { cancelable: true }));
    }
  });

  deleteBtn?.addEventListener('click', async () => {
    blurActiveInput();
    if (!ctx.editingEventId || saving) return;
    if (!confirm('确定要删除此日程吗？删除后无法恢复。')) return;

    const gen = openGeneration;
    const delId = ctx.editingEventId;
    const before = ctx.events;
    const edited = before.filter((e) => e.id !== delId);
    saving = true;
    try {
      await commitEventChanges(ctx, before, edited);
      if (!await syncAllEventsToScheduler(ctx.events)) alert('日程已删除，但提醒未能更新，请在系统设置中重新校准。');
    } catch (error) {
      alert(
        error instanceof CalendarEditConflict
          ? '日程已在其他位置变更，本次未删除。请重新打开最新日程。'
          : '删除失败，请重试。'
      );
      return;
    } finally {
      saving = false;
    }
    if (gen === openGeneration) closeModal(true);
    onEventSavedOrDeleted();
  });

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    blurActiveInput();
    if (saving) return;
    const title = titleInput.value.trim();
    if (!title) {
      alert('请输入日程标题');
      titleInput.focus();
      return;
    }

    const isAllDay = allDayCheckbox.checked;
    const startTimestamp = timeControls.getStartMillis();
    let endTimestamp = timeControls.getEndMillis();
    if (endTimestamp < startTimestamp) {
      endTimestamp = startTimestamp + 30 * 60 * 1000;
    }

    const reminderVals = (reminderInput?.value || '-1')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s !== '' && s !== '-1');
    const reminders = reminderVals.map((val) => ({
      minutes_before: parseInt(val, 10)
    }));

    const gen = openGeneration;
    const before = ctx.events;
    const edited = structuredClone(before);
    const previous = restoreSource ?? edited.find(e => e.id === ctx.editingEventId);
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
      is_all_day: isAllDay,
      category_id: categoryInput?.value || 'work',
      rrule: rruleInput?.value || undefined,
      status: previous?.status ?? 'CONFIRMED',
      created_at: previous?.created_at ?? Date.now(),
      updated_at: Date.now(),
      is_deleted: 0,
      reminders
    };

    const parseResult = CalendarEventSchema.safeParse(eventPayload);
    if (!parseResult.success) {
      alert(`表单验证失败: ${parseResult.error.errors[0]?.message}`);
      return;
    }

    if (ctx.editingEventId) {
      const idx = edited.findIndex((x) => x.id === ctx.editingEventId);
      if (idx !== -1) edited[idx] = parseResult.data;
    } else {
      edited.push(parseResult.data);
    }

    saving = true;
    try {
      await commitEventChanges(ctx, before, edited);
      // Commit the whole replacement before dismissing the form. There is no cancel-then-add gap.
      if (!await syncAllEventsToScheduler(ctx.events)) alert('日程已保存，但提醒未能更新，请在系统设置中重新校准。');
    } catch (error) {
      alert(
        error instanceof CalendarEditConflict
          ? '日程已在其他位置变更，本次未保存。输入已保留，请重新打开最新日程编辑。'
          : '保存失败，输入已保留，请重试。'
      );
      return;
    } finally {
      saving = false;
    }

    savedForChat = parseResult.data;

    if (reminders.length > 0 && eventPayload.status !== 'CANCELLED' && eventPayload.status !== 'COMPLETED') {
      promptReminderSettings(false);
    }

    if (gen === openGeneration) closeModal(true);
    onEventSavedOrDeleted();
  });

  return {
    openForDate,
    openForEdit,
    openForDraft,
    close: closeModal,
    isOpen: () => modal.style.display === 'flex'
  };
}
