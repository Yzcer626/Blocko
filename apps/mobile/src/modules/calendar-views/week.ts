import {
  layoutOverlappingTimeline,
  ColumnAllocatedItem
} from '@blocko/ui';
import {
  CalendarAppContext,
  getEventsForDay,
  formatMinutesToTime,
  getCategoryColor,
  getWeekRange
} from '../calendar-state';
import {
  MobileViewHandlers,
  isRadialRingSkin,
  eventsToTimelineItems,
  createTimeTokenElement
} from './shared';
import { openMobilePreview } from './preview';
import { renderRadialWeekView } from './radial-timeline';
import { TIMELINE_PAD_TOP, prioritizeTitleCardLayout } from './week-layout';
import {
  WeekDayColumnRef,
  getLastWeekRetractTimestamp,
  markWeekRetractTimestamp,
  clearWeekClusterState,
  applyWeekColFlexStyle,
  renderWeekHeaderItemContent,
  registerExpandedWeekCleanup,
  computeCrowdedClusterStyle,
  expandWeekDayCluster,
  retractWeekDayCluster,
  attachClusterHoverListeners
} from './week-cluster';

export function renderWeekView(ctx: CalendarAppContext, handlers: MobileViewHandlers) {
  const headerBar = document.getElementById('m-week-header');
  const hoursCol = document.getElementById('m-week-hours-col');
  const columnsGrid = document.getElementById('m-week-columns');
  if (!headerBar || !hoursCol || !columnsGrid) return;

  if (isRadialRingSkin(ctx)) {
    hoursCol.style.display = 'none';
    renderRadialWeekView(ctx, handlers);
    return;
  } else {
    hoursCol.style.display = '';
    columnsGrid.style.display = '';
    columnsGrid.style.flexDirection = '';
    columnsGrid.style.alignItems = '';
    columnsGrid.style.width = '';
    columnsGrid.style.height = '';
    columnsGrid.style.minHeight = '';
    columnsGrid.style.background = '';
    columnsGrid.style.backgroundImage = '';
    columnsGrid.style.padding = '';
  }

  clearWeekClusterState();
  columnsGrid.classList.remove('is-retracting');

  const now = new Date();
  headerBar.innerHTML = '';
  const spacerLeft = document.createElement('div');
  spacerLeft.className = 'm-week-h-spacer-l';
  spacerLeft.style.width = '33px';
  spacerLeft.style.flex = '0 0 33px';
  spacerLeft.style.pointerEvents = 'none';
  spacerLeft.style.boxSizing = 'border-box';
  headerBar.appendChild(spacerLeft);

  const spacerRight = document.createElement('div');
  spacerRight.className = `m-week-h-spacer-r ${ctx.expandedWeekDayKey ? 'expanded' : ''}`;
  spacerRight.style.width = ctx.expandedWeekDayKey ? '33px' : '0px';
  spacerRight.style.flex = ctx.expandedWeekDayKey ? '0 0 33px' : '0 0 0px';
  spacerRight.style.pointerEvents = 'none';
  spacerRight.style.boxSizing = 'border-box';

  hoursCol.innerHTML = '';
  columnsGrid.innerHTML = '';

  for (let h = 0; h < 24; h++) {
    const hLabel = document.createElement('div');
    hLabel.className = 'm-hour-label';
    hLabel.textContent = `${h}:00`;
    hoursCol.appendChild(hLabel);
  }

  // 24:00 ending label
  const h24Label = document.createElement('div');
  h24Label.className = 'm-hour-label h24-label';
  h24Label.textContent = '24:00';
  hoursCol.appendChild(h24Label);

  const [monday] = getWeekRange(ctx.currentYear, ctx.currentMonth, ctx.currentDay);
  const weekDays: Date[] = [];
  for (let i = 0; i < 7; i++) {
    weekDays.push(new Date(monday.getTime() + i * 86400000));
  }

  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const weekDayNames = ['一', '二', '三', '四', '五', '六', '日'];
  const allDayCols: WeekDayColumnRef[] = [];

  weekDays.forEach((dateObj, idx) => {
    const dKey = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
    const weekdayName = weekDayNames[idx] ?? '';
    const isToday = dKey === todayStr;
    const isSelected = dKey === ctx.selectedDateKey;
    const isExpanded = ctx.expandedWeekDayKey === dKey;
    const hasExpandedDay = Boolean(ctx.expandedWeekDayKey);

    const dayEvts = getEventsForDay(ctx.events, dKey);
    const allocated: ColumnAllocatedItem[] = layoutOverlappingTimeline(eventsToTimelineItems(dayEvts));

    const hItem = document.createElement('div');
    hItem.className = `m-week-h-item ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''} ${isExpanded ? 'day-expanded' : ''} ${hasExpandedDay && !isExpanded ? 'is-collapsed-sibling' : ''}`;
    hItem.setAttribute('data-date-key', dKey);
    renderWeekHeaderItemContent(hItem, weekdayName, dateObj, isExpanded);

    const colEl = document.createElement('div');
    colEl.className = `m-week-c ${isExpanded ? 'day-expanded' : ''} ${hasExpandedDay && !isExpanded ? 'is-collapsed-sibling' : ''}`;
    colEl.setAttribute('data-date-key', dKey);

    const colMode = hasExpandedDay ? (isExpanded ? 'expanded' : 'collapsed') : 'normal';
    applyWeekColFlexStyle(hItem, colMode);
    applyWeekColFlexStyle(colEl, colMode);

    const crowdedBlocks: HTMLElement[] = [];
    allDayCols.push({ dKey, colEl, hItem, weekdayName, dateObj, crowdedBlocks });

    const retractDayCluster = () => {
      retractWeekDayCluster(ctx, dKey, columnsGrid, spacerRight, allDayCols);
    };

    const expandDayCluster = () => {
      expandWeekDayCluster(ctx, dKey, hItem, crowdedBlocks, columnsGrid, spacerRight, allDayCols, retractDayCluster);
    };

    hItem.addEventListener('click', (e) => {
      e.stopPropagation();
      if (ctx.expandedWeekDayKey === dKey) {
        markWeekRetractTimestamp();
        retractDayCluster();
        return;
      }
      if (Date.now() - getLastWeekRetractTimestamp() < 500) {
        return;
      }
      headerBar.querySelectorAll('.m-week-h-item').forEach((item) => item.classList.remove('selected'));
      hItem.classList.add('selected');
      handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
    });
    headerBar.appendChild(hItem);

    if (isToday) {
      const minutes = now.getHours() * 60 + now.getMinutes();
      const nowLine = document.createElement('div');
      nowLine.className = 'm-now-line';
      nowLine.style.top = `${TIMELINE_PAD_TOP + (minutes * 48) / 60}px`;
      colEl.appendChild(nowLine);
    }

    allocated.forEach((item) => {
      const evtRaw = dayEvts.find((x) => x.id === item.id);
      const top = TIMELINE_PAD_TOP + (item.startMinute * 48) / 60;
      const height = Math.max(18, ((item.endMinute - item.startMinute) * 48) / 60);
      const style = computeCrowdedClusterStyle(item);

      const curLeft = isExpanded ? style.expLeft : style.compLeft;
      const curWidth = isExpanded ? style.expWidth : style.compWidth;
      const curZIndex = isExpanded ? '1' : style.compZIndex;
      const curFilter = isExpanded ? 'none' : style.compFilter;
      const curShadow = isExpanded ? 'none' : style.compShadow;
      const curStacked = isExpanded ? false : style.isStackedBehind;

      const catColor = getCategoryColor(evtRaw?.category_id || 'work');
      const sStr = formatMinutesToTime(item.startMinute);
      const eStr = formatMinutesToTime(item.endMinute);

      const approxColWidth = isExpanded ? (columnsGrid.clientWidth || 300) : Math.max(38, (columnsGrid.clientWidth || 300) / 7);
      const cardWidthPx = Math.max(20, (approxColWidth * (style.isClusterCrowded && !isExpanded ? 50 : style.widthPercent)) / 100);
      const timeStr = `${sStr} - ${eStr}`;

      const { showTime, maxTitleLines, timeHtml } = prioritizeTitleCardLayout(
        item.title,
        timeStr,
        cardWidthPx,
        height
      );

      const evtBlock = document.createElement('div');
      let blockClasses = 'm-event-b';
      if (style.isClusterCrowded) {
        blockClasses += isExpanded ? ' cluster-expanded' : ' cluster-compressed comp';
        if (curStacked) {
          blockClasses += ' is-stacked-behind';
        }
      }
      if (!showTime) {
        blockClasses += ' no-time';
      }

      evtBlock.className = blockClasses;
      evtBlock.style.top = `${top}px`;
      evtBlock.style.height = `${height}px`;
      evtBlock.style.left = curLeft;
      evtBlock.style.width = curWidth;
      evtBlock.style.zIndex = curZIndex;
      evtBlock.style.filter = curFilter;
      evtBlock.style.boxShadow = curShadow;
      evtBlock.style.borderLeftColor = catColor.border;
      evtBlock.style.backgroundColor = 'var(--m-card, var(--card-bg, #ffffff))';
      evtBlock.style.backgroundImage = `linear-gradient(${catColor.bg}, ${catColor.bg})`;
      evtBlock.title = `${item.title} (${timeStr})`;

      evtBlock.dataset.compLeft = style.compLeft;
      evtBlock.dataset.compWidth = style.compWidth;
      evtBlock.dataset.compZindex = style.compZIndex;
      evtBlock.dataset.compFilter = style.compFilter;
      evtBlock.dataset.compShadow = style.compShadow;
      evtBlock.dataset.expLeft = style.expLeft;
      evtBlock.dataset.expWidth = style.expWidth;
      evtBlock.dataset.expZindex = '1';
      evtBlock.dataset.expFilter = 'none';
      evtBlock.dataset.expShadow = 'none';
      evtBlock.dataset.isCrowded = String(style.isClusterCrowded);
      evtBlock.dataset.columnIndex = String(item.columnIndex);
      evtBlock.dataset.clusterId = item.clusterId || 'cluster_0';
      evtBlock.setAttribute('data-entity-id', item.id);

      const titleDiv = document.createElement('div');
      titleDiv.className = 'm-evt-title';
      titleDiv.style.webkitLineClamp = String(maxTitleLines);
      titleDiv.style.setProperty('line-clamp', String(maxTitleLines));
      titleDiv.textContent = item.title;
      evtBlock.appendChild(titleDiv);

      if (showTime) {
        evtBlock.appendChild(createTimeTokenElement(timeStr, timeHtml));
      }

      if (style.isClusterCrowded) {
        crowdedBlocks.push(evtBlock);
      }

      evtBlock.addEventListener('click', (e) => {
        e.stopPropagation();
        if (style.isClusterCrowded && ctx.expandedWeekDayKey !== dKey) {
          expandDayCluster();
        } else {
          handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
          if (document.getElementById('blocko-global-preview-host')) {
            openMobilePreview(ctx, { type: 'event', eventId: item.id }, handlers);
          } else if (evtRaw) {
            handlers.onOpenEditModal(evtRaw);
          }
        }
      });

      colEl.appendChild(evtBlock);
    });

    attachClusterHoverListeners(colEl, crowdedBlocks);

    colEl.addEventListener('click', (e) => {
      if (e.target === colEl || (e.target as HTMLElement).classList.contains('m-hour-slot')) {
        if (ctx.expandedWeekDayKey === dKey) {
          e.stopPropagation();
          markWeekRetractTimestamp();
          retractDayCluster();
        }
      }
    });

    if (isExpanded && crowdedBlocks.length > 0) {
      registerExpandedWeekCleanup(retractDayCluster, hItem, crowdedBlocks);
    }

    columnsGrid.appendChild(colEl);
  });

  headerBar.appendChild(spacerRight);

  const scrollContainer = document.getElementById('m-week-timeline-scroll');
  if (scrollContainer) {
    scrollContainer.scrollTop = TIMELINE_PAD_TOP + (480 * 48) / 60;
    const updateScrollbarPad = () => {
      const scrollbarWidth = scrollContainer.offsetWidth - scrollContainer.clientWidth;
      headerBar.style.paddingRight = `${scrollbarWidth}px`;
    };
    updateScrollbarPad();
    headerBar.scrollLeft = scrollContainer.scrollLeft;

    if (!scrollContainer.dataset.hasWeekScrollHandler) {
      scrollContainer.addEventListener('scroll', () => {
        const hb = document.getElementById('m-week-header');
        if (hb) {
          hb.scrollLeft = scrollContainer.scrollLeft;
        }
      });
      window.addEventListener('resize', () => {
        const sc = document.getElementById('m-week-timeline-scroll');
        const hb = document.getElementById('m-week-header');
        if (sc && hb) {
          const sw = sc.offsetWidth - sc.clientWidth;
          hb.style.paddingRight = `${sw}px`;
        }
      }, { passive: true });
      scrollContainer.dataset.hasWeekScrollHandler = 'true';
    }
  }
}
