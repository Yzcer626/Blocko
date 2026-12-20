import { layoutOverlappingTimeline, TimelineEventItem, ColumnAllocatedItem, renderSliceDOM } from '@blocko/ui';
import { getLunarDateInfo } from '@blocko/core';
import { CalendarAppContext, getEventsForDay, formatMinutesToTime, getCategoryColor } from '../calendar-state';
import { resolveViewTopology } from '../skin-settings';
import {
  DesktopViewHandlers,
  TIMELINE_PAD_TOP,
  getActiveSkinManifest,
  buildSingleEventSlice,
  getToggleOnReclick
} from './shared';
import { linearGridTogglePreview } from './preview';

export function renderDayView(ctx: CalendarAppContext, handlers: DesktopViewHandlers) {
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
  const allowToggle = getToggleOnReclick(manifest, 'day', 'event');

  allocated.forEach((item) => {
    const evtRaw = occurrences.get(item.id)!;
    const top = TIMELINE_PAD_TOP + item.startMinute;
    const height = Math.max(24, item.endMinute - item.startMinute);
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

    const evtBlock = renderSliceDOM(slice, { showToggle: false, showPreview: false });
    evtBlock.className = 'timeline-event-block blocko-slice';
    evtBlock.tabIndex = 0;
    evtBlock.setAttribute('role', 'button');
    evtBlock.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        evtBlock.click();
      }
    });
    evtBlock.style.top = `${top}px`;
    evtBlock.style.height = `${height}px`;
    evtBlock.style.left = `${leftPercent}%`;
    evtBlock.style.width = `calc(${widthPercent}% - 4px)`;
    evtBlock.style.borderLeftColor = catColor.border;
    evtBlock.style.background = catColor.bg;

    const timeEl = evtBlock.querySelector('.part-time') as HTMLElement | null;
    if (timeEl) timeEl.style.display = 'block';

    evtBlock.addEventListener('click', (e) => {
      e.stopPropagation();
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
    });

    evtBlock.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      handlers.onOpenEditModal(evtRaw);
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
