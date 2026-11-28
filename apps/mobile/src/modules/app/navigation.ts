import { CalendarAppContext, getWeekRange } from '../calendar-state';
import { getMonthMatrix } from '../calendar-views';

export interface MobileNavigator {
  navigatePrev: () => void;
  navigateNext: () => void;
  navigateWeek: (direction: 'next' | 'prev') => void;
  triggerNavigateWithAnim: (dir: 'next' | 'prev') => void;
}

export function updateTodayBtnVisibility(state: CalendarAppContext): void {
  const now = new Date();
  const todayY = now.getFullYear();
  const todayM = now.getMonth() + 1;
  const todayD = now.getDate();
  const todayKey = `${todayY}-${String(todayM).padStart(2, '0')}-${String(todayD).padStart(2, '0')}`;

  let isToday = false;
  if (state.currentView === 'month') {
    isToday = state.currentYear === todayY && state.currentMonth === todayM && state.selectedDateKey === todayKey;
  } else if (state.currentView === 'day') {
    isToday = state.currentYear === todayY && state.currentMonth === todayM && state.currentDay === todayD;
  } else if (state.currentView === 'week') {
    const [s, e] = getWeekRange(state.currentYear, state.currentMonth, state.currentDay);
    isToday = now >= s && now <= e && state.selectedDateKey === todayKey;
  } else if (state.currentView === 'year') {
    isToday = state.currentYear === todayY;
  }

  const btnToday = document.getElementById('m-btn-today');
  if (btnToday) {
    btnToday.style.display = isToday ? 'none' : 'flex';
  }
}

export function createMobileNavigator(
  state: CalendarAppContext,
  renderActiveView: () => void,
  onMonthNavigated: () => void
): MobileNavigator {
  function navigatePeriod(dir: 'prev' | 'next'): void {
    const step = dir === 'next' ? 1 : -1;

    if (state.currentView === 'year') {
      state.currentYear += step;
    } else if (state.currentView === 'month') {
      state.currentMonth += step;
      if (state.currentMonth < 1) {
        state.currentMonth = 12;
        state.currentYear--;
      } else if (state.currentMonth > 12) {
        state.currentMonth = 1;
        state.currentYear++;
      }
      onMonthNavigated();
      const now = new Date();
      const todayY = now.getFullYear();
      const todayM = now.getMonth() + 1;
      const newMonthCells = getMonthMatrix(state.currentYear, state.currentMonth);
      if (!newMonthCells.some((c) => c.dateKey === state.selectedDateKey)) {
        if (state.currentYear === todayY && state.currentMonth === todayM) {
          state.selectedDateKey = `${todayY}-${String(todayM).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        } else {
          state.selectedDateKey = `${state.currentYear}-${String(state.currentMonth).padStart(2, '0')}-01`;
        }
      }
    } else if (state.currentView === 'week' || state.currentView === 'day') {
      const dayDelta = state.currentView === 'week' ? 7 * step : step;
      const d = new Date(state.currentYear, state.currentMonth - 1, state.currentDay + dayDelta);
      state.currentYear = d.getFullYear();
      state.currentMonth = d.getMonth() + 1;
      state.currentDay = d.getDate();
      state.selectedDateKey = `${state.currentYear}-${String(state.currentMonth).padStart(2, '0')}-${String(state.currentDay).padStart(2, '0')}`;
    }

    renderActiveView();
  }

  function navigateWeek(direction: 'next' | 'prev'): void {
    const [y, m, d] = state.selectedDateKey.split('-').map(Number);
    if (!y || !m || !d) return;
    const offset = direction === 'next' ? 7 : -7;
    const targetDate = new Date(y, m - 1, d + offset);
    const targetY = targetDate.getFullYear();
    const targetM = targetDate.getMonth() + 1;
    const targetD = targetDate.getDate();
    const targetKey = `${targetY}-${String(targetM).padStart(2, '0')}-${String(targetD).padStart(2, '0')}`;

    state.currentYear = targetY;
    state.currentMonth = targetM;
    state.currentDay = targetD;
    state.selectedDateKey = targetKey;
    renderActiveView();
  }

  function triggerNavigateWithAnim(dir: 'next' | 'prev'): void {
    navigatePeriod(dir);

    const activeContainer = document.getElementById(`m-view-container-${state.currentView}`);
    if (activeContainer) {
      activeContainer.style.transition = '';
      activeContainer.style.transform = '';
      activeContainer.classList.remove('anim-slide-next', 'anim-slide-prev');
      void activeContainer.offsetWidth;
      activeContainer.classList.add(dir === 'next' ? 'anim-slide-next' : 'anim-slide-prev');
    }
  }

  return {
    navigatePrev: () => navigatePeriod('prev'),
    navigateNext: () => navigatePeriod('next'),
    navigateWeek,
    triggerNavigateWithAnim
  };
}
