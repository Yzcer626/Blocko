import { CalendarEvent, CalendarEventSchema, generateUUID } from '@blocko/core';
import { CalendarAppContext } from './calendar-state';
import { saveStoredEvents } from './event-store';
import { mobileScheduler } from './services';

export interface MobileModalController {
  openForDate: (dateKey: string) => void;
  openForEdit: (evt: CalendarEvent) => void;
  close: () => void;
  isOpen: () => boolean;
}

export function initMobileEventModal(
  ctx: CalendarAppContext,
  onEventSavedOrDeleted: () => void
): MobileModalController {
  const modal = document.getElementById('m-event-modal') as HTMLElement;
  const modalTitle = document.getElementById('m-modal-title') as HTMLElement;
  const form = document.getElementById('m-event-form') as HTMLFormElement;
  const titleInput = document.getElementById('m-input-title') as HTMLInputElement;
  const notesInput = document.getElementById('m-input-notes') as HTMLTextAreaElement;
  const startDateInput = document.getElementById('m-input-start-date') as HTMLInputElement;
  const startTimeInput = document.getElementById('m-input-start-time') as HTMLInputElement;
  const endDateInput = document.getElementById('m-input-end-date') as HTMLInputElement;
  const endTimeInput = document.getElementById('m-input-end-time') as HTMLInputElement;
  const allDayCheckbox = document.getElementById('m-input-all-day') as HTMLInputElement;
  const categorySelect = document.getElementById('m-input-category') as HTMLSelectElement;
  const rruleSelect = document.getElementById('m-input-rrule') as HTMLSelectElement;
  const reminderSelect = document.getElementById('m-input-reminder') as HTMLSelectElement;
  const deleteBtn = document.getElementById('m-btn-delete') as HTMLButtonElement;

  function closeModal() {
    if (modal) modal.style.display = 'none';
    form?.reset();
    ctx.editingEventId = null;
  }

  function updateAllDayState() {
    const isAllDay = allDayCheckbox.checked;
    const sGroup = document.getElementById('m-group-start-time');
    const eGroup = document.getElementById('m-group-end-time');
    if (sGroup && eGroup) {
      sGroup.style.display = isAllDay ? 'none' : 'flex';
      eGroup.style.display = isAllDay ? 'none' : 'flex';
    }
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
    reminderSelect.value = firstReminder ? String(firstReminder.minutes_before) : '-1';

    updateAllDayState();
    modal.style.display = 'flex';
    titleInput.focus();
  }

  allDayCheckbox.addEventListener('change', updateAllDayState);
  document.getElementById('m-btn-modal-close')?.addEventListener('click', closeModal);
  document.getElementById('m-btn-cancel')?.addEventListener('click', closeModal);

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
    if (!title) return;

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
      notes: notesInput.value.trim() || undefined,
      start_timestamp: startTimestamp,
      end_timestamp: endTimestamp,
      is_all_day: isAllDay,
      category_id: categorySelect.value || 'work',
      rrule: rruleSelect.value || undefined,
      status: 'CONFIRMED',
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

    if (reminders.length > 0) {
      const triggerTime = startTimestamp - reminders[0]!.minutes_before * 60 * 1000;
      if (triggerTime > Date.now()) {
        mobileScheduler.schedule({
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
    openForEdit,
    close: closeModal,
    isOpen: () => modal.style.display === 'flex'
  };
}
