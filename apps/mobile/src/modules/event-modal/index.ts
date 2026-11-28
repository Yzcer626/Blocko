import { CalendarEvent, CalendarEventSchema, EventStatus, generateUUID } from '@blocko/core';
import { CalendarAppContext, formatMinutesToTime } from '../calendar-state';
import { saveStoredEvents } from '../event-store';
import {
  checkAndPromptRemindersExemptionIfNeeded,
  ensureNotificationPermission,
  mobileScheduler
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

function cancelEventReminders(eventId: string) {
  for (const opt of REMINDER_OPTIONS) {
    if (opt.value !== '-1') {
      mobileScheduler.cancel(`remind-${eventId}-${opt.value}`).catch(() => {});
    }
  }
  mobileScheduler.cancel(`remind-${eventId}`).catch(() => {});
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

  let initialTitle = '';
  let initialNotes = '';

  function blurActiveInput() {
    if (document.activeElement === titleInput || document.activeElement === notesInput) {
      (document.activeElement as HTMLElement).blur();
    }
  }

  function isDirty(): boolean {
    return (
      (titleInput?.value || '').trim() !== initialTitle ||
      (notesInput?.value || '').trim() !== initialNotes
    );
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

  function closeModal(force = false) {
    blurActiveInput();
    if (!force && isDirty()) {
      const confirmDiscard = confirm('当前有未保存的日程内容，确定要退出吗？');
      if (!confirmDiscard) return;
    }

    if (modal) {
      modal.classList.remove('is-open');
      setTimeout(() => {
        modal.style.display = 'none';
        form?.reset();
        ctx.editingEventId = null;
        initialTitle = '';
        initialNotes = '';
      }, 260);
    }
  }

  function showModal() {
    modal.style.display = 'flex';
    requestAnimationFrame(() => {
      modal.classList.add('is-open');
    });
  }

  function openForDate(dateKey: string, initialMinute?: number) {
    ctx.editingEventId = null;
    modalTitle.textContent = '新建日程';
    deleteBtn.style.display = 'none';
    form.reset();

    initialTitle = '';
    initialNotes = '';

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
    showModal();
  }

  function openForEdit(evt: CalendarEvent) {
    ctx.editingEventId = evt.id;
    modalTitle.textContent = '编辑日程';
    deleteBtn.style.display = 'flex';

    initialTitle = evt.title;
    initialNotes = evt.notes || '';

    titleInput.value = evt.title;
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
    showModal();
  }

  titleInput?.addEventListener('input', updateTitleClearBtn);
  titleClearBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    titleInput.value = '';
    updateTitleClearBtn();
    blurActiveInput();
  });

  notesInput?.addEventListener('input', updateNotesCounter);

  presetChips.forEach((chip) => {
    chip.addEventListener('click', (e) => {
      e.preventDefault();
      blurActiveInput();
      const pTitle = chip.getAttribute('data-title');
      const pCat = chip.getAttribute('data-cat');
      if (pTitle) {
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
    ensureNotificationPermission(true).catch(() => {});
    checkAndPromptRemindersExemptionIfNeeded().catch(() => {});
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

  deleteBtn?.addEventListener('click', () => {
    blurActiveInput();
    if (!ctx.editingEventId) return;
    if (!confirm('确定要删除此日程吗？删除后无法恢复。')) return;

    const delId = ctx.editingEventId;
    ctx.events = ctx.events.filter((e) => e.id !== delId);
    saveStoredEvents(ctx.events);
    cancelEventReminders(delId);
    closeModal(true);
    onEventSavedOrDeleted();
  });

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    blurActiveInput();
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

    const eventPayload: CalendarEvent = {
      id: ctx.editingEventId || generateUUID(),
      title,
      notes: notesInput.value.trim() || undefined,
      start_timestamp: startTimestamp,
      end_timestamp: endTimestamp,
      is_all_day: isAllDay,
      category_id: categoryInput?.value || 'work',
      rrule: rruleInput?.value || undefined,
      status: 'CONFIRMED' as EventStatus,
      created_at: Date.now(),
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
      const idx = ctx.events.findIndex((x) => x.id === ctx.editingEventId);
      if (idx !== -1) ctx.events[idx] = parseResult.data;
    } else {
      ctx.events.push(parseResult.data);
    }

    saveStoredEvents(ctx.events);

    if (ctx.editingEventId) {
      cancelEventReminders(ctx.editingEventId);
    }

    if (reminders.length > 0) {
      ensureNotificationPermission(false).catch(() => {});
      checkAndPromptRemindersExemptionIfNeeded().catch(() => {});
      const now = Date.now();
      for (const r of reminders) {
        let triggerTime = startTimestamp - r.minutes_before * 60 * 1000;
        if (triggerTime <= now && startTimestamp > now) {
          triggerTime = startTimestamp;
        }
        if (triggerTime > now) {
          mobileScheduler
            .schedule({
              id: `remind-${eventPayload.id}-${r.minutes_before}`,
              title: `日程提醒: ${eventPayload.title}`,
              body:
                triggerTime === startTimestamp
                  ? '您的日程时间已到'
                  : `即将于 ${new Date(startTimestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} 开始`,
              triggerTimestamp: triggerTime
            })
            .catch(() => {});
        }
      }
    }

    closeModal(true);
    onEventSavedOrDeleted();
  });

  return {
    openForDate,
    openForEdit,
    close: closeModal,
    isOpen: () => modal.style.display === 'flex'
  };
}
