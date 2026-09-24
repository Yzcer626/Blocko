import './style.css';
import { CalendarEvent } from '@blocko/core';
import { mobileScheduler } from './modules/services';
import { loadStoredEvents } from './modules/event-store';
import { CalendarAppContext, CalendarViewType } from './modules/calendar-state';
import { MOBILE_TEMPLATE_HTML } from './modules/template';
import {
  updatePeriodLabel,
  renderMonthView,
  renderWeekView,
  renderDayView,
  renderYearView,
  renderSidebarDetails
} from './modules/calendar-views';
import { initMobileEventModal } from './modules/event-modal';
import { initMobileSkinStore } from './modules/skin-settings';

export { mobileScheduler };

// Listen to native app state transition
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      mobileScheduler.rebalance();
    }
  });
}

function initMobileApp() {
  const app = document.getElementById('app');
  if (!app) return;

  const now = new Date();
  const state: CalendarAppContext = {
    currentYear: now.getFullYear(),
    currentMonth: now.getMonth() + 1,
    currentDay: now.getDate(),
    currentView: 'month',
    selectedDateKey: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`,
    expandedWeekDayKey: null,
    events: loadStoredEvents(),
    editingEventId: null
  };

  app.innerHTML = MOBILE_TEMPLATE_HTML;

  initMobileSkinStore(() => {
    renderActiveView();
  });

  function renderActiveView() {
    updatePeriodLabel(state);

    document.querySelectorAll('.m-view-container').forEach((el) => el.classList.remove('active'));
    document.querySelectorAll('.m-view-tab').forEach((btn) => btn.classList.remove('active'));

    document.getElementById(`m-tab-${state.currentView}`)?.classList.add('active');
    document.getElementById(`m-view-container-${state.currentView}`)?.classList.add('active');

    const handlers = {
      onSelectDate: (dateKey: string, y: number, m: number, d: number) => {
        state.selectedDateKey = dateKey;
        state.currentYear = y;
        state.currentMonth = m;
        state.currentDay = d;
        renderSidebarDetails(state, handlers);
      },
      onOpenCreateModal: (dateKey: string) => {
        eventModal.openForDate(dateKey);
      },
      onOpenEditModal: (evt: CalendarEvent) => {
        eventModal.openForEdit(evt);
      },
      onRefreshView: () => {
        renderActiveView();
      }
    };

    if (state.currentView === 'month') renderMonthView(state, handlers);
    else if (state.currentView === 'week') renderWeekView(state, handlers);
    else if (state.currentView === 'day') renderDayView(state, handlers);
    else if (state.currentView === 'year') renderYearView(state, handlers);

    renderSidebarDetails(state, handlers);
  }

  const eventModal = initMobileEventModal(state, () => {
    renderActiveView();
  });

  // Navigation listeners
  document.querySelectorAll('.m-view-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = btn.getAttribute('data-view') as CalendarViewType;
      if (v) {
        state.currentView = v;
        renderActiveView();
      }
    });
  });

  document.getElementById('m-btn-prev')?.addEventListener('click', () => {
    if (state.currentView === 'year') state.currentYear--;
    else if (state.currentView === 'month') {
      state.currentMonth--;
      if (state.currentMonth < 1) {
        state.currentMonth = 12;
        state.currentYear--;
      }
    } else if (state.currentView === 'week') {
      const d = new Date(state.currentYear, state.currentMonth - 1, state.currentDay - 7);
      state.currentYear = d.getFullYear();
      state.currentMonth = d.getMonth() + 1;
      state.currentDay = d.getDate();
      state.selectedDateKey = `${state.currentYear}-${String(state.currentMonth).padStart(2, '0')}-${String(state.currentDay).padStart(2, '0')}`;
    } else if (state.currentView === 'day') {
      const d = new Date(state.currentYear, state.currentMonth - 1, state.currentDay - 1);
      state.currentYear = d.getFullYear();
      state.currentMonth = d.getMonth() + 1;
      state.currentDay = d.getDate();
      state.selectedDateKey = `${state.currentYear}-${String(state.currentMonth).padStart(2, '0')}-${String(state.currentDay).padStart(2, '0')}`;
    }
    renderActiveView();
  });

  document.getElementById('m-btn-next')?.addEventListener('click', () => {
    if (state.currentView === 'year') state.currentYear++;
    else if (state.currentView === 'month') {
      state.currentMonth++;
      if (state.currentMonth > 12) {
        state.currentMonth = 1;
        state.currentYear++;
      }
    } else if (state.currentView === 'week') {
      const d = new Date(state.currentYear, state.currentMonth - 1, state.currentDay + 7);
      state.currentYear = d.getFullYear();
      state.currentMonth = d.getMonth() + 1;
      state.currentDay = d.getDate();
      state.selectedDateKey = `${state.currentYear}-${String(state.currentMonth).padStart(2, '0')}-${String(state.currentDay).padStart(2, '0')}`;
    } else if (state.currentView === 'day') {
      const d = new Date(state.currentYear, state.currentMonth - 1, state.currentDay + 1);
      state.currentYear = d.getFullYear();
      state.currentMonth = d.getMonth() + 1;
      state.currentDay = d.getDate();
      state.selectedDateKey = `${state.currentYear}-${String(state.currentMonth).padStart(2, '0')}-${String(state.currentDay).padStart(2, '0')}`;
    }
    renderActiveView();
  });

  document.getElementById('m-btn-today')?.addEventListener('click', () => {
    const today = new Date();
    state.currentYear = today.getFullYear();
    state.currentMonth = today.getMonth() + 1;
    state.currentDay = today.getDate();
    state.selectedDateKey = `${state.currentYear}-${String(state.currentMonth).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    renderActiveView();
  });

  document.getElementById('m-btn-add')?.addEventListener('click', () => {
    eventModal.openForDate(state.selectedDateKey);
  });

  renderActiveView();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initMobileApp);
} else {
  initMobileApp();
}
