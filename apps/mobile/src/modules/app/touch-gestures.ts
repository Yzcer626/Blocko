import { CalendarAppContext } from '../calendar-state';
import {
  MobileViewHandlers,
  renderCollapsedAdjacentWeekGrids,
  restoreFullMonthAdjacentGrids
} from '../calendar-views';
import { MonthCollapseController } from './month-collapse';
import { MobileNavigator } from './navigation';
import { computeRubberBandOffset, slideMonthTrack } from './wheel-gestures';

export interface TouchGestureDeps {
  state: CalendarAppContext;
  handlers: MobileViewHandlers;
  collapseCtrl: MonthCollapseController;
  navigator: MobileNavigator;
  isNonLinearMonthSkin: () => boolean;
  isModalOpen: () => boolean;
}

export function attachTouchGestures(deps: TouchGestureDeps): void {
  const { state, handlers, collapseCtrl, navigator, isNonLinearMonthSkin, isModalOpen } = deps;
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
    let isTimelineBouncing = false;
    let timelineTargetEl: HTMLElement | null = null;
    let timelineStartScrollTop = 0;
    let isMouseDragScrolling = false;

    function onStart(x: number, y: number, target: HTMLElement, isTouch = false): boolean {
      if (
        state.expandedWeekDayKey ||
        target.closest(
          'button, input, select, textarea, .m-modal, .m-event-page, .m-picker-backdrop, .m-picker-sheet, .m-view-fab-container, .m-fab-right-cluster'
        )
      ) {
        return false;
      }
      if (state.currentView === 'month' && collapseCtrl.getProgress() > 0.5) {
        renderCollapsedAdjacentWeekGrids(state, handlers);
        collapseCtrl.setAdjacentInWeekMode(true);
      }
      if (
        state.currentView === 'week' ||
        state.currentView === 'day' ||
        state.currentView === 'year' ||
        state.currentView === 'month'
      ) {
        const scrollId =
          state.currentView === 'week'
            ? 'm-week-timeline-scroll'
            : state.currentView === 'day'
              ? 'm-day-timeline-scroll'
              : state.currentView === 'year'
                ? 'm-year-grid'
                : 'm-month-bottom-sheet';
        const el = document.getElementById(scrollId) || (document.querySelector(`.${scrollId}`) as HTMLElement | null);
        if (
          el &&
          (target === el ||
            el.contains(target) ||
            Boolean(target.closest(`#${scrollId}, .m-month-bottom-sheet, #m-month-matrix-wrapper`)))
        ) {
          timelineTargetEl = el;
          timelineTargetEl.style.transition = 'none';
          timelineStartScrollTop = el.scrollTop;
          isTimelineBouncing = false;
          isMouseDragScrolling = !isTouch;
        } else {
          timelineTargetEl = null;
        }
      } else {
        timelineTargetEl = null;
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
      dragStartProgress = collapseCtrl.getProgress();
      track = document.getElementById('m-month-swiper-track');
      width = mobileBody?.clientWidth || window.innerWidth;
      return true;
    }

    function onMove(x: number, y: number, e?: Event): void {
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

      const collapseProgress = collapseCtrl.getProgress();

      if (isHorizontal === null && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
        isHorizontal = Math.abs(dx) > Math.abs(dy);

        // If vertical swipe in month view, determine if it should drive continuous collapse
        if (!isHorizontal && state.currentView === 'month' && !isNonLinearMonthSkin()) {
          const bottomSheet = (document.getElementById('m-month-bottom-sheet') ||
            document.querySelector('.m-month-bottom-sheet')) as HTMLElement | null;
          const bsScrollTop = bottomSheet ? bottomSheet.scrollTop : 0;
          const targetEl = (e?.target as HTMLElement) || null;
          const isTouchOnMatrix = Boolean(targetEl?.closest('#m-month-matrix-wrapper'));

          const isPullingDownAtFullMonth = collapseProgress <= 0.02 && dy > 0;
          const isPullingUpAtCollapsed = collapseProgress >= 0.98 && dy < 0;

          if (isPullingDownAtFullMonth || isPullingUpAtCollapsed) {
            isCollapsingDrag = false;
          } else if (
            (collapseProgress > 0.02 && collapseProgress < 0.98) ||
            isTouchOnMatrix ||
            (bsScrollTop <= 0 && dy > 0 && collapseProgress > 0.05) ||
            (collapseProgress <= 0.02 && dy < 0)
          ) {
            isCollapsingDrag = true;
            collapseCtrl.cancelAnimation();
          }
        }
      }

      if (isHorizontal === true) {
        if (e && e.cancelable) e.preventDefault();
        currentDeltaX = dx;

        if (state.currentView === 'month' && track && !isNonLinearMonthSkin()) {
          track.style.transition = 'none';
          track.style.transform = `translateX(calc(-33.333333% + ${dx}px))`;

          // 动态高度自适应：根据滑向的月份（5行或6行）动态过渡高度
          if (collapseProgress === 0) {
            const matrixWrapper = document.getElementById('m-month-matrix-wrapper');
            const currGrid = document.getElementById('m-calendar-grid');
            const prevGrid = document.getElementById('m-calendar-grid-prev');
            const nextGrid = document.getElementById('m-calendar-grid-next');

            const currRows = parseInt(
              currGrid?.dataset.rows || matrixWrapper?.style.getPropertyValue('--month-rows') || '5',
              10
            );
            const targetGrid = dx < 0 ? nextGrid : prevGrid;
            const targetRows = parseInt(targetGrid?.dataset.rows || String(currRows), 10);

            if (matrixWrapper && currRows !== targetRows) {
              const rowH = 48;
              const gap = 3;
              const headerH = 26;
              const hCurr = headerH + currRows * rowH + (currRows - 1) * gap;
              const hTarget = headerH + targetRows * rowH + (targetRows - 1) * gap;
              const ratio = Math.min(1, Math.abs(dx) / Math.max(1, width * 0.75));
              matrixWrapper.style.transition = 'none';
              matrixWrapper.style.height = `${hCurr + (hTarget - hCurr) * ratio}px`;
            }
          }
        } else {
          const activeContainer = document.getElementById(`m-view-container-${state.currentView}`);
          if (activeContainer) {
            activeContainer.style.transition = 'none';
            activeContainer.style.transform = `translateX(${dx * 0.6}px)`;
          }
        }
      } else if (isHorizontal === false) {
        if (isCollapsingDrag) {
          if (e && e.cancelable) e.preventDefault();
          const dist = collapseCtrl.getCollapseMetrics().collapseDist || 200;
          const rawProgress = dragStartProgress + -dy / dist;

          if (rawProgress < 0) {
            collapseCtrl.renderMonthCollapse(0);
            if (timelineTargetEl) {
              timelineTargetEl.style.transform = `translateY(${computeRubberBandOffset(-rawProgress * dist)}px)`;
              isTimelineBouncing = true;
            }
          } else {
            if (timelineTargetEl && isTimelineBouncing) {
              timelineTargetEl.style.transform = 'translateY(0px)';
              isTimelineBouncing = false;
            }
            const newProgress = Math.max(0, Math.min(1, rawProgress));
            collapseCtrl.renderMonthCollapse(newProgress);

            if (newProgress < 0.95 && collapseCtrl.isAdjacentInWeekMode()) {
              restoreFullMonthAdjacentGrids(state, handlers);
              collapseCtrl.setAdjacentInWeekMode(false);
            } else if (newProgress >= 0.99 && !collapseCtrl.isAdjacentInWeekMode()) {
              renderCollapsedAdjacentWeekGrids(state, handlers);
              collapseCtrl.setAdjacentInWeekMode(true);
            }

            const bottomSheet =
              timelineTargetEl || (document.getElementById('m-month-bottom-sheet') as HTMLElement | null);
            if (bottomSheet) {
              if (rawProgress >= 1) {
                const excessUp = -dy - (1 - dragStartProgress) * dist;
                const maxScroll = Math.max(0, bottomSheet.scrollHeight - bottomSheet.clientHeight);
                const targetScroll = Math.max(0, timelineStartScrollTop + excessUp);
                if (targetScroll <= maxScroll) {
                  bottomSheet.scrollTop = targetScroll;
                  bottomSheet.style.transform = 'translateY(0px)';
                  isTimelineBouncing = false;
                } else {
                  bottomSheet.scrollTop = maxScroll;
                  bottomSheet.style.transform = `translateY(${-computeRubberBandOffset(targetScroll - maxScroll)}px)`;
                  isTimelineBouncing = true;
                }
              } else if (bottomSheet.scrollTop !== 0) {
                bottomSheet.scrollTop = 0;
              }
            }
          }
        } else if (
          timelineTargetEl &&
          (state.currentView === 'week' ||
            state.currentView === 'day' ||
            state.currentView === 'year' ||
            state.currentView === 'month')
        ) {
          const maxScroll = Math.max(0, timelineTargetEl.scrollHeight - timelineTargetEl.clientHeight);
          const curScroll = timelineTargetEl.scrollTop;

          if (isMouseDragScrolling) {
            const targetScroll = timelineStartScrollTop - dy;
            if (targetScroll < 0) {
              timelineTargetEl.scrollTop = 0;
              timelineTargetEl.style.transform = `translateY(${computeRubberBandOffset(-targetScroll)}px)`;
              isTimelineBouncing = true;
            } else if (targetScroll > maxScroll) {
              timelineTargetEl.scrollTop = maxScroll;
              timelineTargetEl.style.transform = `translateY(${-computeRubberBandOffset(targetScroll - maxScroll)}px)`;
              isTimelineBouncing = true;
            } else {
              timelineTargetEl.scrollTop = targetScroll;
              timelineTargetEl.style.transform = 'translateY(0px)';
              isTimelineBouncing = false;
            }
          } else {
            const pullPastBottom = timelineStartScrollTop - dy - maxScroll;
            const pullPastTop = dy - timelineStartScrollTop;
            if (pullPastTop > 0 && curScroll <= 0) {
              if (e && e.cancelable) e.preventDefault();
              timelineTargetEl.style.transform = `translateY(${computeRubberBandOffset(pullPastTop)}px)`;
              isTimelineBouncing = true;
            } else if (pullPastBottom > 0 && curScroll >= maxScroll - 1) {
              if (e && e.cancelable) e.preventDefault();
              timelineTargetEl.style.transform = `translateY(${-computeRubberBandOffset(pullPastBottom)}px)`;
              isTimelineBouncing = true;
            }
          }
        }
      }
    }

    function onEnd(): void {
      if (!isTracking) return;
      isTracking = false;

      if (isModalOpen()) {
        if (state.currentView === 'month' && track && !isNonLinearMonthSkin()) {
          track.style.transition = 'transform 0.2s ease-out';
          track.style.transform = 'translateX(-33.333333%)';
        }
        return;
      }

      if (timelineTargetEl && (isTimelineBouncing || timelineTargetEl.style.transform !== '')) {
        const el = timelineTargetEl;
        el.style.transition = 'transform 0.32s cubic-bezier(0.2, 0.9, 0.3, 1)';
        el.style.transform = 'translateY(0px)';
        setTimeout(() => {
          if (el) el.style.transition = '';
        }, 320);
        isTimelineBouncing = false;
      }

      if (isCollapsingDrag) {
        isCollapsingDrag = false;
        const bottomSheet =
          timelineTargetEl || (document.getElementById('m-month-bottom-sheet') as HTMLElement | null);
        const hasScrolledCards = bottomSheet && bottomSheet.scrollTop > 0;

        if (collapseCtrl.getProgress() >= 0.999 && hasScrolledCards) {
          collapseCtrl.renderMonthCollapse(1);
          if (!collapseCtrl.isAdjacentInWeekMode()) {
            renderCollapsedAdjacentWeekGrids(state, handlers);
            collapseCtrl.setAdjacentInWeekMode(true);
          }
          if (bottomSheet && Math.abs(velocityY) > 0.5) {
            let currentV = -velocityY * 15;
            const decay = 0.92;
            const stepFling = () => {
              if (Math.abs(currentV) < 0.5) return;
              bottomSheet.scrollTop += currentV;
              currentV *= decay;
              requestAnimationFrame(stepFling);
            };
            requestAnimationFrame(stepFling);
          }
          return;
        }

        const targetProgress =
          velocityY < -0.35 ? 1 : velocityY > 0.35 ? 0 : collapseCtrl.getProgress() > 0.5 ? 1 : 0;
        collapseCtrl.animateMonthCollapse(targetProgress);
        return;
      }

      if (timelineTargetEl) {
        timelineTargetEl = null;
        isMouseDragScrolling = false;
      }

      if (!isHorizontal) return;

      const threshold = Math.max(40, width * 0.14);
      const isFlickNext = velocityX < -0.28 && currentDeltaX < -15;
      const isFlickPrev = velocityX > 0.28 && currentDeltaX > 15;

      if (state.currentView === 'month' && track && !isNonLinearMonthSkin()) {
        const matrixWrapper = document.getElementById('m-month-matrix-wrapper');
        const currGrid = document.getElementById('m-calendar-grid');
        const currRows = parseInt(
          currGrid?.dataset.rows || matrixWrapper?.style.getPropertyValue('--month-rows') || '5',
          10
        );
        const isCollapsed = collapseCtrl.getProgress() > 0.5;

        if (currentDeltaX < -threshold || isFlickNext) {
          slideMonthTrack('next', track, matrixWrapper, currRows, isCollapsed, collapseCtrl, navigator);
        } else if (currentDeltaX > threshold || isFlickPrev) {
          slideMonthTrack('prev', track, matrixWrapper, currRows, isCollapsed, collapseCtrl, navigator);
        } else {
          if (matrixWrapper && collapseCtrl.getProgress() === 0) {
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
          navigator.triggerNavigateWithAnim('next');
        } else if (currentDeltaX > threshold || isFlickPrev) {
          navigator.triggerNavigateWithAnim('prev');
        }
      }
    }

    mobileBody.addEventListener(
      'touchstart',
      (e: Event) => {
        const te = e as TouchEvent;
        if (te.touches.length !== 1) return;
        const touch = te.touches[0]!;
        onStart(touch.clientX, touch.clientY, te.target as HTMLElement, true);
      },
      { passive: true }
    );

    mobileBody.addEventListener(
      'touchmove',
      (e: Event) => {
        const te = e as TouchEvent;
        if (te.touches.length !== 1) return;
        const touch = te.touches[0]!;
        onMove(touch.clientX, touch.clientY, te);
      },
      { passive: false }
    );

    mobileBody.addEventListener('touchend', () => onEnd(), { passive: true });
    mobileBody.addEventListener('touchcancel', () => onEnd(), { passive: true });

    mobileBody.addEventListener('mousedown', (e: Event) => {
      const me = e as MouseEvent;
      onStart(me.clientX, me.clientY, me.target as HTMLElement, false);
    });

    window.addEventListener('mousemove', (e: MouseEvent) => {
      onMove(e.clientX, e.clientY, e);
    });

    window.addEventListener('mouseup', () => onEnd());
  }

  // Update fold position when selected row index changes in month view
  const matrixWrapper = document.getElementById('m-month-matrix-wrapper');
  matrixWrapper?.addEventListener('month-row-changed', () => {
    const progress = collapseCtrl.getProgress();
    if (state.currentView === 'month' && progress > 0.05) {
      collapseCtrl.renderMonthCollapse(progress);
    }
  });
}
