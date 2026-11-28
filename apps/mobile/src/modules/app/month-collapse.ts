import { CalendarAppContext } from '../calendar-state';
import {
  MobileViewHandlers,
  renderCollapsedAdjacentWeekGrids,
  restoreFullMonthAdjacentGrids
} from '../calendar-views';

export interface CollapseMetrics {
  matrixWrapper: HTMLElement | null;
  swiperViewport: HTMLElement | null;
  foldWrapper: HTMLElement | null;
  weekdaysTotalH: number;
  fullGridH: number;
  fullWrapperH: number;
  rowCount: number;
  selectedRow: number;
  cellTop: number;
  cellH: number;
  topPad: number;
  bottomPad: number;
  collapsedRowH: number;
  maxShiftY: number;
  collapseDist: number;
}

export interface MonthCollapseController {
  getProgress: () => number;
  isAdjacentInWeekMode: () => boolean;
  setAdjacentInWeekMode: (inWeekMode: boolean) => void;
  cancelAnimation: () => void;
  getCollapseMetrics: () => CollapseMetrics;
  renderMonthCollapse: (progress: number) => void;
  animateMonthCollapse: (targetProgress: number, duration?: number) => void;
  resetCollapseForNonLinearSkin: () => void;
}

export function createMonthCollapseController(
  state: CalendarAppContext,
  handlers: MobileViewHandlers,
  isNonLinearMonthSkin: () => boolean
): MonthCollapseController {
  // 0 = fully expanded, 1 = fully collapsed
  let collapseProgress = 0;
  let isAdjacentGridsInWeekMode = false;
  let collapseAnimFrameId: number | null = null;

  function getCollapseMetrics(): CollapseMetrics {
    const matrixWrapper = document.getElementById('m-month-matrix-wrapper');
    const swiperViewport = document.getElementById('m-month-swiper-viewport');
    const foldWrapper = document.getElementById('m-month-fold-wrapper');

    const rowCount = parseInt(
      matrixWrapper?.dataset.rows || matrixWrapper?.style.getPropertyValue('--month-rows') || '5',
      10
    );
    const selectedRow = parseInt(matrixWrapper?.style.getPropertyValue('--selected-row-idx') || '0', 10);

    const weekdaysTotalH = 26; // 22px height + 4px margin-bottom
    const cellRowH = 48; // px
    const gap = 3; // px
    const fullGridH = rowCount * cellRowH + (rowCount - 1) * gap;
    const fullWrapperH = weekdaysTotalH + fullGridH;

    // Selected row position (rowTop inside grid)
    const cellTop = selectedRow * (cellRowH + gap);
    const gridEl = document.getElementById('m-calendar-grid');
    const selectedCell = (gridEl?.querySelector('.m-cell.selected') ||
      (gridEl?.children[selectedRow * 7] as HTMLElement | null)) as HTMLElement | null;
    const cellH = selectedCell?.offsetHeight || cellRowH;

    // Zero padding ensures single row matches cell height exactly, and next row (cellTop + 51px) is 3px below viewport bottom
    const topPad = 0;
    const bottomPad = 0;
    const collapsedRowH = cellH; // 48px

    // Max shift needed for the selected row to reach top of viewport
    const maxShiftY = cellTop;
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

  function renderMonthCollapse(progress: number): void {
    if (isNonLinearMonthSkin()) return;
    collapseProgress = Math.max(0, Math.min(1, progress));
    const {
      matrixWrapper,
      swiperViewport,
      foldWrapper,
      weekdaysTotalH,
      fullGridH,
      maxShiftY,
      collapseDist
    } = getCollapseMetrics();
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
      matrixWrapper.querySelectorAll('.m-cell').forEach((el) => {
        (el as HTMLElement).style.opacity = '';
      });
      return;
    }

    const curGridH = fullGridH - collapseProgress * collapseDist;
    const curWrapperH = weekdaysTotalH + curGridH;
    const curShiftY = -collapseProgress * maxShiftY;

    swiperViewport.style.height = `${curGridH}px`;
    matrixWrapper.style.height = `${curWrapperH}px`;
    foldWrapper.style.transform = `translateY(${curShiftY}px)`;
    foldWrapper.style.height = `${fullGridH}px`;

    // Dynamic fade of non-selected rows during collapse transition
    const otherRowOpacity = collapseProgress < 0.6 ? 1 : Math.max(0, (1 - collapseProgress) / 0.4);
    matrixWrapper.querySelectorAll('.m-cell:not([data-row-selected="true"])').forEach((el) => {
      (el as HTMLElement).style.opacity = otherRowOpacity === 1 ? '' : String(otherRowOpacity);
    });

    if (collapseProgress >= 0.999) {
      matrixWrapper.classList.add('is-folded');
    } else {
      matrixWrapper.classList.remove('is-folded');
    }
  }

  function syncAdjacentGridsAtEnd(targetProgress: number): void {
    if (targetProgress === 1) {
      renderCollapsedAdjacentWeekGrids(state, handlers);
      isAdjacentGridsInWeekMode = true;
    } else if (targetProgress === 0) {
      restoreFullMonthAdjacentGrids(state, handlers);
      isAdjacentGridsInWeekMode = false;
    }
  }

  function animateMonthCollapse(targetProgress: number, duration: number = 220): void {
    if (isNonLinearMonthSkin()) return;
    if (collapseAnimFrameId) cancelAnimationFrame(collapseAnimFrameId);
    const startP = collapseProgress;
    const diff = targetProgress - startP;
    if (Math.abs(diff) < 0.005) {
      renderMonthCollapse(targetProgress);
      syncAdjacentGridsAtEnd(targetProgress);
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
        syncAdjacentGridsAtEnd(targetProgress);
      }
    }
    collapseAnimFrameId = requestAnimationFrame(step);
  }

  function resetCollapseForNonLinearSkin(): void {
    collapseProgress = 0;
    const matrixWrapper = document.getElementById('m-month-matrix-wrapper');
    const swiperViewport = document.getElementById('m-month-swiper-viewport');
    const foldWrapper = document.getElementById('m-month-fold-wrapper');
    if (matrixWrapper) {
      matrixWrapper.style.height = '';
      matrixWrapper.classList.remove('is-folded');
    }
    if (swiperViewport) swiperViewport.style.height = '';
    if (foldWrapper) {
      foldWrapper.style.transform = 'translateY(0px)';
      foldWrapper.style.height = '100%';
    }
  }

  return {
    getProgress: () => collapseProgress,
    isAdjacentInWeekMode: () => isAdjacentGridsInWeekMode,
    setAdjacentInWeekMode: (inWeekMode: boolean) => {
      isAdjacentGridsInWeekMode = inWeekMode;
    },
    cancelAnimation: () => {
      if (collapseAnimFrameId) {
        cancelAnimationFrame(collapseAnimFrameId);
        collapseAnimFrameId = null;
      }
    },
    getCollapseMetrics,
    renderMonthCollapse,
    animateMonthCollapse,
    resetCollapseForNonLinearSkin
  };
}
