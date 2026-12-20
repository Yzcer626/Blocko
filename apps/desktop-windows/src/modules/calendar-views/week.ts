import { layoutOverlappingTimeline, TimelineEventItem, ColumnAllocatedItem, renderSliceDOM } from '@blocko/ui';
import { CalendarAppContext, getEventsForDay, formatMinutesToTime, getCategoryColor, getWeekRange } from '../calendar-state';
import { resolveViewTopology } from '../skin-settings';
import {
  DesktopViewHandlers,
  TIMELINE_PAD_TOP,
  getActiveSkinManifest,
  buildSingleEventSlice,
  getToggleOnReclick
} from './shared';
import { linearGridTogglePreview } from './preview';
import { renderRadialMonthGrid } from './radial';

export function renderWeekView(ctx: CalendarAppContext, handlers: DesktopViewHandlers) {
  const headerBar = document.getElementById('week-header-bar');
  const hoursCol = document.getElementById('week-hours-col');
  const columnsGrid = document.getElementById('week-columns-grid');
  if (!headerBar || !hoursCol || !columnsGrid) return;

  const now = new Date();
  headerBar.replaceChildren();
  hoursCol.replaceChildren();
  columnsGrid.replaceChildren();
  columnsGrid.classList.remove('topology-radial-host', 'topology-free-board-host');

  const manifest = getActiveSkinManifest(ctx);
  const topology = resolveViewTopology(manifest, 'week');
  columnsGrid.setAttribute('data-topology-type', topology);

  if (topology === 'radial_ring') {
    hoursCol.style.display = 'none';
    renderRadialMonthGrid(columnsGrid, ctx, handlers, manifest);
    return;
  }

  hoursCol.style.display = '';
  const cornerSpacer = document.createElement('div');
  cornerSpacer.style.width = '56px';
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
    const isExpanded = ctx.expandedWeekDayKey === dKey;

    const dayEvts = getEventsForDay(ctx.events, dKey);
    const occurrences = new Map(dayEvts.map(e => [`${e.id}:${e.start_timestamp}`, e]));
    const timelineItems: TimelineEventItem[] = Array.from(occurrences, ([id, e]) => {
      const s = new Date(e.start_timestamp);
      const end = new Date(e.end_timestamp);
      const startMin = e.is_all_day ? 0 : s.getHours() * 60 + s.getMinutes();
      let endMin = e.is_all_day ? 1440 : end.getHours() * 60 + end.getMinutes();
      if (endMin <= startMin) endMin = startMin + 30;
      return {
        id,
        title: e.title,
        startMinute: startMin,
        endMinute: Math.min(1440, endMin)
      };
    });

    const allocated: ColumnAllocatedItem[] = layoutOverlappingTimeline(timelineItems);
    const maxCols = allocated.reduce((m, item) => Math.max(m, item.totalColumns), 0);

    const targetFlex = isExpanded ? `${Math.max(1, maxCols)} 1 0%` : '1 1 0%';
    const targetMinWidth = isExpanded ? `${Math.max(1, maxCols) * 90}px` : '70px';

    const hItem = document.createElement('div');
    hItem.className = `week-header-item ${isToday ? 'today' : ''} ${isSelected ? 'selected' : ''}`;
    hItem.setAttribute('data-date-key', dKey);
    hItem.style.flex = targetFlex;
    hItem.style.width = isExpanded ? `${Math.max(1, maxCols) * 110}px` : '90px';
    hItem.style.minWidth = targetMinWidth;
    hItem.style.maxWidth = 'none';

    const wName = document.createElement('span');
    wName.textContent = weekDayNames[idx] || '';
    const wDay = document.createElement('span');
    wDay.className = 'week-header-day';
    wDay.textContent = String(dateObj.getDate());
    hItem.appendChild(wName);
    hItem.appendChild(wDay);

    hItem.addEventListener('click', () => {
      handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
      handlers.onRefreshView();
    });
    headerBar.appendChild(hItem);

    const colEl = document.createElement('div');
    colEl.className = 'week-col';
    colEl.style.flex = targetFlex;
    colEl.style.width = isExpanded ? `${Math.max(1, maxCols) * 110}px` : '90px';
    colEl.style.minWidth = targetMinWidth;
    colEl.style.maxWidth = 'none';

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

    allocated.forEach((item) => {
      const evtRaw = occurrences.get(item.id)!;
      const top = TIMELINE_PAD_TOP + item.startMinute;
      const height = Math.max(20, item.endMinute - item.startMinute);

      const isClusterCrowded = item.totalColumns >= 3;
      const isCompressed = !isExpanded && isClusterCrowded;

      const widthPercent = 100 / item.totalColumns;
      const leftPercent = item.columnIndex * widthPercent;

      const catColor = getCategoryColor(evtRaw.category_id || 'work');
      const sStr = formatMinutesToTime(item.startMinute);
      const eStr = formatMinutesToTime(item.endMinute);

      const slice = buildSingleEventSlice(
        item.id,
        evtRaw.id,
        item.title,
        evtRaw,
        `${sStr} - ${eStr}`,
        item.columnIndex,
        item.totalColumns
      );

      const evtBlock = isCompressed
        ? document.createElement('div')
        : renderSliceDOM(slice, { showToggle: false, showPreview: false });

      evtBlock.className = `timeline-event-block blocko-slice ${isCompressed ? 'compressed' : ''}`;
      evtBlock.setAttribute('data-entity-id', evtRaw.id);
      evtBlock.style.top = `${top}px`;
      evtBlock.style.height = `${height}px`;
      evtBlock.style.left = `${leftPercent}%`;
      evtBlock.style.width = `calc(${widthPercent}% - 2px)`;
      evtBlock.style.borderLeftColor = catColor.border;
      evtBlock.style.background = catColor.bg;
      evtBlock.title = `${item.title} (${sStr} - ${eStr})`;

      const timeEl = evtBlock.querySelector('.part-time') as HTMLElement | null;
      if (timeEl) timeEl.style.display = 'block';

      evtBlock.addEventListener('click', (e) => {
        e.stopPropagation();
        if (isCompressed) {
          ctx.expandedWeekDayKey = dKey;
          ctx.selectedDateKey = dKey;
          handlers.onRefreshView();
        } else {
          linearGridTogglePreview(
            ctx,
            { type: 'event', eventId: evtRaw.id, ...(evtRaw.rrule && { occurrence: evtRaw }) },
            handlers,
            `event-${item.id}`,
            e,
            allowToggle,
            undefined,
            () => {
              handlers.onOpenEditModal(evtRaw);
            }
          );
        }
      });

      colEl.appendChild(evtBlock);
    });

    colEl.addEventListener('click', (e) => {
      if (e.target === colEl || (e.target as HTMLElement).classList.contains('timeline-hour-slot')) {
        if (ctx.expandedWeekDayKey === dKey) {
          ctx.expandedWeekDayKey = null;
          handlers.onRefreshView();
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
}
