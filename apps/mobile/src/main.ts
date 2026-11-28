import '@blocko/ui/theme.css';
import './style.css';
import { mobileScheduler, initNotificationSystem, syncAllEventsToScheduler } from './modules/services';
import { loadStoredEvents, initStorageEngine } from './modules/event-store';
import { CalendarAppContext, CalendarViewType } from './modules/calendar-state';
import { MOBILE_TEMPLATE_HTML } from './modules/template';
import { retractMobilePreview } from './modules/calendar-views';
import { initMobileEventModal, MobileModalController } from './modules/event-modal';
import { initMobileSkinStore } from './modules/skin-settings';
import { initAuthUI } from './modules/auth-modal';
import { syncManager } from './modules/sync-manager';
import { createMobileNavigator } from './modules/app/navigation';
import { createMonthCollapseController } from './modules/app/month-collapse';
import {
  isNonLinearMonthSkin,
  createMobileViewHandlers,
  renderActiveView
} from './modules/app/view-renderer';
import { attachTouchGestures } from './modules/app/touch-gestures';
import { attachWheelGestures } from './modules/app/wheel-gestures';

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
    editingEventId: null,
    activePreview: null,
    activeSkinId: 'default-light'
  };

  app.innerHTML = MOBILE_TEMPLATE_HTML;
  initNotificationSystem().catch(() => {});
  syncAllEventsToScheduler(state.events);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      mobileScheduler.rebalance();
    } else if (document.visibilityState === 'visible') {
      syncAllEventsToScheduler(state.events);
    }
  });

  let eventModal: MobileModalController | null = null;
  const checkNonLinear = () => isNonLinearMonthSkin(state);

  const handlers = createMobileViewHandlers(
    state,
    () => eventModal,
    () => refreshView()
  );

  const collapseCtrl = createMonthCollapseController(state, handlers, checkNonLinear);

  function refreshView() {
    renderActiveView(state, handlers, collapseCtrl);
  }

  eventModal = initMobileEventModal(state, refreshView);

  const skinSettings = initMobileSkinStore(state, () => {
    if (checkNonLinear()) {
      collapseCtrl.resetCollapseForNonLinearSkin();
    }
    refreshView();
  });

  const authUI = initAuthUI(refreshView);

  // Listen to remote changes pulled by sync manager
  syncManager.onSyncUpdated((syncedEvents) => {
    state.events = syncedEvents;
    refreshView();
  });

  // Initialize IndexedDB offline-first storage and auto-migrate legacy data
  initStorageEngine((loadedEvents) => {
    state.events = loadedEvents;
    refreshView();
  });

  // Bottom-Left FAB: Morphs between circle button and segmented selection box
  const fabContainer = document.getElementById('m-view-fab-container');
  const fabTrigger = document.getElementById('m-view-fab-trigger');

  fabTrigger?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!fabContainer) return;
    const isCollapsed = fabContainer.classList.contains('is-collapsed');
    fabContainer.classList.toggle('is-collapsed', !isCollapsed);
    fabContainer.classList.toggle('is-expanded', isCollapsed);
  });

  // Close FAB selection box when tapping outside
  document.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (fabContainer && !fabContainer.contains(target)) {
      fabContainer.classList.remove('is-expanded');
      fabContainer.classList.add('is-collapsed');
    }
  });

  // View tabs selection listeners (in morphed FAB selector box)
  document.querySelectorAll('.m-view-selector-box .m-view-tab').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const v = btn.getAttribute('data-view') as CalendarViewType;
      if (v) {
        if (state.activePreview) {
          retractMobilePreview(state, handlers, { immediate: true });
        }
        state.currentView = v;
        if (v === 'day' || v === 'week') {
          const [y, m, d] = state.selectedDateKey.split('-').map(Number);
          if (y && m && d) {
            state.currentYear = y;
            state.currentMonth = m;
            state.currentDay = d;
          }
        }
        refreshView();
        fabContainer?.classList.remove('is-expanded');
        fabContainer?.classList.add('is-collapsed');
      }
    });
  });

  const navigator = createMobileNavigator(state, refreshView, () => {});

  attachTouchGestures({
    state,
    handlers,
    collapseCtrl,
    navigator,
    isNonLinearMonthSkin: checkNonLinear,
    isModalOpen: () =>
      Boolean(
        eventModal?.isOpen() ||
          skinSettings.isSkinModalOpen() ||
          skinSettings.isSettingsModalOpen() ||
          authUI?.isOpen() ||
          authUI?.isDeregisterOpen?.()
      )
  });

  attachWheelGestures(state, collapseCtrl, checkNonLinear);

  // Bottom-Right "今" button handler (平滑还原展开全月日历并回顶)
  document.getElementById('m-btn-today')?.addEventListener('click', () => {
    const today = new Date();
    state.currentYear = today.getFullYear();
    state.currentMonth = today.getMonth() + 1;
    state.currentDay = today.getDate();
    state.selectedDateKey = `${state.currentYear}-${String(state.currentMonth).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    collapseCtrl.animateMonthCollapse(0);
    const bottomSheet = document.querySelector('.m-month-bottom-sheet') as HTMLElement | null;
    if (bottomSheet) bottomSheet.scrollTop = 0;
    refreshView();
  });

  // Bottom-Right "+" button handler
  document.getElementById('m-btn-add')?.addEventListener('click', () => {
    eventModal?.openForDate(state.selectedDateKey);
  });

  // Global Keyboard / Back key
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (fabContainer) {
        fabContainer.classList.remove('is-expanded');
        fabContainer.classList.add('is-collapsed');
      }
      if (eventModal?.isOpen()) eventModal.close();
      if (skinSettings.isSkinModalOpen()) skinSettings.closeSkinModal();
      if (skinSettings.isSettingsModalOpen()) skinSettings.closeSettingsModal();
      if (authUI?.isOpen()) authUI.closeModal();
      if (authUI?.isDeregisterOpen?.()) authUI.closeDeregisterModal();
      if (state.activePreview) {
        retractMobilePreview(state, handlers);
      }
    }
  });

  refreshView();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initMobileApp);
} else {
  initMobileApp();
}
