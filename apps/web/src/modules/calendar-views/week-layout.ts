import { ColumnAllocatedItem } from '@blocko/ui';
import { TIMELINE_PAD_TOP } from './shared';

let currentExpandedWeekCleanup: (() => void) | null = null;

export function clearCurrentExpandedWeekCleanup() {
  if (currentExpandedWeekCleanup) {
    currentExpandedWeekCleanup();
    currentExpandedWeekCleanup = null;
  }
}

export function setCurrentExpandedWeekCleanup(cleanup: () => void) {
  currentExpandedWeekCleanup = cleanup;
}

export interface WeekBlockGeometry {
  isClusterCrowded: boolean;
  expLeft: string;
  expWidth: string;
  compLeft: string;
  compWidth: string;
  compZIndex: string;
  compFilter: string;
  compShadow: string;
  curLeft: string;
  curWidth: string;
  curZIndex: string;
  curFilter: string;
  curShadow: string;
  curStacked: boolean;
}

export function computeWeekBlockGeometry(item: ColumnAllocatedItem, isDayExpanded: boolean): WeekBlockGeometry {
  const isClusterCrowded = item.totalColumns >= 3;
  const M = item.totalColumns;
  const k = item.columnIndex;

  const widthPercent = 100 / M;
  const expLeft = `${k * widthPercent}%`;
  const expWidth = `calc(${widthPercent}% - 2px)`;

  let compLeft = expLeft;
  let compWidth = expWidth;
  let compZIndex = '1';
  let compFilter = 'none';
  let compShadow = 'none';
  let isStackedBehind = false;

  if (isClusterCrowded) {
    if (k === 0) {
      compLeft = '0%';
      compWidth = 'calc(50% - 2px)';
      compZIndex = '10';
      compFilter = 'none';
      compShadow = '2px 0 6px rgba(0, 0, 0, 0.14)';
      isStackedBehind = false;
    } else {
      const step = 50 / (M - 1);
      compLeft = `${k * step}%`;
      compWidth = 'calc(50% - 2px)';
      compZIndex = String(10 - k);
      const gray = Math.min(100, Math.round(k * 28));
      const bright = Math.max(0.68, +(1 - k * 0.08).toFixed(2));
      compFilter = `grayscale(${gray}%) brightness(${bright})`;
      compShadow = k === M - 1 ? 'none' : '2px 0 6px rgba(0, 0, 0, 0.12)';
      isStackedBehind = true;
    }
  }

  return {
    isClusterCrowded,
    expLeft,
    expWidth,
    compLeft,
    compWidth,
    compZIndex,
    compFilter,
    compShadow,
    curLeft: isDayExpanded ? expLeft : compLeft,
    curWidth: isDayExpanded ? expWidth : compWidth,
    curZIndex: isDayExpanded ? '1' : compZIndex,
    curFilter: isDayExpanded ? 'none' : compFilter,
    curShadow: isDayExpanded ? 'none' : compShadow,
    curStacked: isDayExpanded ? false : isStackedBehind
  };
}

export function applyWeekColumnFlex(el: HTMLElement, flex: string, widthPx: number, minWidth: string) {
  el.style.flex = flex;
  el.style.width = `${widthPx}px`;
  el.style.minWidth = minWidth;
  el.style.maxWidth = 'none';
}

export function attachWeekOutsideClickCleanup(crowdedBlocks: HTMLElement[], onOutside: () => void) {
  const onOutsideClick = (e: MouseEvent) => {
    const target = e.target as HTMLElement;
    if (!target) return;
    const clickedInside = crowdedBlocks.some((b) => b === target || b.contains(target));
    if (!clickedInside) {
      onOutside();
    }
  };

  setTimeout(() => {
    document.addEventListener('click', onOutsideClick, true);
  }, 0);

  setCurrentExpandedWeekCleanup(() => {
    document.removeEventListener('click', onOutsideClick, true);
  });
}

export function attachClusterHoverHandlers(crowdedBlocks: HTMLElement[], colEl: HTMLElement) {
  const clusterMap = new Map<string, HTMLElement[]>();
  crowdedBlocks.forEach((block) => {
    const cId = block.dataset.clusterId || 'default';
    if (!clusterMap.has(cId)) clusterMap.set(cId, []);
    clusterMap.get(cId)!.push(block);
  });

  clusterMap.forEach((blocks) => {
    blocks.forEach((block) => {
      block.addEventListener('mouseenter', () => {
        if (block.classList.contains('cluster-compressed')) {
          blocks.forEach((b) => b.classList.add('is-cluster-hovered'));
        }
      });

      block.addEventListener('mouseleave', (e) => {
        const related = e.relatedTarget as Node | null;
        if (related && blocks.some((b) => b === related || (typeof b.contains === 'function' && b.contains(related)))) {
          return;
        }
        blocks.forEach((b) => b.classList.remove('is-cluster-hovered'));
      });
    });
  });

  colEl.addEventListener('mouseleave', () => {
    crowdedBlocks.forEach((b) => b.classList.remove('is-cluster-hovered'));
  });
}

export function setupWeekScrollSync(scrollContainer: HTMLElement, headerBar: HTMLElement) {
  scrollContainer.scrollTop = TIMELINE_PAD_TOP + 480;
  const updateScrollbarPad = () => {
    const scrollbarWidth = scrollContainer.offsetWidth - scrollContainer.clientWidth;
    headerBar.style.paddingRight = `${scrollbarWidth}px`;
  };
  updateScrollbarPad();
  headerBar.scrollLeft = scrollContainer.scrollLeft;

  if (!scrollContainer.dataset.hasWeekScrollHandler) {
    scrollContainer.addEventListener('scroll', () => {
      const hb = document.getElementById('week-header-bar');
      if (hb) {
        hb.scrollLeft = scrollContainer.scrollLeft;
      }
    });
    window.addEventListener(
      'resize',
      () => {
        const sc = document.getElementById('week-timeline-scroll');
        const hb = document.getElementById('week-header-bar');
        if (sc && hb) {
          const sw = sc.offsetWidth - sc.clientWidth;
          hb.style.paddingRight = `${sw}px`;
        }
      },
      { passive: true }
    );
    scrollContainer.dataset.hasWeekScrollHandler = 'true';
  }
}
