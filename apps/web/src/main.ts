import '@blocko/ui/theme.css';
import './style.css';
import { CalendarEvent } from '@blocko/core';
import { notificationScheduler, windowService } from './modules/services';
import { loadStoredEvents, initStorageEngine } from './modules/event-store';
import { CalendarAppContext, CalendarViewType } from './modules/calendar-state';
import { APP_TEMPLATE_HTML } from './modules/template';
import {
  updatePeriodLabel,
  renderMonthView,
  renderWeekView,
  renderDayView,
  renderYearView,
  renderSidebarDetails,
  updateActiveSelectionDOM,
  linearGridRetractPreview
} from './modules/calendar-views';
import { initEventModal } from './modules/event-modal';
import { initSkinStoreAndSettings, syncTopologyAttributes } from './modules/skin-settings';
import { initAuthUI } from './modules/auth-modal';
import { syncManager } from './modules/sync-manager';

// Export Platform Adapters
export { notificationScheduler, windowService };

// 1. Service Worker registration
if ('serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch((err) => {
        console.warn('[PWA] Service Worker registration failed:', err);
      });
    });
  } else {
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      for (const reg of registrations) {
        reg.unregister();
      }
    });
  }
}

// 2. Initialize and Mount Visual Calendar App
function initAppUI() {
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

  app.innerHTML = APP_TEMPLATE_HTML;

  function buildViewHandlers() {
    const handlers = {
      onSelectDate: (dateKey: string, y: number, m: number, d: number) => {
        state.selectedDateKey = dateKey;
        if (state.currentView !== 'month') {
          state.currentYear = y;
          state.currentMonth = m;
          state.currentDay = d;
        }
        updateActiveSelectionDOM(dateKey);
      },
      onOpenCreateModal: (dateKey: string, minute?: number) => {
        if (minute !== undefined) {
          eventModal.openForDateAndTime(dateKey, minute);
        } else {
          eventModal.openForDate(dateKey);
        }
      },
      onOpenEditModal: (evt: CalendarEvent) => {
        eventModal.openForEdit(evt);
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

    const activeTab = document.getElementById(`tab-${state.currentView}`);
    activeTab?.classList.add('active');

    const activeContainer = document.getElementById(`view-container-${state.currentView}`);
    activeContainer?.classList.add('active');

    const handlers = buildViewHandlers();

    if (state.currentView === 'month') {
      renderMonthView(state, handlers);
    } else if (state.currentView === 'week') {
      renderWeekView(state, handlers);
    } else if (state.currentView === 'day') {
      renderDayView(state, handlers);
    } else if (state.currentView === 'year') {
      renderYearView(state, handlers);
    }

    renderSidebarDetails(state, handlers);
  }

  // Initialize Modal and Dialog Modules
  const eventModal = initEventModal(state, () => {
    renderActiveView();
  });

  const skinSettings = initSkinStoreAndSettings(state, () => {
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
  initStorageEngine((loadedEvents) => {
    state.events = loadedEvents;
    renderActiveView();
  });

  // Navigation & Toolbar Listeners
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
    if (state.currentView === 'year') {
      state.currentYear--;
    } else if (state.currentView === 'month') {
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
    if (state.currentView === 'year') {
      state.currentYear++;
    } else if (state.currentView === 'month') {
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

  document.getElementById('btn-test-notif')?.addEventListener('click', async () => {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // Ignore permission errors
      }
    }
    notificationScheduler.schedule({
      id: `test-${Date.now()}`,
      title: '时块 · Blocko 通知提醒',
      body: '本地提醒通知测试成功！无需联网即可准时提醒。',
      triggerTimestamp: Date.now() + 500
    });
  });

  // Global Keyboard Shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (eventModal.isOpen()) eventModal.close();
      if (skinSettings.isSkinModalOpen()) skinSettings.closeSkinModal();
      if (skinSettings.isSettingsModalOpen()) skinSettings.closeSettingsModal();
      if (authUI?.isOpen()) authUI.closeModal();
      if (authUI?.isDeregisterOpen?.()) authUI.closeDeregisterModal();
      if (state.activePreview) {
        linearGridRetractPreview(state, buildViewHandlers());
      }
    }
  });

  // Initial render
  renderActiveView();
}

// Initialize on DOM ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAppUI);
} else {
  initAppUI();
}
