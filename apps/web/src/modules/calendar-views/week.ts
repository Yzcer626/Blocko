import { layoutOverlappingTimeline, ColumnAllocatedItem, renderSliceDOM } from '@blocko/ui';
import type { EventSlice } from '@blocko/core';
import { CalendarAppContext, formatMinutesToTime, getCategoryColor, getEventsForDay, getWeekRange } from '../calendar-state';
import { saveStoredEvents } from '../event-store';
import { resolveViewTopology } from '../skin-settings';
import { renderFreeBoardWeekView } from './freeboard';
import { linearGridTogglePreview } from './preview';
import { renderRadialWeekView } from './radial';
import {
  TIMELINE_PAD_TOP,
  ViewRendererHandlers,
  buildTimelineItems,
  getActiveSkinManifest,
  getToggleOnReclick,
  toTemporalEntity,
  updateActiveSelectionDOM
} from './shared';
import {
  applyWeekColumnFlex,
  attachClusterHoverHandlers,
  attachWeekOutsideClickCleanup,
  clearCurrentExpandedWeekCleanup,
  computeWeekBlockGeometry,
  setupWeekScrollSync
} from './week-layout';

export function renderWeekView(ctx: CalendarAppContext, handlers: ViewRendererHandlers) {
  const headerBar = document.getElementById('week-header-bar');
  const hoursCol = document.getElementById('week-hours-col');
  const columnsGrid = document.getElementById('week-columns-grid');
  if (!headerBar || !hoursCol || !columnsGrid) return;

  clearCurrentExpandedWeekCleanup();

  headerBar.replaceChildren();
  hoursCol.replaceChildren();
  columnsGrid.replaceChildren();
  columnsGrid.classList.remove('topology-radial-host', 'topology-free-board-host');

  const manifest = getActiveSkinManifest(ctx);
  const topology = resolveViewTopology(manifest, 'week');
  columnsGrid.setAttribute('data-topology-type', topology);

  if (topology === 'radial_ring') {
    renderRadialWeekView(headerBar, hoursCol, columnsGrid, ctx, handlers, manifest);
    return;
  }
  if (topology === 'free_board') {
    renderFreeBoardWeekView(headerBar, hoursCol, columnsGrid, ctx, handlers, manifest);
    return;
  }

  hoursCol.style.display = '';
  const now = new Date();
  const cornerSpacer = document.createElement('div');
  cornerSpacer.style.cssText = 'width: 56px; min-width: 56px; max-width: 56px; flex: 0 0 56px; box-sizing: border-box;';
  headerBar.appendChild(cornerSpacer);

  for (let h = 0; h < 24; h++) {
    const hLabel = document.createElement('div');
    hLabel.className = 'timeline-hour-label';
    hLabel.textContent = `${String(h).padStart(2, '0')}:00`;
    hoursCol.appendChild(hLabel);
  }

  const h24Label = document.createElement('div');
  h24Label.className = 'timeline-hour-label h24-label';
  h24Label.textContent = '24:00';
  hoursCol.appendChild(h24Label);

  const [monday] = getWeekRange(ctx.currentYear, ctx.currentMonth, ctx.currentDay);
  const weekDays: Date[] = [];
  for (let i = 0; i < 7; i++) {
    weekDays.push(new Date(monday.getTime() + i * 86400000));
  }

  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const weekDayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const allowToggle = getToggleOnReclick(manifest, 'week', 'event');

  weekDays.forEach((dateObj, idx) => {
    const dKey = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
    const isToday = dKey === todayStr;
    const isSelected = dKey === ctx.selectedDateKey;
    const isDayExpanded = ctx.expandedWeekDayKey === dKey;

    const dayEvts = getEventsForDay(ctx.events, dKey);
    const allocated: ColumnAllocatedItem[] = layoutOverlappingTimeline(buildTimelineItems(dayEvts));
    const maxCols = allocated.reduce((m, item) => Math.max(m, item.totalColumns), 0);

    const BASE_COL_WIDTH = 120;
    const expandedColWidth = Math.max(1, maxCols) * BASE_COL_WIDTH;
    const initialColWidth = isDayExpanded ? expandedColWidth : BASE_COL_WIDTH;
    const targetFlex = isDayExpanded ? `${Math.max(1, maxCols)} 1 0%` : '1 1 0%';
    const targetMinWidth = isDayExpanded ? `${Math.max(1, maxCols) * 90}px` : '70px';

    const hItem = document.createElement('div');
    hItem.className = `week-header-item ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;
    hItem.setAttribute('data-date-key', dKey);
    applyWeekColumnFlex(hItem, targetFlex, initialColWidth, targetMinWidth);

    const wNameSpan = document.createElement('span');
    wNameSpan.textContent = weekDayNames[idx] || '';
    const wDaySpan = document.createElement('span');
    wDaySpan.className = 'week-header-day';
    wDaySpan.textContent = String(dateObj.getDate());
    hItem.appendChild(wNameSpan);
    hItem.appendChild(wDaySpan);

    hItem.addEventListener('click', () => {
      handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
      updateActiveSelectionDOM(dKey);
    });
    headerBar.appendChild(hItem);

    const colEl = document.createElement('div');
    colEl.className = 'week-col';
    applyWeekColumnFlex(colEl, targetFlex, initialColWidth, targetMinWidth);

    for (let h = 0; h < 24; h++) {
      const slot = document.createElement('div');
      slot.className = 'timeline-hour-slot';
      colEl.appendChild(slot);
    }

    if (isToday) {
      const minutes = now.getHours() * 60 + now.getMinutes();
      const nowLine = document.createElement('div');
      nowLine.className = 'timeline-now-line';
      nowLine.style.top = `${TIMELINE_PAD_TOP + minutes}px`;
      colEl.appendChild(nowLine);
    }

    const crowdedBlocks: HTMLElement[] = [];

    function retractDayCluster() {
      if (ctx.expandedWeekDayKey !== dKey) return;
      clearCurrentExpandedWeekCleanup();
      ctx.expandedWeekDayKey = null;

      applyWeekColumnFlex(colEl, '1 1 0%', BASE_COL_WIDTH, '70px');
      applyWeekColumnFlex(hItem, '1 1 0%', BASE_COL_WIDTH, '70px');

      crowdedBlocks.forEach((block) => {
        block.classList.remove('cluster-expanded', 'is-cluster-hovered');
        block.classList.add('cluster-compressed');
        const colIdx = Number(block.dataset.columnIndex);
        if (colIdx > 0) {
          block.classList.add('is-stacked-behind');
        }
        block.style.left = block.dataset.compLeft!;
        block.style.width = block.dataset.compWidth!;
        block.style.zIndex = block.dataset.compZindex!;
        block.style.filter = block.dataset.compFilter!;
        block.style.boxShadow = block.dataset.compShadow!;
        block.style.transform = 'none';
      });
    }

    function expandDayCluster() {
      if (ctx.expandedWeekDayKey === dKey) return;
      clearCurrentExpandedWeekCleanup();
      ctx.expandedWeekDayKey = dKey;
      ctx.selectedDateKey = dKey;
      updateActiveSelectionDOM(dKey);

      const expFlex = `${Math.max(1, maxCols)} 1 0%`;
      const expMinWidth = `${Math.max(1, maxCols) * 90}px`;
      applyWeekColumnFlex(colEl, expFlex, expandedColWidth, expMinWidth);
      applyWeekColumnFlex(hItem, expFlex, expandedColWidth, expMinWidth);

      crowdedBlocks.forEach((block) => {
        block.classList.remove('cluster-compressed', 'is-stacked-behind', 'is-cluster-hovered');
        block.classList.add('cluster-expanded');
        block.style.left = block.dataset.expLeft!;
        block.style.width = block.dataset.expWidth!;
        block.style.zIndex = '1';
        block.style.filter = 'none';
        block.style.boxShadow = 'none';
        block.style.transform = 'none';
      });

      attachWeekOutsideClickCleanup(crowdedBlocks, retractDayCluster);
    }

    allocated.forEach((item) => {
      const evtRaw = dayEvts.find((x) => x.id === item.id);
      const top = TIMELINE_PAD_TOP + item.startMinute;
      const height = Math.max(22, item.endMinute - item.startMinute);
      const geom = computeWeekBlockGeometry(item, isDayExpanded);

      const catColor = getCategoryColor(evtRaw?.category_id || 'work');
      const sStr = formatMinutesToTime(item.startMinute);
      const eStr = formatMinutesToTime(item.endMinute);

      const slice: EventSlice = {
        slice_id: item.id,
        entity: evtRaw
          ? toTemporalEntity(evtRaw)
          : {
              id: item.id,
              title: item.title,
              start_at: Date.now(),
              end_at: Date.now() + 1800000,
              is_all_day: false,
              status: 'pending',
              color: catColor.border
            },
        phase: 'single',
        is_main: true,
        tense: 'now',
        progress: '1/1',
        geometry: {
          start_ratio: 0,
          duration_ratio: 1,
          lane_index: item.columnIndex,
          lane_total: item.totalColumns,
          time_text: `${sStr} - ${eStr}`
        }
      };

      const evtBlock = renderSliceDOM(slice, { showToggle: false, showPreview: false });
      let blockClasses = 'timeline-event-block blocko-slice';
      if (geom.isClusterCrowded) {
        blockClasses += isDayExpanded ? ' cluster-expanded' : ' cluster-compressed';
        if (geom.curStacked) {
          blockClasses += ' is-stacked-behind';
        }
      }
      evtBlock.className = blockClasses;
      evtBlock.style.top = `${top}px`;
      evtBlock.style.height = `${height}px`;
      evtBlock.style.left = geom.curLeft;
      evtBlock.style.width = geom.curWidth;
      evtBlock.style.zIndex = geom.curZIndex;
      evtBlock.style.filter = geom.curFilter;
      evtBlock.style.boxShadow = geom.curShadow;
      evtBlock.style.borderLeftColor = catColor.border;
      evtBlock.style.backgroundColor = 'var(--card-bg, var(--bg-surface, #ffffff))';
      evtBlock.style.backgroundImage = `linear-gradient(${catColor.bg}, ${catColor.bg})`;
      evtBlock.style.backgroundRepeat = 'no-repeat';
      evtBlock.title = `${item.title} (${sStr} - ${eStr})`;

      const timeEl = evtBlock.querySelector('.part-time') as HTMLElement | null;
      if (timeEl) timeEl.style.display = 'block';

      evtBlock.dataset.compLeft = geom.compLeft;
      evtBlock.dataset.compWidth = geom.compWidth;
      evtBlock.dataset.compZindex = geom.compZIndex;
      evtBlock.dataset.compFilter = geom.compFilter;
      evtBlock.dataset.compShadow = geom.compShadow;
      evtBlock.dataset.expLeft = geom.expLeft;
      evtBlock.dataset.expWidth = geom.expWidth;
      evtBlock.dataset.expZindex = '1';
      evtBlock.dataset.expFilter = 'none';
      evtBlock.dataset.expShadow = 'none';
      evtBlock.dataset.isCrowded = String(geom.isClusterCrowded);
      evtBlock.dataset.columnIndex = String(item.columnIndex);
      evtBlock.dataset.clusterId = item.clusterId || 'cluster_0';

      if (geom.isClusterCrowded) {
        crowdedBlocks.push(evtBlock);
      }

      evtBlock.addEventListener('click', (e) => {
        e.stopPropagation();
        const target = e.target as HTMLElement;
        if (target.closest('[data-action="toggle"]')) {
          if (evtRaw) {
            evtRaw.status = evtRaw.status === 'COMPLETED' ? 'CONFIRMED' : 'COMPLETED';
            saveStoredEvents(ctx.events);
            handlers.onRefreshView();
          }
          return;
        }
        if (target.closest('[data-action="delete"]')) {
          if (evtRaw) {
            ctx.events = ctx.events.filter((x) => x.id !== evtRaw.id);
            saveStoredEvents(ctx.events);
            handlers.onRefreshView();
          }
          return;
        }

        if (geom.isClusterCrowded && ctx.expandedWeekDayKey !== dKey) {
          expandDayCluster();
        } else {
          handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
          updateActiveSelectionDOM(dKey);
          const sliceKey = `event-${item.id}`;
          linearGridTogglePreview(
            ctx,
            { type: 'event', eventId: item.id },
            handlers,
            sliceKey,
            e,
            allowToggle,
            undefined,
            () => {
              if (evtRaw) handlers.onOpenEditModal(evtRaw);
            }
          );
        }
      });

      evtBlock.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        if (evtRaw) handlers.onOpenEditModal(evtRaw);
      });

      colEl.appendChild(evtBlock);
    });

    attachClusterHoverHandlers(crowdedBlocks, colEl);

    if (isDayExpanded && crowdedBlocks.length > 0) {
      attachWeekOutsideClickCleanup(crowdedBlocks, retractDayCluster);
    }

    colEl.addEventListener('click', (e) => {
      if (e.target === colEl || (e.target as HTMLElement).classList.contains('timeline-hour-slot')) {
        if (ctx.expandedWeekDayKey === dKey) {
          retractDayCluster();
        }
      }
    });

    colEl.addEventListener('dblclick', (e) => {
      const rect = colEl.getBoundingClientRect();
      const offsetY = e.clientY - rect.top;
      const minute = Math.max(0, Math.min(1439, Math.floor(offsetY - TIMELINE_PAD_TOP)));
      handlers.onOpenCreateModal(dKey, minute);
    });

    columnsGrid.appendChild(colEl);
  });

  const scrollContainer = document.getElementById('week-timeline-scroll');
  if (scrollContainer) {
    setupWeekScrollSync(scrollContainer, headerBar);
  }
}
