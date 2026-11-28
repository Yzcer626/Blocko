import { layoutOverlappingTimeline, ColumnAllocatedItem, renderSliceDOM } from '@blocko/ui';
import type { EventSlice } from '@blocko/core';
import { getLunarDateInfo } from '@blocko/core';
import { CalendarAppContext, formatMinutesToTime, getCategoryColor, getEventsForDay } from '../calendar-state';
import { saveStoredEvents } from '../event-store';
import { resolveViewTopology } from '../skin-settings';
import { renderFreeBoardDayView } from './freeboard';
import { linearGridTogglePreview } from './preview';
import { renderRadialDayView } from './radial';
import {
  TIMELINE_PAD_TOP,
  ViewRendererHandlers,
  buildTimelineItems,
  getActiveSkinManifest,
  getPreviewSpec,
  getToggleOnReclick,
  toTemporalEntity
} from './shared';

export function renderDayView(ctx: CalendarAppContext, handlers: ViewRendererHandlers) {
  const headerBar = document.getElementById('day-header-bar');
  const hoursCol = document.getElementById('day-hours-col');
  const colArea = document.getElementById('day-column-area');
  if (!headerBar || !hoursCol || !colArea) return;

  const now = new Date();
  headerBar.replaceChildren();
  hoursCol.replaceChildren();
  colArea.replaceChildren();
  colArea.classList.remove('topology-radial-host', 'topology-free-board-host');

  const [y, m, d] = ctx.selectedDateKey.split('-').map(Number);
  const targetDate = new Date(y!, m! - 1, d!);
  const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const lunarInfo = getLunarDateInfo(y!, m!, d!);

  const infoWrap = document.createElement('div');
  infoWrap.className = 'day-header-info';
  const titleSpan = document.createElement('span');
  titleSpan.className = 'day-header-title';
  titleSpan.textContent = `${ctx.selectedDateKey} · ${dayNames[targetDate.getDay()] || ''}`;
  const subSpan = document.createElement('span');
  subSpan.className = 'day-header-sub';
  subSpan.textContent = `农历 ${lunarInfo.lunarMonthChinese}${lunarInfo.lunarDayChinese}${lunarInfo.solarTerm ? ` · ${lunarInfo.solarTerm}` : ''}`;
  infoWrap.appendChild(titleSpan);
  infoWrap.appendChild(subSpan);

  const quickAddBtn = document.createElement('button');
  quickAddBtn.className = 'btn btn-primary';
  quickAddBtn.id = 'btn-day-add-quick';
  quickAddBtn.textContent = '+ 添加日程';
  quickAddBtn.addEventListener('click', () => {
    handlers.onOpenCreateModal(ctx.selectedDateKey);
  });

  headerBar.appendChild(infoWrap);
  headerBar.appendChild(quickAddBtn);

  const manifest = getActiveSkinManifest(ctx);
  const topology = resolveViewTopology(manifest, 'day');
  colArea.setAttribute('data-topology-type', topology);

  if (topology === 'radial_ring') {
    renderRadialDayView(hoursCol, colArea, ctx, handlers, manifest);
    return;
  }
  if (topology === 'free_board') {
    renderFreeBoardDayView(hoursCol, colArea, ctx, handlers, manifest);
    return;
  }

  hoursCol.style.display = '';
  for (let h = 0; h < 24; h++) {
    const hLabel = document.createElement('div');
    hLabel.className = 'timeline-hour-label';
    hLabel.textContent = `${String(h).padStart(2, '0')}:00`;
    hoursCol.appendChild(hLabel);

    const slot = document.createElement('div');
    slot.className = 'timeline-hour-slot';
    colArea.appendChild(slot);
  }

  const h24Label = document.createElement('div');
  h24Label.className = 'timeline-hour-label h24-label';
  h24Label.textContent = '24:00';
  hoursCol.appendChild(h24Label);

  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (ctx.selectedDateKey === todayStr) {
    const minutes = now.getHours() * 60 + now.getMinutes();
    const nowLine = document.createElement('div');
    nowLine.className = 'timeline-now-line';
    nowLine.style.top = `${TIMELINE_PAD_TOP + minutes}px`;
    colArea.appendChild(nowLine);
  }

  const dayEvts = getEventsForDay(ctx.events, ctx.selectedDateKey);
  const allocated: ColumnAllocatedItem[] = layoutOverlappingTimeline(buildTimelineItems(dayEvts));
  const eventPreviewCfg = getPreviewSpec(manifest, 'day', 'event');
  const allowToggle = getToggleOnReclick(manifest, 'day', 'event');

  allocated.forEach((item) => {
    const evtRaw = dayEvts.find((x) => x.id === item.id);
    const top = TIMELINE_PAD_TOP + item.startMinute;
    const height = Math.max(26, item.endMinute - item.startMinute);
    const widthPercent = 100 / item.totalColumns;
    const leftPercent = item.columnIndex * widthPercent;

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
        time_text: `${sStr} - ${eStr}${evtRaw?.notes ? ` · ${evtRaw.notes}` : ''}`
      }
    };

    const evtBlock = renderSliceDOM(slice, {
      showToggle: false,
      showPreview: eventPreviewCfg?.teleport === false
    });
    evtBlock.className = 'timeline-event-block blocko-slice';
    evtBlock.style.top = `${top}px`;
    evtBlock.style.height = `${height}px`;
    evtBlock.style.left = `${leftPercent}%`;
    evtBlock.style.width = `calc(${widthPercent}% - 6px)`;
    evtBlock.style.borderLeftColor = catColor.border;
    evtBlock.style.backgroundColor = 'var(--card-bg, var(--bg-surface, #ffffff))';
    evtBlock.style.backgroundImage = `linear-gradient(${catColor.bg}, ${catColor.bg})`;
    evtBlock.style.backgroundRepeat = 'no-repeat';

    const timeEl = evtBlock.querySelector('.part-time') as HTMLElement | null;
    if (timeEl) timeEl.style.display = 'block';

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
      linearGridTogglePreview(
        ctx,
        { type: 'event', eventId: item.id },
        handlers,
        `event-${item.id}`,
        e,
        allowToggle,
        undefined,
        () => {
          if (evtRaw) handlers.onOpenEditModal(evtRaw);
        }
      );
    });

    evtBlock.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      if (evtRaw) handlers.onOpenEditModal(evtRaw);
    });

    colArea.appendChild(evtBlock);
  });

  colArea.addEventListener('dblclick', (e) => {
    const rect = colArea.getBoundingClientRect();
    const offsetY = e.clientY - rect.top;
    const minute = Math.max(0, Math.min(1439, Math.floor(offsetY - TIMELINE_PAD_TOP)));
    handlers.onOpenCreateModal(ctx.selectedDateKey, minute);
  });

  const scrollContainer = document.getElementById('day-timeline-scroll');
  if (scrollContainer) {
    scrollContainer.scrollTop = TIMELINE_PAD_TOP + 480;
  }
}
