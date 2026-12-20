import '@blocko/ui/theme.css';
import './style.css';
import { CalendarEvent } from '@blocko/core';
import { bindReminderActivation } from './modules/reminder-activation';
import { windowAdapter, notificationAdapter } from './modules/services';
import { loadStoredEvents, initStorageEngine } from './modules/event-store';
import { CalendarAppContext, CalendarViewType } from './modules/calendar-state';
import { DESKTOP_TEMPLATE_HTML } from './modules/template';
import {
  updatePeriodLabel,
  renderMonthView,
  renderWeekView,
  renderDayView,
  renderYearView,
  renderSidebarDetails,
  linearGridOpenPreview,
  linearGridRetractPreview
} from './modules/calendar-views';
import { initDesktopEventModal } from './modules/event-modal';
import { initDesktopSkinStore, syncTopologyAttributes } from './modules/skin-settings';
import { initAuthUI } from './modules/auth-modal';
import { syncManager } from './modules/sync-manager';

export { windowAdapter, notificationAdapter };

function initDesktopApp() {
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
    editingEventId: null,
    activePreview: null,
    activeSkinId: 'default-light'
  };

  app.innerHTML = DESKTOP_TEMPLATE_HTML;

  function buildViewHandlers() {
    const handlers = {
      onSelectDate: (dateKey: string, y: number, m: number, d: number) => {
        state.selectedDateKey = dateKey;
        if (state.currentView !== 'month') {
          state.currentYear = y;
          state.currentMonth = m;
          state.currentDay = d;
        }
        renderSidebarDetails(state, handlers);
      },
      onOpenCreateModal: (dateKey: string, minute?: number) => {
        if (minute !== undefined) {
          eventModal.openForDateAndTime(dateKey, minute);
        } else {
          eventModal.openForDate(dateKey);
        }
      },
      onOpenEditModal: (evt: CalendarEvent) => {
        eventModal.openForEdit(evt, undefined, true);
      },
      onRefreshView: () => {
        renderActiveView();
      }
    };
    return handlers;
  }

  function renderActiveView() {
    updatePeriodLabel(state);
    syncTopologyAttributes(state);

    document.querySelectorAll('.view-container').forEach((el) => el.classList.remove('active'));
    document.querySelectorAll('.view-tab-btn').forEach((btn) => btn.classList.remove('active'));

    document.getElementById(`d-tab-${state.currentView}`)?.classList.add('active');
    document.getElementById(`view-container-${state.currentView}`)?.classList.add('active');

    const handlers = buildViewHandlers();

    if (state.currentView === 'month') renderMonthView(state, handlers);
    else if (state.currentView === 'week') renderWeekView(state, handlers);
    else if (state.currentView === 'day') renderDayView(state, handlers);
    else if (state.currentView === 'year') renderYearView(state, handlers);

    renderSidebarDetails(state, handlers);
  }

  const eventModal = initDesktopEventModal(state, () => {
    renderActiveView();
  });

  const skinSettings = initDesktopSkinStore(state, () => {
    renderActiveView();
  });

  const authUI = initAuthUI(() => {
    renderActiveView();
  });

  // Listen to remote changes pulled by sync manager
  syncManager.onSyncUpdated((syncedEvents) => {
    state.events = syncedEvents;
    renderActiveView();
  });

  // Initialize IndexedDB offline-first storage and auto-migrate legacy data
  const storageReady = initStorageEngine((loadedEvents) => {
    state.events = loadedEvents;
    renderActiveView();
  });

  bindReminderActivation(state, storageReady, preview => {
    renderActiveView();
    linearGridOpenPreview(state, preview, buildViewHandlers(), { explicitNavigation: true });
  });
  // Top Nav Listeners
  document.querySelectorAll('.view-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const view = btn.getAttribute('data-view') as CalendarViewType;
      if (view) {
        if (state.activePreview) {
          linearGridRetractPreview(state, buildViewHandlers(), { immediate: true });
        }
        state.currentView = view;
        if (view === 'day' || view === 'week') {
          const [y, m, d] = state.selectedDateKey.split('-').map(Number);
          if (y && m && d) {
            state.currentYear = y;
            state.currentMonth = m;
            state.currentDay = d;
          }
        }
        renderActiveView();
      }
    });
  });

  document.getElementById('btn-prev')?.addEventListener('click', () => {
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

  document.getElementById('btn-next')?.addEventListener('click', () => {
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

  document.getElementById('btn-today')?.addEventListener('click', () => {
    const today = new Date();
    state.currentYear = today.getFullYear();
    state.currentMonth = today.getMonth() + 1;
    state.currentDay = today.getDate();
    state.selectedDateKey = `${state.currentYear}-${String(state.currentMonth).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    renderActiveView();
  });

  document.getElementById('btn-create-event')?.addEventListener('click', () => {
    eventModal.openForDate(state.selectedDateKey);
  });

  const modeFeedback = document.getElementById('window-mode-feedback')!;
  async function switchWindowMode(mode: 'mini-widget' | 'standard') {
    if (!('__TAURI_INTERNALS__' in window)) {
      modeFeedback.textContent = '请在 Windows 客户端中切换小窗和大窗。';
      return;
    }
    try {
      await windowAdapter.setMode(mode);
      modeFeedback.textContent = '';
    } catch {
      modeFeedback.textContent = '窗口切换失败，请重试。';
    }
  }
  document.getElementById('btn-mode-widget')?.addEventListener('click', () => void switchWindowMode('mini-widget'));
  document.getElementById('btn-mode-standard')?.addEventListener('click', () => void switchWindowMode('standard'));

  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.altKey && e.code === 'KeyC') {
      e.preventDefault();
      void switchWindowMode('mini-widget');
      return;
    }
    if (e.key === 'Escape' && !e.defaultPrevented) {
      if (authUI?.isDeregisterOpen?.()) authUI.closeDeregisterModal();
      else if (authUI?.isOpen()) authUI.closeModal();
      else if (eventModal.isOpen()) eventModal.close();
      else if (skinSettings.isSkinModalOpen()) skinSettings.closeSkinModal();
      else if (skinSettings.isSettingsModalOpen()) skinSettings.closeSettingsModal();
      else if (state.activePreview) {
        linearGridRetractPreview(state, buildViewHandlers());
      }
    }
  });

  renderActiveView();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initDesktopApp);
} else {
  initDesktopApp();
}
