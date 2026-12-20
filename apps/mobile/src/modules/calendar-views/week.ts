import {
  layoutOverlappingTimeline,
  ColumnAllocatedItem
} from '@blocko/ui';
import '../../styles/timeline-allday.css';
import {
  CalendarAppContext,
  getEventsForDay,
  formatMinutesToTime,
  getCategoryColor,
  getWeekRange
} from '../calendar-state';
import {
  MobileViewHandlers,
  TimelineTimedItem,
  isRadialRingSkin,
  partitionDayTimelineEvents,
  ensureAllDayStripElement,
  hideAllDayStripElement,
  createAllDayChipElement,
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
    hideAllDayStripElement('m-week-allday-strip');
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
  const scrollContainer = document.getElementById('m-week-timeline-scroll');
  const weekViewport = document.getElementById('m-week-timeline-viewport');

  const weekDayData = weekDays.map((dateObj, idx) => {
    const dKey = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
    const dayEvts = getEventsForDay(ctx.events, dKey);
    const partitioned = partitionDayTimelineEvents(dateObj, dayEvts);
    const allocated: ColumnAllocatedItem[] = layoutOverlappingTimeline(partitioned.timed);
    return { dateObj, idx, dKey, dayEvts, partitioned, allocated };
  });

  const hasAnyAllDay = weekDayData.some((d) => d.partitioned.allDay.length > 0);
  let allDayStrip: HTMLElement | null = null;
  let allDaySpacerRight: HTMLElement | null = null;
  if (hasAnyAllDay) {
    allDayStrip = ensureAllDayStripElement(
      'm-week-allday-strip',
      'm-week-allday-strip',
      headerBar,
      weekViewport || scrollContainer
    );
    if (allDayStrip) {
      allDayStrip.replaceChildren();
      allDayStrip.style.display = 'flex';
      allDayStrip.setAttribute('data-has-events', 'true');
      const allDayGutter = document.createElement('div');
      allDayGutter.className = 'm-timeline-allday-gutter';
      allDayGutter.textContent = '全天';
      allDayStrip.appendChild(allDayGutter);

      allDaySpacerRight = document.createElement('div');
      allDaySpacerRight.className = `m-week-allday-spacer-r ${ctx.expandedWeekDayKey ? 'expanded' : ''}`;
      allDaySpacerRight.style.width = ctx.expandedWeekDayKey ? '33px' : '0px';
      allDaySpacerRight.style.flex = ctx.expandedWeekDayKey ? '0 0 33px' : '0 0 0px';
      allDaySpacerRight.style.pointerEvents = 'none';
      allDaySpacerRight.style.boxSizing = 'border-box';
    }
  } else {
    hideAllDayStripElement('m-week-allday-strip');
  }

  weekDayData.forEach(({ dateObj, idx, dKey, dayEvts, partitioned, allocated }) => {
    const weekdayName = weekDayNames[idx] ?? '';
    const isToday = dKey === todayStr;
    const isSelected = dKey === ctx.selectedDateKey;
    const isExpanded = ctx.expandedWeekDayKey === dKey;
    const hasExpandedDay = Boolean(ctx.expandedWeekDayKey);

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

    let allDayCell: HTMLElement | null = null;
    if (allDayStrip) {
      allDayCell = document.createElement('div');
      allDayCell.className = `m-week-allday-cell ${isExpanded ? 'day-expanded' : ''} ${hasExpandedDay && !isExpanded ? 'is-collapsed-sibling' : ''}`;
      allDayCell.setAttribute('data-date-key', dKey);
      applyWeekColFlexStyle(allDayCell, colMode);

      partitioned.allDay.forEach((adItem) => {
        const chip = createAllDayChipElement(adItem, dKey);
        chip.addEventListener('click', (e) => {
          e.stopPropagation();
          handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
          if (document.getElementById('blocko-global-preview-host')) {
            openMobilePreview(ctx, { type: 'event', eventId: adItem.event.id, occurrenceStart: adItem.occurrenceStart }, handlers);
          } else {
            handlers.onOpenEditModal(adItem.event);
          }
        });
        allDayCell!.appendChild(chip);
      });

      allDayStrip.appendChild(allDayCell);
    }

    const crowdedBlocks: HTMLElement[] = [];
    allDayCols.push({ dKey, colEl, hItem, allDayCell, weekdayName, dateObj, crowdedBlocks });

    const retractDayCluster = () => {
      retractWeekDayCluster(ctx, dKey, columnsGrid, spacerRight, allDayCols, allDaySpacerRight);
    };

    const expandDayCluster = () => {
      expandWeekDayCluster(
        ctx,
        dKey,
        hItem,
        crowdedBlocks,
        columnsGrid,
        spacerRight,
        allDayCols,
        retractDayCluster,
        allDaySpacerRight
      );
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

    const overlaps = new Map<string, ColumnAllocatedItem[]>();
    allocated.forEach((item) => {
      const timedMeta = item as ColumnAllocatedItem & Partial<TimelineTimedItem>;
      const evtRaw = timedMeta.event ?? dayEvts.find((x) => x.id === item.id);
      const phase = timedMeta.phase ?? 'single';
      const isMultiDay = Boolean(timedMeta.isMultiDay);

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
      const titleSuffix = isMultiDay
        ? phase === 'start'
          ? ' →'
          : phase === 'end'
            ? ' ↳'
            : ''
        : '';

      const { showTime, maxTitleLines, timeHtml } = prioritizeTitleCardLayout(
        item.title,
        timeStr,
        cardWidthPx,
        height
      );

      const evtBlock = document.createElement('div');
      let blockClasses = 'm-event-b';
      if (isMultiDay) {
        blockClasses += ' is-multiday-slice';
      }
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
      if (item.totalColumns > 1 && item.clusterId) {
        const group = overlaps.get(item.clusterId) ?? [];
        group.push(item);
        overlaps.set(item.clusterId, group);
        evtBlock.classList.add('m-overlap-member');
      }
      if (isMultiDay) {
        evtBlock.setAttribute('data-multiday-phase', phase);
      }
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
      evtBlock.title = `${item.title} (${timeStr}${titleSuffix})`;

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
            openMobilePreview(ctx, { type: 'event', eventId: item.id, occurrenceStart: timedMeta.occurrenceStart }, handlers);
          } else if (evtRaw) {
            handlers.onOpenEditModal(evtRaw);
          }
        }
      });

      colEl.appendChild(evtBlock);
    });

    for (const group of overlaps.values()) {
      const start = Math.min(...group.map((item) => item.startMinute));
      const end = Math.max(...group.map((item) => item.endMinute));
      const summary = document.createElement('button');
      summary.type = 'button';
      summary.className = 'm-overlap-summary';
      summary.style.top = `${TIMELINE_PAD_TOP + start * 48 / 60}px`;
      summary.style.height = `${Math.max(24, (end - start) * 48 / 60)}px`;
      summary.textContent = `${group.length}项`;
      summary.setAttribute('aria-label', `${dKey} ${formatMinutesToTime(start)} 至 ${formatMinutesToTime(end)} 有 ${group.length} 项重叠日程，查看当天安排`);
      summary.addEventListener('click', (event) => {
        event.stopPropagation();
        handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
        openMobilePreview(ctx, { type: 'day', dateKey: dKey }, handlers);
      });
      colEl.appendChild(summary);
    }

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
  if (allDayStrip && allDaySpacerRight) {
    allDayStrip.appendChild(allDaySpacerRight);
  }

  if (scrollContainer) {
    scrollContainer.scrollTop = TIMELINE_PAD_TOP + (480 * 48) / 60;
    const updateScrollbarPad = () => {
      const scrollbarWidth = scrollContainer.offsetWidth - scrollContainer.clientWidth;
      headerBar.style.paddingRight = `${scrollbarWidth}px`;
      if (allDayStrip) {
        allDayStrip.style.paddingRight = `${scrollbarWidth}px`;
      }
    };
    updateScrollbarPad();
    headerBar.scrollLeft = scrollContainer.scrollLeft;
    if (allDayStrip) {
      allDayStrip.scrollLeft = scrollContainer.scrollLeft;
    }

    if (!scrollContainer.dataset.hasWeekScrollHandler) {
      scrollContainer.addEventListener('scroll', () => {
        const hb = document.getElementById('m-week-header');
        if (hb) {
          hb.scrollLeft = scrollContainer.scrollLeft;
        }
        const strip = document.getElementById('m-week-allday-strip');
        if (strip) {
          strip.scrollLeft = scrollContainer.scrollLeft;
        }
      });
      window.addEventListener('resize', () => {
        const sc = document.getElementById('m-week-timeline-scroll');
        const hb = document.getElementById('m-week-header');
        const strip = document.getElementById('m-week-allday-strip');
        if (sc) {
          const sw = sc.offsetWidth - sc.clientWidth;
          if (hb) hb.style.paddingRight = `${sw}px`;
          if (strip) strip.style.paddingRight = `${sw}px`;
        }
      }, { passive: true });
      scrollContainer.dataset.hasWeekScrollHandler = 'true';
    }
  }
}
