import { formatDateInputValue, formatDurationHtml, formatTimeInputValue } from './formatters';

export interface TimeControlsOptions {
  startDateInput: HTMLInputElement;
  startTimeInput: HTMLInputElement;
  endDateInput: HTMLInputElement;
  endTimeInput: HTMLInputElement;
  allDayCheckbox: HTMLInputElement;
  durationBar: HTMLElement | null;
  durationLabel: HTMLElement | null;
  durationButtons: NodeListOf<HTMLButtonElement>;
  blurActiveInput: () => void;
}

export function createTimeControls(opts: TimeControlsOptions) {
  const {
    startDateInput,
    startTimeInput,
    endDateInput,
    endTimeInput,
    allDayCheckbox,
    durationBar,
    durationLabel,
    durationButtons,
    blurActiveInput
  } = opts;

  let lastDurationMinutes = 60;
  let lastDurTapTime = 0;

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
    durationLabel.innerHTML = formatDurationHtml(diffMin);
  }

  function setEndMillis(targetEnd: number) {
    const d = new Date(targetEnd);
    endDateInput.value = formatDateInputValue(d);
    endTimeInput.value = formatTimeInputValue(d);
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

  durationButtons.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();

      const now = performance.now();
      if (now - lastDurTapTime < 80) return;
      lastDurTapTime = now;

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

  startTimeInput?.addEventListener('change', () => {
    if (!allDayCheckbox.checked && lastDurationMinutes > 0) {
      setEndMillis(getStartMillis() + lastDurationMinutes * 60 * 1000);
    } else {
      updateDurationDisplay();
    }
  });

  startDateInput?.addEventListener('change', () => {
    if (!allDayCheckbox.checked && lastDurationMinutes > 0) {
      setEndMillis(getStartMillis() + lastDurationMinutes * 60 * 1000);
    } else {
      if (!endDateInput.value || endDateInput.value < startDateInput.value) {
        endDateInput.value = startDateInput.value;
      }
      updateDurationDisplay();
    }
  });

  const handleEndChange = () => {
    const s = getStartMillis();
    const e = getEndMillis();
    if (e > s) {
      lastDurationMinutes = Math.round((e - s) / 60000);
    }
    updateDurationDisplay();
  };

  endTimeInput?.addEventListener('change', handleEndChange);
  endDateInput?.addEventListener('change', handleEndChange);

  allDayCheckbox?.addEventListener('change', () => {
    blurActiveInput();
    updateAllDayState();
  });

  return {
    getStartMillis,
    getEndMillis,
    updateDurationDisplay,
    updateAllDayState,
    setLastDurationMinutes: (minutes: number) => {
      lastDurationMinutes = minutes;
    }
  };
}
