import { CalendarEvent, CalendarEventSchema, EventStatus, generateUUID } from '@blocko/core';
import { CalendarAppContext, formatMinutesToTime } from './calendar-state';
import { saveStoredEvents } from './event-store';
import { mobileScheduler, initNotificationSystem, ensureNotificationPermission, checkAndPromptRemindersExemptionIfNeeded } from './services';

export interface MobileModalController {
  openForDate: (dateKey: string, initialMinute?: number) => void;
  openForEdit: (evt: CalendarEvent) => void;
  close: (force?: boolean) => void;
  isOpen: () => boolean;
}

interface PickerOption {
  label: string;
  value: string;
}

const REMINDER_OPTIONS: PickerOption[] = [
  { label: '不提醒', value: '-1' },
  { label: '正点', value: '0' },
  { label: '提前 5 分钟', value: '5' },
  { label: '提前 15 分钟', value: '15' },
  { label: '提前 30 分钟', value: '30' },
  { label: '提前 1 小时', value: '60' },
  { label: '提前 1 天', value: '1440' }
];

const RRULE_OPTIONS: PickerOption[] = [
  { label: '不重复', value: '' },
  { label: '每天重复', value: 'RRULE:FREQ=DAILY;INTERVAL=1' },
  { label: '工作日 (周一至周五)', value: 'RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' },
  { label: '每周重复', value: 'RRULE:FREQ=WEEKLY;INTERVAL=1' },
  { label: '每月重复', value: 'RRULE:FREQ=MONTHLY;INTERVAL=1' },
  { label: '每年重复', value: 'RRULE:FREQ=YEARLY;INTERVAL=1' }
];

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
  const pageBody = modal?.querySelector('.m-event-page-body') as HTMLElement | null;

  let initialTitle = '';
  let initialNotes = '';
  let lastDurationMinutes = 60;
  let lastDurTapTime = 0;
  let isPickerBusy = false;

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

  function getReminderLabel(values: string | string[]): string {
    const arr = Array.isArray(values)
      ? values
      : (values ? values.split(',').map((s) => s.trim()) : ['-1']);
    const nonNegative = arr.filter((v) => v !== '-1' && v !== '');
    if (nonNegative.length === 0) return '不提醒';

    if (nonNegative.length === 1) {
      const opt = REMINDER_OPTIONS.find((o) => o.value === nonNegative[0]);
      if (!opt) return '提醒';
      return opt.label.replace(/\s*（.*?）|\s*\(.*?\)/g, '');
    }

    nonNegative.sort((a, b) => Number(a) - Number(b));
    const shortNames = nonNegative.map((v) => {
      const opt = REMINDER_OPTIONS.find((o) => o.value === v);
      if (!opt) return v;
      return opt.label.replace('提前 ', '').replace(/\s*（.*?）|\s*\(.*?\)/g, '');
    });

    if (shortNames.length <= 2) {
      return shortNames.join('、');
    }
    return `已选${shortNames.length}项: ${shortNames.join('、')}`;
  }

  function getRruleLabel(val: string): string {
    const found = RRULE_OPTIONS.find((o) => o.value === val);
    return found ? found.label : '不重复';
  }

  function setReminder(values: string | string[]) {
    const arr = Array.isArray(values)
      ? values
      : (values ? values.split(',').map((s) => s.trim()) : ['-1']);
    const nonNegative = arr.filter((v) => v !== '-1' && v !== '');
    const finalVal = nonNegative.length > 0 ? nonNegative.join(',') : '-1';
    if (reminderInput) reminderInput.value = finalVal;
    if (reminderLabel) reminderLabel.textContent = getReminderLabel(arr);
  }

  function setRrule(val: string) {
    if (rruleInput) rruleInput.value = val;
    if (rruleLabel) rruleLabel.textContent = getRruleLabel(val);
  }

  function openCustomPicker(
    title: string,
    options: PickerOption[],
    currentValue: string | string[],
    onSelect: (val: string | string[]) => void,
    isMulti: boolean = false
  ) {
    if (isPickerBusy || !pickerSheet || !pickerOptionsList) return;
    blurActiveInput();

    pickerTitle.textContent = title;
    const selectedSet = new Set<string>(
      Array.isArray(currentValue)
        ? currentValue
        : (currentValue ? currentValue.split(',').map((s) => s.trim()).filter(Boolean) : ['-1'])
    );
    if (selectedSet.size === 0) selectedSet.add('-1');

    function renderOptions() {
      if (!pickerOptionsList) return;
      pickerOptionsList.innerHTML = options
        .map((opt) => {
          const isSelected = selectedSet.has(opt.value);
          return `
          <button type="button" class="m-picker-option ${isSelected ? 'is-selected' : ''}" data-value="${opt.value}">
            <span class="m-picker-option-label">${opt.label}</span>
            ${
              isSelected
                ? '<svg class="m-picker-option-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>'
                : ''
            }
          </button>
        `;
        })
        .join('');

      const optionBtns = pickerOptionsList.querySelectorAll<HTMLButtonElement>('.m-picker-option');
      optionBtns.forEach((btn) => {
        btn.addEventListener('click', (e: Event) => {
          e.preventDefault();
          e.stopPropagation();
          const val = btn.getAttribute('data-value') ?? '';

          if (!isMulti) {
            onSelect(val);
            closeCustomPicker();
            return;
          }

          if (val === '-1') {
            selectedSet.clear();
            selectedSet.add('-1');
          } else {
            selectedSet.delete('-1');
            if (selectedSet.has(val)) {
              selectedSet.delete(val);
            } else {
              selectedSet.add(val);
            }
            if (selectedSet.size === 0) {
              selectedSet.add('-1');
            }
          }

          renderOptions();
          onSelect(Array.from(selectedSet));
        });
      });
    }

    renderOptions();

    pickerSheet.classList.remove('is-closing');
    pickerSheet.style.display = 'flex';
    requestAnimationFrame(() => {
      pickerSheet.classList.add('is-open');
    });
  }

  function closeCustomPicker() {
    if (!pickerSheet || !pickerSheet.classList.contains('is-open')) return;
    isPickerBusy = true;
    pickerSheet.classList.remove('is-open');
    pickerSheet.classList.add('is-closing');
    setTimeout(() => {
      pickerSheet.style.display = 'none';
      pickerSheet.classList.remove('is-closing');
      isPickerBusy = false;
    }, 240);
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

  function getStartMillis(): number {
    const [sy, sm, sd] = startDateInput.value.split('-').map(Number);
    if (!sy || !sm || !sd) return Date.now();
    if (allDayCheckbox.checked) {
      return new Date(sy, sm - 1, sd, 0, 0, 0).getTime();
    }
    const [sh, smin] = (startTimeInput.value || '09:00').split(':').map(Number);
    return new Date(sy, sm - 1, sd, sh || 0, smin || 0).getTime();
  }

  function getEndMillis(): number {
    const [ey, em, ed] = endDateInput.value.split('-').map(Number);
    if (!ey || !em || !ed) return Date.now() + 3600000;
    if (allDayCheckbox.checked) {
      return new Date(ey, em - 1, ed, 23, 59, 59, 999).getTime();
    }
    const [eh, emin] = (endTimeInput.value || '10:00').split(':').map(Number);
    return new Date(ey, em - 1, ed, eh || 0, emin || 0).getTime();
  }

  function updateDurationDisplay() {
    if (!durationLabel) return;
    if (allDayCheckbox.checked) {
      durationLabel.innerHTML = '时长：<br><span class="m-duration-val">全天</span>';
      return;
    }
    const s = getStartMillis();
    const e = getEndMillis();
    const diffMin = Math.round((e - s) / (60 * 1000));
    if (diffMin <= 0) {
      durationLabel.innerHTML = '时长：<br><span class="m-duration-val">已早于开始</span>';
      return;
    }
    const hours = Math.floor(diffMin / 60);
    const mins = diffMin % 60;
    let valStr = '';
    if (hours > 0) {
      if (mins === 0) {
        valStr = `${hours}小时00分钟`;
      } else {
        valStr = `${hours}小时${mins}分钟`;
      }
    } else {
      valStr = `${mins}分钟`;
    }
    durationLabel.innerHTML = `时长：<br><span class="m-duration-val">${valStr}</span>`;
  }

  function setEndMillis(targetEnd: number) {
    const d = new Date(targetEnd);
    endDateInput.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    endTimeInput.value = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    updateDurationDisplay();
  }

  function updateAllDayState() {
    const isAllDay = allDayCheckbox.checked;
    const sGroup = document.getElementById('m-group-start-time');
    const eGroup = document.getElementById('m-group-end-time');
    if (sGroup && eGroup) {
      sGroup.style.display = isAllDay ? 'none' : 'block';
      eGroup.style.display = isAllDay ? 'none' : 'block';
    }
    if (durationBar) {
      durationBar.style.display = isAllDay ? 'none' : 'flex';
    }
    updateDurationDisplay();
  }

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
      lastDurationMinutes = 60;
    } else {
      const now = new Date();
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      if (dateKey === todayStr) {
        const curM = now.getHours() * 60 + now.getMinutes();
        const nextM = Math.min(1410, Math.ceil((curM + 5) / 5) * 5);
        startTimeInput.value = formatMinutesToTime(nextM);
        endTimeInput.value = formatMinutesToTime(Math.min(1440, nextM + 60));
      } else {
        startTimeInput.value = '09:00';
        endTimeInput.value = '10:00';
      }
      lastDurationMinutes = 60;
    }

    allDayCheckbox.checked = false;
    syncCategoryUI('work');
    setReminder('0');
    setRrule('');

    updateAllDayState();
    updateTitleClearBtn();
    updateNotesCounter();

    modal.style.display = 'flex';
    requestAnimationFrame(() => {
      modal.classList.add('is-open');
    });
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

    startDateInput.value = `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, '0')}-${String(s.getDate()).padStart(2, '0')}`;
    endDateInput.value = `${e.getFullYear()}-${String(e.getMonth() + 1).padStart(2, '0')}-${String(e.getDate()).padStart(2, '0')}`;
    startTimeInput.value = `${String(s.getHours()).padStart(2, '0')}:${String(s.getMinutes()).padStart(2, '0')}`;
    endTimeInput.value = `${String(e.getHours()).padStart(2, '0')}:${String(e.getMinutes()).padStart(2, '0')}`;

    lastDurationMinutes = Math.max(15, Math.round((evt.end_timestamp - evt.start_timestamp) / 60000));

    allDayCheckbox.checked = !!evt.is_all_day;
    syncCategoryUI(evt.category_id || 'work');
    setRrule(evt.rrule || '');

    const existingReminders = evt.reminders && evt.reminders.length > 0
      ? evt.reminders.map((r) => String(r.minutes_before))
      : ['-1'];
    setReminder(existingReminders);

    updateAllDayState();
    updateTitleClearBtn();
    updateNotesCounter();

    modal.style.display = 'flex';
    requestAnimationFrame(() => {
      modal.classList.add('is-open');
    });
  }

  // Title clear button - do not force focus back
  titleInput?.addEventListener('input', updateTitleClearBtn);
  titleClearBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    titleInput.value = '';
    updateTitleClearBtn();
    blurActiveInput();
  });

  notesInput?.addEventListener('input', updateNotesCounter);

  // Quick preset chips click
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
      if (pCat) {
        syncCategoryUI(pCat);
      }
    });
  });

  // Category chips click
  categoryChips.forEach((chip) => {
    chip.addEventListener('click', (e) => {
      e.preventDefault();
      blurActiveInput();
      const cat = chip.getAttribute('data-cat');
      if (cat) syncCategoryUI(cat);
    });
  });

  // Duration quick adjustments: 加减15分钟和一个小时四个选项 (Fast 80ms response + instant flash effect)
  durationButtons.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();

      const now = performance.now();
      if (now - lastDurTapTime < 80) return;
      lastDurTapTime = now;

      // Instant visual feedback: trigger flash animation immediately (一亮立马快速暗淡)
      btn.classList.remove('btn-flash');
      void btn.offsetWidth;
      btn.classList.add('btn-flash');

      const deltaMin = parseInt(btn.getAttribute('data-delta') || '0', 10);
      const s = getStartMillis();
      const curEnd = getEndMillis();
      const curDuration = Math.max(15, Math.round((curEnd - s) / 60000));
      const nextDuration = Math.max(15, curDuration + deltaMin);
      lastDurationMinutes = nextDuration;
      setEndMillis(s + nextDuration * 60 * 1000);
    });
  });

  // Custom picker triggers (Fix click-through bug)
  reminderTrigger?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    blurActiveInput();
    ensureNotificationPermission(true).catch(() => {});
    checkAndPromptRemindersExemptionIfNeeded().catch(() => {});
    openCustomPicker('事件提醒 (可多选)', REMINDER_OPTIONS, reminderInput?.value || '-1', (val) => {
      setReminder(val);
    }, true);
  });

  rruleTrigger?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    blurActiveInput();
    openCustomPicker('重复规则', RRULE_OPTIONS, rruleInput?.value || '', (val) => {
      setRrule(val as string);
    });
  });

  pickerCloseBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    closeCustomPicker();
  });

  pickerSheet?.addEventListener('click', (e) => {
    if (e.target === pickerSheet) {
      e.preventDefault();
      e.stopPropagation();
      closeCustomPicker();
    }
  });

  // Time linkage
  startTimeInput?.addEventListener('change', () => {
    if (!allDayCheckbox.checked && lastDurationMinutes > 0) {
      const s = getStartMillis();
      setEndMillis(s + lastDurationMinutes * 60 * 1000);
    } else {
      updateDurationDisplay();
    }
  });

  startDateInput?.addEventListener('change', () => {
    if (!allDayCheckbox.checked && lastDurationMinutes > 0) {
      const s = getStartMillis();
      setEndMillis(s + lastDurationMinutes * 60 * 1000);
    } else {
      endDateInput.value = startDateInput.value;
      updateDurationDisplay();
    }
  });

  endTimeInput?.addEventListener('change', () => {
    const s = getStartMillis();
    const e = getEndMillis();
    if (e > s) {
      lastDurationMinutes = Math.round((e - s) / 60000);
    }
    updateDurationDisplay();
  });

  endDateInput?.addEventListener('change', () => {
    const s = getStartMillis();
    const e = getEndMillis();
    if (e > s) {
      lastDurationMinutes = Math.round((e - s) / 60000);
    }
    updateDurationDisplay();
  });

  allDayCheckbox?.addEventListener('change', () => {
    blurActiveInput();
    updateAllDayState();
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
    if (form) {
      if (form.reportValidity && !form.reportValidity()) return;
      form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true }));
    }
  });

  deleteBtn?.addEventListener('click', () => {
    blurActiveInput();
    if (!ctx.editingEventId) return;
    const confirmDel = confirm('确定要删除此日程吗？删除后无法恢复。');
    if (!confirmDel) return;

    const delId = ctx.editingEventId;
    ctx.events = ctx.events.filter((e) => e.id !== delId);
    saveStoredEvents(ctx.events);
    for (const opt of REMINDER_OPTIONS) {
      if (opt.value !== '-1') {
        mobileScheduler.cancel(`remind-${delId}-${opt.value}`).catch(() => {});
      }
    }
    mobileScheduler.cancel(`remind-${delId}`).catch(() => {});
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
    const startTimestamp = getStartMillis();
    let endTimestamp = getEndMillis();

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

    // Cancel old reminder items if editing
    if (ctx.editingEventId) {
      for (const opt of REMINDER_OPTIONS) {
        if (opt.value !== '-1') {
          mobileScheduler.cancel(`remind-${ctx.editingEventId}-${opt.value}`).catch(() => {});
        }
      }
      mobileScheduler.cancel(`remind-${ctx.editingEventId}`).catch(() => {});
    }

    // Schedule all active reminders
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
          mobileScheduler.schedule({
            id: `remind-${eventPayload.id}-${r.minutes_before}`,
            title: `日程提醒: ${eventPayload.title}`,
            body: triggerTime === startTimestamp
              ? '您的日程时间已到'
              : `即将于 ${new Date(startTimestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} 开始`,
            triggerTimestamp: triggerTime
          }).catch(() => {});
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
