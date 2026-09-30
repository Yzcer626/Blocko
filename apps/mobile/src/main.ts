import './style.css';
import { CalendarEvent } from '@blocko/core';
import { mobileScheduler, initNotificationSystem, syncAllEventsToScheduler } from './modules/services';
import { loadStoredEvents, initStorageEngine } from './modules/event-store';
import { CalendarAppContext, CalendarViewType, getWeekRange } from './modules/calendar-state';
import { MOBILE_TEMPLATE_HTML } from './modules/template';
import {
  updatePeriodLabel,
  renderMonthView,
  renderWeekView,
  renderDayView,
  renderYearView,
  renderSidebarDetails,
  getMonthMatrix
} from './modules/calendar-views';
import { initMobileEventModal } from './modules/event-modal';
import { initMobileSkinStore } from './modules/skin-settings';
import { initAuthUI } from './modules/auth-modal';
import { syncManager } from './modules/sync-manager';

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
  initNotificationSystem().catch(() => {});
  syncAllEventsToScheduler(state.events);

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      mobileScheduler.rebalance();
    } else if (document.visibilityState === 'visible') {
      syncAllEventsToScheduler(state.events);
    }
  });

  function updateTodayBtnVisibility() {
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

  function renderActiveView() {
    updatePeriodLabel(state);
    updateTodayBtnVisibility();

    document.querySelectorAll('.m-view-container').forEach((el) => el.classList.remove('active'));
    document.querySelectorAll('.m-view-tab').forEach((btn) => btn.classList.remove('active'));

    document.getElementById(`m-tab-${state.currentView}`)?.classList.add('active');
    document.getElementById(`m-view-container-${state.currentView}`)?.classList.add('active');

    // Update bottom-left FAB view badge
    const fabBadge = document.getElementById('m-fab-current-view');
    if (fabBadge) {
      const viewMap: Record<CalendarViewType, string> = {
        day: '日',
        week: '周',
        month: '月',
        year: '年'
      };
      fabBadge.textContent = viewMap[state.currentView] || '月';
    }

    const handlers = {
      onSelectDate: (dateKey: string, y: number, m: number, d: number) => {
        state.selectedDateKey = dateKey;
        // 在月视图中，当前所显示的月份（currentYear / currentMonth）必须严格保持不变，
        // 确保“上一月/下一月”切换与行数计算均以当前所显示的月份为准。
        if (state.currentView !== 'month') {
          state.currentYear = y;
          state.currentMonth = m;
          state.currentDay = d;
        }
        renderSidebarDetails(state, handlers);
        updateTodayBtnVisibility();
      },
      onOpenCreateModal: (dateKey: string, minute?: number) => {
        eventModal.openForDate(dateKey, minute);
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

  const skinSettings = initMobileSkinStore(state, () => {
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

  // Bottom-Left FAB: Morphs between circle button and segmented selection box
  const fabContainer = document.getElementById('m-view-fab-container');
  const fabTrigger = document.getElementById('m-view-fab-trigger');

  fabTrigger?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!fabContainer) return;
    const isCollapsed = fabContainer.classList.contains('is-collapsed');
    if (isCollapsed) {
      fabContainer.classList.remove('is-collapsed');
      fabContainer.classList.add('is-expanded');
    } else {
      fabContainer.classList.remove('is-expanded');
      fabContainer.classList.add('is-collapsed');
    }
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
        state.currentView = v;
        if (v === 'day' || v === 'week') {
          const [y, m, d] = state.selectedDateKey.split('-').map(Number);
          if (y && m && d) {
            state.currentYear = y;
            state.currentMonth = m;
            state.currentDay = d;
          }
        }
        renderActiveView();
        fabContainer?.classList.remove('is-expanded');
        fabContainer?.classList.add('is-collapsed');
      }
    });
  });

  // Navigation functions (Previous / Next period)
  function navigatePrev() {
    if (state.currentView === 'year') state.currentYear--;
    else if (state.currentView === 'month') {
      state.currentMonth--;
      if (state.currentMonth < 1) {
        state.currentMonth = 12;
        state.currentYear--;
      }
      cachedFullMatrixHeight = 0;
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
  }

  function navigateNext() {
    if (state.currentView === 'year') state.currentYear++;
    else if (state.currentView === 'month') {
      state.currentMonth++;
      if (state.currentMonth > 12) {
        state.currentMonth = 1;
        state.currentYear++;
      }
      cachedFullMatrixHeight = 0;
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
  }

  function triggerNavigateWithAnim(dir: 'next' | 'prev') {
    if (dir === 'next') navigateNext();
    else navigatePrev();

    const activeContainer = document.getElementById(`m-view-container-${state.currentView}`);
    if (activeContainer) {
      activeContainer.style.transition = '';
      activeContainer.style.transform = '';
      activeContainer.classList.remove('anim-slide-next', 'anim-slide-prev');
      void activeContainer.offsetWidth;
      activeContainer.classList.add(dir === 'next' ? 'anim-slide-next' : 'anim-slide-prev');
    }
  }

  // Continuous Gesture-Driven Month Collapse Controller (从整个页面捕捉滑动，随滑动实时压缩/还原)
  let collapseProgress = 0; // 0 = fully expanded, 1 = fully collapsed
  let collapseAnimFrameId: number | null = null;
  let cachedFullMatrixHeight = 0;

  function getCollapseMetrics() {
    const matrixWrapper = document.getElementById('m-month-matrix-wrapper');
    const swiperViewport = document.getElementById('m-month-swiper-viewport');
    const foldWrapper = document.getElementById('m-month-fold-wrapper');
    const weekdaysEl = matrixWrapper?.querySelector('.m-weekdays') as HTMLElement | null;

    const rowCount = parseInt(matrixWrapper?.dataset.rows || matrixWrapper?.style.getPropertyValue('--month-rows') || '5', 10);
    const selectedRow = parseInt(matrixWrapper?.style.getPropertyValue('--selected-row-idx') || '0', 10);

    const weekdaysTotalH = 26; // 22px height + 4px margin-bottom
    const cellRowH = 48; // px
    const gap = 3; // px
    const fullGridH = rowCount * cellRowH + (rowCount - 1) * gap;
    const fullWrapperH = weekdaysTotalH + fullGridH;

    // Selected row position (rowTop inside grid)
    const cellTop = selectedRow * (cellRowH + gap);
    const gridEl = document.getElementById('m-calendar-grid');
    const selectedCell = (gridEl?.querySelector('.m-cell.selected') || (gridEl?.children[selectedRow * 7] as HTMLElement | null)) as HTMLElement | null;
    const cellH = selectedCell?.offsetHeight || cellRowH;

    // Top and bottom padding for single row when collapsed:
    // topPad = 2px (ensures selected cell's top border & shadow are visible)
    // bottomPad = 4px (ensures selected cell's bottom border & shadow are visible)
    const topPad = 2;
    const bottomPad = 4;
    const collapsedRowH = cellH + topPad + bottomPad; // 48 + 2 + 4 = 54px

    // Max shift needed for the selected row to reach topPad
    const maxShiftY = Math.max(0, cellTop - topPad);

    // Total collapse distance for the grid viewport:
    const collapseDist = fullGridH - collapsedRowH;

    return {
      matrixWrapper,
      swiperViewport,
      foldWrapper,
      weekdaysTotalH,
      fullGridH,
      fullWrapperH,
      rowCount,
      selectedRow,
      cellTop,
      cellH,
      topPad,
      bottomPad,
      collapsedRowH,
      maxShiftY,
      collapseDist
    };
  }

  function renderMonthCollapse(progress: number) {
    collapseProgress = Math.max(0, Math.min(1, progress));
    const metrics = getCollapseMetrics();
    const {
      matrixWrapper,
      swiperViewport,
      foldWrapper,
      weekdaysTotalH,
      fullGridH,
      maxShiftY,
      collapseDist
    } = metrics;
    if (!matrixWrapper || !swiperViewport || !foldWrapper) return;

    // 禁用任何 CSS transition，确保每一帧高度与平移毫无延迟、绝对同步
    matrixWrapper.style.transition = 'none';
    swiperViewport.style.transition = 'none';

    if (collapseProgress === 0) {
      swiperViewport.style.height = '';
      matrixWrapper.style.height = '';
      foldWrapper.style.transform = 'translateY(0px)';
      foldWrapper.style.height = '100%';
      matrixWrapper.classList.remove('is-folded');
      return;
    }

    const curGridH = fullGridH - collapseProgress * collapseDist;
    const curWrapperH = weekdaysTotalH + curGridH;
    const curShiftY = -collapseProgress * maxShiftY;

    swiperViewport.style.height = `${curGridH}px`;
    matrixWrapper.style.height = `${curWrapperH}px`;
    foldWrapper.style.transform = `translateY(${curShiftY}px)`;
    foldWrapper.style.height = `${fullGridH}px`;

    if (collapseProgress >= 0.999) {
      matrixWrapper.classList.add('is-folded');
    } else {
      matrixWrapper.classList.remove('is-folded');
    }
  }

  function animateMonthCollapse(targetProgress: number, duration: number = 220) {
    if (collapseAnimFrameId) cancelAnimationFrame(collapseAnimFrameId);
    const startP = collapseProgress;
    const diff = targetProgress - startP;
    if (Math.abs(diff) < 0.005) {
      renderMonthCollapse(targetProgress);
      return;
    }
    const startTime = performance.now();
    function step(now: number) {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      const ease = 1 - Math.pow(1 - t, 3);
      renderMonthCollapse(startP + diff * ease);
      if (t < 1) {
        collapseAnimFrameId = requestAnimationFrame(step);
      } else {
        renderMonthCollapse(targetProgress);
        collapseAnimFrameId = null;
      }
    }
    collapseAnimFrameId = requestAnimationFrame(step);
  }

  // Real-time synchronous swipe and continuous collapse gestures
  const mobileBody = document.querySelector('.mobile-body');
  if (mobileBody) {
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let lastTime = 0;
    let velocityX = 0;
    let velocityY = 0;
    let currentDeltaX = 0;
    let isTracking = false;
    let isHorizontal: boolean | null = null;
    let isCollapsingDrag = false;
    let dragStartProgress = 0;
    let track: HTMLElement | null = null;
    let width = 0;

    function onStart(x: number, y: number, target: HTMLElement) {
      if (
        state.expandedWeekDayKey ||
        target.closest(
          'button, input, select, textarea, .m-modal, .m-event-page, .m-picker-backdrop, .m-picker-sheet, .m-view-fab-container, .m-fab-right-cluster'
        )
      ) {
        return false;
      }
      startX = x;
      startY = y;
      lastX = x;
      lastY = y;
      lastTime = performance.now();
      velocityX = 0;
      velocityY = 0;
      currentDeltaX = 0;
      isTracking = true;
      isHorizontal = null;
      isCollapsingDrag = false;
      dragStartProgress = collapseProgress;
      track = document.getElementById('m-month-swiper-track');
      width = mobileBody?.clientWidth || window.innerWidth;
      return true;
    }

    function onMove(x: number, y: number, e?: Event) {
      if (!isTracking) return;
      const dx = x - startX;
      const dy = y - startY;

      const now = performance.now();
      const dt = Math.max(1, now - lastTime);
      velocityX = (x - lastX) / dt;
      velocityY = (y - lastY) / dt;
      lastX = x;
      lastY = y;
      lastTime = now;

      if (isHorizontal === null) {
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
          isHorizontal = Math.abs(dx) > Math.abs(dy);

          // If vertical swipe in month view, determine if it should drive continuous collapse
          if (!isHorizontal && state.currentView === 'month') {
            const bottomSheet = document.querySelector('.m-month-bottom-sheet') as HTMLElement | null;
            const bsScrollTop = bottomSheet ? bottomSheet.scrollTop : 0;
            const targetEl = (e?.target as HTMLElement) || null;
            const isTouchOnMatrix = Boolean(targetEl?.closest('#m-month-matrix-wrapper'));

            // Engage collapse if:
            // 1) Not fully collapsed yet (< 0.98) -> dragging up or down compresses/expands
            // 2) Or touch started on calendar matrix
            // 3) Or bottomSheet is scrolled at top (bsScrollTop <= 0) and user is pulling DOWN (dy > 0)
            if (collapseProgress < 0.98 || isTouchOnMatrix || (bsScrollTop <= 0 && dy > 0)) {
              isCollapsingDrag = true;
              if (collapseAnimFrameId) cancelAnimationFrame(collapseAnimFrameId);
            }
          }
        }
      }

      if (isHorizontal === true) {
        if (e && e.cancelable) e.preventDefault();
        currentDeltaX = dx;

        if (state.currentView === 'month' && track) {
          track.style.transition = 'none';
          track.style.transform = `translateX(calc(-33.333333% + ${dx}px))`;

          // 动态高度自适应：根据滑向的月份（5行或6行）动态过渡高度，下面各卡片自然跟随下滑/上滑，第6行自然浮现
          if (collapseProgress === 0) {
            const matrixWrapper = document.getElementById('m-month-matrix-wrapper');
            const currGrid = document.getElementById('m-calendar-grid');
            const prevGrid = document.getElementById('m-calendar-grid-prev');
            const nextGrid = document.getElementById('m-calendar-grid-next');

            const currRows = parseInt(currGrid?.dataset.rows || matrixWrapper?.style.getPropertyValue('--month-rows') || '5', 10);
            const targetGrid = dx < 0 ? nextGrid : prevGrid;
            const targetRows = parseInt(targetGrid?.dataset.rows || String(currRows), 10);

            if (matrixWrapper && currRows !== targetRows) {
              const rowH = 48;
              const gap = 3;
              const headerH = 26; // 22px + 4px margin
              const hCurr = headerH + currRows * rowH + (currRows - 1) * gap;
              const hTarget = headerH + targetRows * rowH + (targetRows - 1) * gap;
              const ratio = Math.min(1, Math.abs(dx) / Math.max(1, width * 0.75));
              const interpHeight = hCurr + (hTarget - hCurr) * ratio;
              matrixWrapper.style.transition = 'none';
              matrixWrapper.style.height = `${interpHeight}px`;
            }
          }
        } else {
          const activeContainer = document.getElementById(`m-view-container-${state.currentView}`);
          if (activeContainer) {
            activeContainer.style.transition = 'none';
            activeContainer.style.transform = `translateX(${dx * 0.6}px)`;
          }
        }
      } else if (isHorizontal === false && isCollapsingDrag) {
        if (e && e.cancelable) e.preventDefault();
        const metrics = getCollapseMetrics();
        const dist = metrics.collapseDist || 200;

        // dy < 0: moving UP -> progress increases (compresses calendar)
        // dy > 0: moving DOWN -> progress decreases (expands calendar back)
        const newProgress = Math.max(0, Math.min(1, dragStartProgress + (-dy / dist)));
        renderMonthCollapse(newProgress);
      }
    }

    function onEnd() {
      if (!isTracking) return;
      isTracking = false;

      const isModalOpen =
        eventModal.isOpen() ||
        skinSettings.isSkinModalOpen() ||
        skinSettings.isSettingsModalOpen() ||
        authUI?.isOpen() ||
        authUI?.isDeregisterOpen?.();

      if (isModalOpen) {
        if (state.currentView === 'month' && track) {
          track.style.transition = 'transform 0.2s ease-out';
          track.style.transform = 'translateX(-33.333333%)';
        }
        return;
      }

      if (isCollapsingDrag) {
        isCollapsingDrag = false;
        let targetProgress: number;
        if (velocityY < -0.35) {
          targetProgress = 1; // flick up
        } else if (velocityY > 0.35) {
          targetProgress = 0; // flick down
        } else {
          targetProgress = collapseProgress > 0.5 ? 1 : 0;
        }
        animateMonthCollapse(targetProgress);
        return;
      }

      if (!isHorizontal) return;

      const threshold = Math.max(40, width * 0.14);
      const isFlickNext = velocityX < -0.28 && currentDeltaX < -15;
      const isFlickPrev = velocityX > 0.28 && currentDeltaX > 15;

      if (state.currentView === 'month' && track) {
        const matrixWrapper = document.getElementById('m-month-matrix-wrapper');
        const currGrid = document.getElementById('m-calendar-grid');
        const prevGrid = document.getElementById('m-calendar-grid-prev');
        const nextGrid = document.getElementById('m-calendar-grid-next');

        const currRows = parseInt(currGrid?.dataset.rows || matrixWrapper?.style.getPropertyValue('--month-rows') || '5', 10);

        if (currentDeltaX < -threshold || isFlickNext) {
          // Slide to next month with animation
          const targetRows = parseInt(nextGrid?.dataset.rows || String(currRows), 10);
          if (matrixWrapper && collapseProgress === 0) {
            const rowH = 48;
            const gap = 3;
            const headerH = 26;
            const hTarget = headerH + targetRows * rowH + (targetRows - 1) * gap;
            matrixWrapper.style.transition = 'height 0.22s cubic-bezier(0.16, 1, 0.3, 1)';
            matrixWrapper.style.height = `${hTarget}px`;
          }

          track.style.transition = 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)';
          track.style.transform = 'translateX(-66.666666%)';
          setTimeout(() => {
            navigateNext();
            cachedFullMatrixHeight = 0;
            if (matrixWrapper && collapseProgress === 0) {
              matrixWrapper.style.transition = '';
              matrixWrapper.style.height = '';
            }
            if (track) {
              track.style.transition = 'none';
              track.style.transform = 'translateX(-33.333333%)';
            }
            if (collapseProgress > 0.5) {
              renderMonthCollapse(1);
            }
          }, 220);
        } else if (currentDeltaX > threshold || isFlickPrev) {
          // Slide to prev month with animation
          const targetRows = parseInt(prevGrid?.dataset.rows || String(currRows), 10);
          if (matrixWrapper && collapseProgress === 0) {
            const rowH = 48;
            const gap = 3;
            const headerH = 26;
            const hTarget = headerH + targetRows * rowH + (targetRows - 1) * gap;
            matrixWrapper.style.transition = 'height 0.22s cubic-bezier(0.16, 1, 0.3, 1)';
            matrixWrapper.style.height = `${hTarget}px`;
          }

          track.style.transition = 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)';
          track.style.transform = 'translateX(0%)';
          setTimeout(() => {
            navigatePrev();
            cachedFullMatrixHeight = 0;
            if (matrixWrapper && collapseProgress === 0) {
              matrixWrapper.style.transition = '';
              matrixWrapper.style.height = '';
            }
            if (track) {
              track.style.transition = 'none';
              track.style.transform = 'translateX(-33.333333%)';
            }
            if (collapseProgress > 0.5) {
              renderMonthCollapse(1);
            }
          }, 220);
        } else {
          // Snap back
          if (matrixWrapper && collapseProgress === 0) {
            matrixWrapper.style.transition = 'height 0.2s ease-out';
            matrixWrapper.style.height = '';
            setTimeout(() => {
              if (matrixWrapper) matrixWrapper.style.transition = '';
            }, 200);
          }
          track.style.transition = 'transform 0.2s ease-out';
          track.style.transform = 'translateX(-33.333333%)';
        }
      } else {
        const activeContainer = document.getElementById(`m-view-container-${state.currentView}`);
        if (activeContainer) {
          activeContainer.style.transition = 'transform 0.18s ease-out';
          activeContainer.style.transform = 'translateX(0px)';
        }
        if (currentDeltaX < -threshold || isFlickNext) {
          triggerNavigateWithAnim('next');
        } else if (currentDeltaX > threshold || isFlickPrev) {
          triggerNavigateWithAnim('prev');
        }
      }
    }

    // Touch events for mobile devices
    mobileBody.addEventListener(
      'touchstart',
      (e: any) => {
        if (e.touches.length !== 1) return;
        onStart(e.touches[0].clientX, e.touches[0].clientY, e.target);
      },
      { passive: true }
    );

    mobileBody.addEventListener(
      'touchmove',
      (e: any) => {
        if (e.touches.length !== 1) return;
        onMove(e.touches[0].clientX, e.touches[0].clientY, e);
      },
      { passive: false }
    );

    mobileBody.addEventListener('touchend', () => onEnd(), { passive: true });
    mobileBody.addEventListener('touchcancel', () => onEnd(), { passive: true });

    // Mouse events for desktop browser testing
    mobileBody.addEventListener('mousedown', (e: any) => {
      onStart(e.clientX, e.clientY, e.target);
    });

    window.addEventListener('mousemove', (e: any) => {
      onMove(e.clientX, e.clientY, e);
    });

    window.addEventListener('mouseup', () => onEnd());
  }

  // Update fold position when selected row index changes in month view
  const matrixWrapper = document.getElementById('m-month-matrix-wrapper');
  matrixWrapper?.addEventListener('month-row-changed', () => {
    if (state.currentView === 'month' && collapseProgress > 0.05) {
      renderMonthCollapse(collapseProgress);
    }
  });

  // Mouse wheel listener on month container for desktop testing
  const monthContainer = document.getElementById('m-view-container-month');
  monthContainer?.addEventListener('wheel', (e: WheelEvent) => {
    if (state.currentView !== 'month') return;
    const bottomSheet = document.querySelector('.m-month-bottom-sheet') as HTMLElement | null;
    const bsScrollTop = bottomSheet ? bottomSheet.scrollTop : 0;

    if (e.deltaY > 15 && collapseProgress < 0.5) {
      animateMonthCollapse(1);
    } else if (e.deltaY < -15 && collapseProgress > 0.5 && bsScrollTop <= 0) {
      animateMonthCollapse(0);
    }
  }, { passive: true });

  // Task 3: Bottom-Right "今" button handler (平滑还原展开全月日历并回顶)
  document.getElementById('m-btn-today')?.addEventListener('click', () => {
    const today = new Date();
    state.currentYear = today.getFullYear();
    state.currentMonth = today.getMonth() + 1;
    state.currentDay = today.getDate();
    state.selectedDateKey = `${state.currentYear}-${String(state.currentMonth).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    animateMonthCollapse(0);
    const bottomSheet = document.querySelector('.m-month-bottom-sheet') as HTMLElement | null;
    if (bottomSheet) bottomSheet.scrollTop = 0;
    renderActiveView();
  });

  // Task 3: Bottom-Right "+" button handler
  document.getElementById('m-btn-add')?.addEventListener('click', () => {
    eventModal.openForDate(state.selectedDateKey);
  });

  // Global Keyboard / Back key
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (fabContainer) {
        fabContainer.classList.remove('is-expanded');
        fabContainer.classList.add('is-collapsed');
      }
      if (eventModal.isOpen()) eventModal.close();
      if (skinSettings.isSkinModalOpen()) skinSettings.closeSkinModal();
      if (skinSettings.isSettingsModalOpen()) skinSettings.closeSettingsModal();
      if (authUI?.isOpen()) authUI.closeModal();
      if (authUI?.isDeregisterOpen?.()) authUI.closeDeregisterModal();
    }
  });

  renderActiveView();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initMobileApp);
} else {
  initMobileApp();
}
