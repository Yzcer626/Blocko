import { CalendarAppContext } from '../calendar-state';
import { MonthCollapseController } from './month-collapse';
import { MobileNavigator } from './navigation';

export function computeRubberBandOffset(overDist: number): number {
  return Math.min(80, Math.pow(overDist, 0.75) * 1.8);
}

export function triggerWheelBounce(
  el: HTMLElement,
  deltaY: number,
  atTop: boolean,
  timerRef: { current: ReturnType<typeof setTimeout> | null }
): void {
  if (timerRef.current) clearTimeout(timerRef.current);
  const dir = atTop ? 1 : -1;
  const bounceDist = dir * Math.min(48, Math.abs(deltaY) * 0.4);
  el.style.transition = 'transform 0.1s ease-out';
  el.style.transform = `translateY(${bounceDist}px)`;
  timerRef.current = setTimeout(() => {
    el.style.transition = 'transform 0.32s cubic-bezier(0.2, 0.9, 0.3, 1)';
    el.style.transform = 'translateY(0px)';
    setTimeout(() => {
      if (el) el.style.transition = '';
    }, 320);
  }, 90);
}

export function slideMonthTrack(
  dir: 'next' | 'prev',
  track: HTMLElement,
  matrixWrapper: HTMLElement | null,
  currRows: number,
  isCollapsed: boolean,
  collapseCtrl: MonthCollapseController,
  navigator: MobileNavigator
): void {
  const targetGrid = document.getElementById(dir === 'next' ? 'm-calendar-grid-next' : 'm-calendar-grid-prev');
  if (!isCollapsed && matrixWrapper && collapseCtrl.getProgress() === 0) {
    const targetRows = parseInt(targetGrid?.dataset.rows || String(currRows), 10);
    const rowH = 48;
    const gap = 3;
    const headerH = 26;
    const hTarget = headerH + targetRows * rowH + (targetRows - 1) * gap;
    matrixWrapper.style.transition = 'height 0.22s cubic-bezier(0.16, 1, 0.3, 1)';
    matrixWrapper.style.height = `${hTarget}px`;
  }

  track.style.transition = 'transform 0.22s cubic-bezier(0.16, 1, 0.3, 1)';
  track.style.transform = dir === 'next' ? 'translateX(-66.666666%)' : 'translateX(0%)';
  setTimeout(() => {
    if (isCollapsed) {
      navigator.navigateWeek(dir);
    } else if (dir === 'next') {
      navigator.navigateNext();
    } else {
      navigator.navigatePrev();
    }
    if (matrixWrapper && collapseCtrl.getProgress() === 0) {
      matrixWrapper.style.transition = '';
      matrixWrapper.style.height = '';
    }
    if (track) {
      track.style.transition = 'none';
      track.style.transform = 'translateX(-33.333333%)';
    }
    if (collapseCtrl.getProgress() > 0.5) {
      collapseCtrl.renderMonthCollapse(1);
    }
  }, 220);
}

export function attachWheelGestures(
  state: CalendarAppContext,
  collapseCtrl: MonthCollapseController,
  isNonLinearMonthSkin: () => boolean
): void {
  const timelineWheelTimer: { current: ReturnType<typeof setTimeout> | null } = { current: null };

  // Mouse wheel listener on month container for desktop testing
  const monthContainer = document.getElementById('m-view-container-month');
  monthContainer?.addEventListener(
    'wheel',
    (e: WheelEvent) => {
      if (state.currentView !== 'month' || isNonLinearMonthSkin()) return;
      const bottomSheet = (document.getElementById('m-month-bottom-sheet') ||
        document.querySelector('.m-month-bottom-sheet')) as HTMLElement | null;
      const bsScrollTop = bottomSheet ? bottomSheet.scrollTop : 0;
      const maxScroll = bottomSheet ? Math.max(0, bottomSheet.scrollHeight - bottomSheet.clientHeight) : 0;
      const progress = collapseCtrl.getProgress();

      if (e.deltaY > 15 && progress < 0.5) {
        collapseCtrl.animateMonthCollapse(1);
      } else if (e.deltaY < -15 && progress > 0.5 && bsScrollTop <= 0) {
        collapseCtrl.animateMonthCollapse(0);
      } else if (bottomSheet) {
        const atTop = bsScrollTop <= 0 && e.deltaY < 0 && progress <= 0.05;
        const atBottom = bsScrollTop >= maxScroll - 1 && e.deltaY > 0 && progress >= 0.95;
        if (atTop || atBottom) {
          triggerWheelBounce(bottomSheet, e.deltaY, atTop, timelineWheelTimer);
        }
      }
    },
    { passive: true }
  );

  // Wheel overscroll bounce effect for Week & Day timeline cards and Year grid
  ['m-week-timeline-scroll', 'm-day-timeline-scroll', 'm-year-grid'].forEach((id) => {
    const el = document.getElementById(id);
    el?.addEventListener(
      'wheel',
      (e: WheelEvent) => {
        const maxScroll = Math.max(0, el.scrollHeight - el.clientHeight);
        const atTop = el.scrollTop <= 0 && e.deltaY < 0;
        const atBottom = el.scrollTop >= maxScroll - 1 && e.deltaY > 0;
        if (atTop || atBottom) {
          triggerWheelBounce(el, e.deltaY, atTop, timelineWheelTimer);
        }
      },
      { passive: true }
    );
  });
}
