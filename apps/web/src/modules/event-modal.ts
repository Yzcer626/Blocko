import { CalendarEvent, CalendarEventSchema, generateUUID } from '@blocko/core';
import { CalendarAppContext } from './calendar-state';
import { saveStoredEvents } from './event-store';
import { notificationScheduler } from './services';

export interface ModalController {
  openForDate: (dateKey: string) => void;
  openForDateAndTime: (dateKey: string, minute: number) => void;
  openForEdit: (evt: CalendarEvent) => void;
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
  const reminderSelect = document.getElementById('event-input-reminder') as HTMLSelectElement;
  const deleteBtn = document.getElementById('btn-modal-delete') as HTMLButtonElement;

  function closeModal() {
    if (modal) modal.style.display = 'none';
    form?.reset();
    ctx.editingEventId = null;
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

  function openForDate(dateKey: string) {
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

    modal.style.display = 'flex';
    titleInput.focus();
  }

  function openForDateAndTime(dateKey: string, minute: number) {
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

    modal.style.display = 'flex';
    titleInput.focus();
  }

  function openForEdit(evt: CalendarEvent) {
    ctx.editingEventId = evt.id;
    modalTitle.textContent = '编辑日程';
    deleteBtn.style.display = 'inline-block';

    titleInput.value = evt.title;
    notesInput.value = evt.notes || '';

    const s = new Date(evt.start_timestamp);
    const e = new Date(evt.end_timestamp);

    startDateInput.value = `${s.getFullYear()}-${String(s.getMonth() + 1).padStart(2, '0')}-${String(s.getDate()).padStart(2, '0')}`;
    endDateInput.value = `${e.getFullYear()}-${String(e.getMonth() + 1).padStart(2, '0')}-${String(e.getDate()).padStart(2, '0')}`;
    startTimeInput.value = `${String(s.getHours()).padStart(2, '0')}:${String(s.getMinutes()).padStart(2, '0')}`;
    endTimeInput.value = `${String(e.getHours()).padStart(2, '0')}:${String(e.getMinutes()).padStart(2, '0')}`;

    allDayCheckbox.checked = !!evt.is_all_day;
    categorySelect.value = evt.category_id || 'work';
    rruleSelect.value = evt.rrule || '';

    const firstReminder = evt.reminders && evt.reminders[0];
    if (firstReminder) {
      reminderSelect.value = String(firstReminder.minutes_before);
    } else {
      reminderSelect.value = '-1';
    }

    updateAllDayState();
    updateCharCounts();
    modal.style.display = 'flex';
    titleInput.focus();
  }

  titleInput.addEventListener('input', updateCharCounts);
  notesInput.addEventListener('input', updateCharCounts);
  allDayCheckbox.addEventListener('change', updateAllDayState);

  document.getElementById('btn-modal-close')?.addEventListener('click', closeModal);
  document.getElementById('btn-modal-cancel')?.addEventListener('click', closeModal);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  deleteBtn.addEventListener('click', () => {
    if (!ctx.editingEventId) return;
    ctx.events = ctx.events.filter((e) => e.id !== ctx.editingEventId);
    saveStoredEvents(ctx.events);
    closeModal();
    onEventSavedOrDeleted();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();

    const title = titleInput.value.trim();
    if (!title) {
      alert('请输入日程标题');
      return;
    }

    const isAllDay = allDayCheckbox.checked;
    let startTimestamp: number;
    let endTimestamp: number;

    const [sy, sm, sd] = startDateInput.value.split('-').map(Number);
    const [ey, em, ed] = endDateInput.value.split('-').map(Number);

    if (isAllDay) {
      startTimestamp = new Date(sy!, sm! - 1, sd!, 0, 0, 0).getTime();
      endTimestamp = new Date(ey!, em! - 1, ed!, 23, 59, 59, 999).getTime();
    } else {
      const [sh, smin] = startTimeInput.value.split(':').map(Number);
      const [eh, emin] = endTimeInput.value.split(':').map(Number);
      startTimestamp = new Date(sy!, sm! - 1, sd!, sh, smin).getTime();
      endTimestamp = new Date(ey!, em! - 1, ed!, eh, emin).getTime();
    }

    if (endTimestamp < startTimestamp) {
      endTimestamp = startTimestamp + 30 * 60 * 1000;
    }

    const reminderVal = parseInt(reminderSelect.value, 10);
    const reminders = reminderVal >= 0 ? [{ minutes_before: reminderVal }] : [];

    const eventPayload: CalendarEvent = {
      id: ctx.editingEventId || generateUUID(),
      title,
      start_timestamp: startTimestamp,
      end_timestamp: endTimestamp,
      is_all_day: isAllDay,
      category_id: categorySelect.value || 'work',
      status: 'CONFIRMED',
      created_at: Date.now(),
      updated_at: Date.now(),
      is_deleted: 0,
      reminders
    };

    if (notesInput.value.trim()) {
      eventPayload.notes = notesInput.value.trim();
    }
    if (rruleSelect.value) {
      eventPayload.rrule = rruleSelect.value;
    }

    const parseResult = CalendarEventSchema.safeParse(eventPayload);
    if (!parseResult.success) {
      alert(`表单数据验证失败: ${parseResult.error.errors[0]?.message}`);
      return;
    }

    if (ctx.editingEventId) {
      const idx = ctx.events.findIndex((x) => x.id === ctx.editingEventId);
      if (idx !== -1) {
        ctx.events[idx] = parseResult.data;
      }
    } else {
      ctx.events.push(parseResult.data);
    }

    saveStoredEvents(ctx.events);

    if (reminders.length > 0) {
      const triggerTime = startTimestamp - reminders[0]!.minutes_before * 60 * 1000;
      if (triggerTime > Date.now()) {
        notificationScheduler.schedule({
          id: `remind-${eventPayload.id}`,
          title: `日程提醒: ${eventPayload.title}`,
          body: `即将于 ${new Date(startTimestamp).toLocaleTimeString()} 开始`,
          triggerTimestamp: triggerTime
        });
      }
    }

    closeModal();
    onEventSavedOrDeleted();
  });

  return {
    openForDate,
    openForDateAndTime,
    openForEdit,
    close: closeModal,
    isOpen: () => modal.style.display === 'flex'
  };
}
