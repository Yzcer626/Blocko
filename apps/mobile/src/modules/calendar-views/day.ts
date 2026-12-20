import {
  layoutOverlappingTimeline,
  ColumnAllocatedItem
} from '@blocko/ui';
import { getLunarDateInfo, getHolidayStatus } from '@blocko/core';
import '../../styles/timeline-allday.css';
import {
  CalendarAppContext,
  getEventsForDay,
  formatMinutesToTime,
  getCategoryColor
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
import { renderRadialDayView } from './radial-timeline';
import { TIMELINE_PAD_TOP, prioritizeTitleCardLayout } from './week-layout';

export function renderDayView(ctx: CalendarAppContext, handlers: MobileViewHandlers) {
  const headerBar = document.getElementById('m-day-header');
  const hoursCol = document.getElementById('m-day-hours-col');
  const colArea = document.getElementById('m-day-column');
  if (!headerBar || !hoursCol || !colArea) return;

  if (isRadialRingSkin(ctx)) {
    hideAllDayStripElement('m-day-allday-strip');
    hoursCol.style.display = 'none';
    renderRadialDayView(ctx, handlers);
    return;
  } else {
    hoursCol.style.display = '';
    colArea.style.display = '';
    colArea.style.flexDirection = '';
    colArea.style.alignItems = '';
    colArea.style.width = '';
    colArea.style.height = '';
    colArea.style.minHeight = '';
    colArea.style.background = '';
    colArea.style.backgroundImage = '';
    colArea.style.padding = '';
  }

  const now = new Date();
  hoursCol.replaceChildren();
  colArea.replaceChildren();
  headerBar.replaceChildren();

  const [y, m, d] = ctx.selectedDateKey.split('-').map(Number);
  const targetDate = new Date(y!, m! - 1, d!);
  const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const lunarInfo = getLunarDateInfo(y!, m!, d!);
  const holiday = getHolidayStatus(y!, m!, d!);

  const hdrRow = document.createElement('div');
  hdrRow.style.cssText = 'display: flex; align-items: center; justify-content: space-between; width: 100%;';
  const hdrLeft = document.createElement('div');
  hdrLeft.style.cssText = 'display: flex; align-items: center;';
  const hdrDate = document.createElement('span');
  hdrDate.style.cssText = 'font-weight: 700; font-size: 12.5px;';
  hdrDate.textContent = `${ctx.selectedDateKey} · ${dayNames[targetDate.getDay()] ?? ''}`;
  hdrLeft.appendChild(hdrDate);
  if (holiday) {
    const holEl = document.createElement('span');
    holEl.className = `m-badge ${holiday.isWork ? 'work' : 'rest'}`;
    holEl.style.cssText = 'position: static; margin-left: 6px; transform: none; display: inline-block;';
    holEl.textContent = `${holiday.name} (${holiday.isWork ? '班' : '休'})`;
    hdrLeft.appendChild(holEl);
  }
  const hdrLunar = document.createElement('span');
  hdrLunar.style.cssText = 'font-size: 9.5px; color: var(--m-sub); font-weight: normal;';
  hdrLunar.textContent = `农历${lunarInfo.lunarMonthChinese}${lunarInfo.lunarDayChinese}${lunarInfo.solarTerm ? ` · ${lunarInfo.solarTerm}` : ''}`;
  hdrRow.appendChild(hdrLeft);
  hdrRow.appendChild(hdrLunar);
  headerBar.appendChild(hdrRow);

  for (let h = 0; h < 24; h++) {
    const hLabel = document.createElement('div');
    hLabel.className = 'm-hour-label';
    hLabel.textContent = `${h}:00`;
    hoursCol.appendChild(hLabel);

    const slot = document.createElement('div');
    slot.className = 'm-hour-slot';
    slot.addEventListener('click', () => {
      handlers.onOpenCreateModal(ctx.selectedDateKey, h * 60);
    });
    colArea.appendChild(slot);
  }

  // 24:00 ending label
  const h24Label = document.createElement('div');
  h24Label.className = 'm-hour-label h24-label';
  h24Label.textContent = '24:00';
  hoursCol.appendChild(h24Label);

  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (ctx.selectedDateKey === todayStr) {
    const minutes = now.getHours() * 60 + now.getMinutes();
    const nowLine = document.createElement('div');
    nowLine.className = 'm-now-line';
    nowLine.style.top = `${TIMELINE_PAD_TOP + (minutes * 48) / 60}px`;
    colArea.appendChild(nowLine);
  }

  const scrollContainer = document.getElementById('m-day-timeline-scroll');
  const dayViewport = document.getElementById('m-day-timeline-viewport');
  const dayEvts = getEventsForDay(ctx.events, ctx.selectedDateKey);
  const partitioned = partitionDayTimelineEvents(targetDate, dayEvts);
  const allocated: ColumnAllocatedItem[] = layoutOverlappingTimeline(partitioned.timed);

  if (partitioned.allDay.length > 0) {
    const allDayStrip = ensureAllDayStripElement(
      'm-day-allday-strip',
      'm-day-allday-strip',
      headerBar,
      dayViewport || scrollContainer
    );
    if (allDayStrip) {
      allDayStrip.replaceChildren();
      allDayStrip.style.display = 'flex';
      allDayStrip.setAttribute('data-has-events', 'true');

      const gutter = document.createElement('div');
      gutter.className = 'm-timeline-allday-gutter';
      gutter.textContent = '全天';
      allDayStrip.appendChild(gutter);

      const listEl = document.createElement('div');
      listEl.className = 'm-day-allday-list';
      listEl.setAttribute('data-date-key', ctx.selectedDateKey);

      partitioned.allDay.forEach((adItem) => {
        const chip = createAllDayChipElement(adItem, ctx.selectedDateKey);
        chip.addEventListener('click', (e) => {
          e.stopPropagation();
          if (document.getElementById('blocko-global-preview-host')) {
            openMobilePreview(ctx, { type: 'event', eventId: adItem.event.id, occurrenceStart: adItem.occurrenceStart }, handlers);
          } else {
            handlers.onOpenEditModal(adItem.event);
          }
        });
        listEl.appendChild(chip);
      });

      allDayStrip.appendChild(listEl);
    }
  } else {
    hideAllDayStripElement('m-day-allday-strip');
  }

  allocated.forEach((item) => {
    const timedMeta = item as ColumnAllocatedItem & Partial<TimelineTimedItem>;
    const evtRaw = timedMeta.event ?? dayEvts.find((x) => x.id === item.id);
    const phase = timedMeta.phase ?? 'single';
    const isMultiDay = Boolean(timedMeta.isMultiDay);

    const top = TIMELINE_PAD_TOP + (item.startMinute * 48) / 60;
    const height = Math.max(18, ((item.endMinute - item.startMinute) * 48) / 60);
    const widthPercent = 100 / item.totalColumns;
    const leftPercent = item.columnIndex * widthPercent;

    const catColor = getCategoryColor(evtRaw?.category_id || 'work');
    const sStr = formatMinutesToTime(item.startMinute);
    const eStr = formatMinutesToTime(item.endMinute);

    const approxColWidth = Math.max(120, colArea.clientWidth || 300);
    const cardWidthPx = Math.max(20, (approxColWidth * widthPercent) / 100);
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
    evtBlock.className = `m-event-b blocko-slice${isMultiDay ? ' is-multiday-slice' : ''}${!showTime ? ' no-time' : ''}`;
    if (isMultiDay) {
      evtBlock.setAttribute('data-multiday-phase', phase);
    }
    evtBlock.setAttribute('data-entity-id', item.id);
    evtBlock.style.top = `${top}px`;
    evtBlock.style.height = `${height}px`;
    evtBlock.style.left = `${leftPercent}%`;
    evtBlock.style.width = `calc(${widthPercent}% - 4px)`;
    evtBlock.style.borderLeftColor = catColor.border;
    evtBlock.style.background = catColor.bg;
    evtBlock.title = `${item.title} (${timeStr}${titleSuffix})`;

    const titleDiv = document.createElement('div');
    titleDiv.className = 'm-evt-title';
    titleDiv.style.webkitLineClamp = String(maxTitleLines);
    titleDiv.style.setProperty('line-clamp', String(maxTitleLines));
    titleDiv.textContent = item.title;
    evtBlock.appendChild(titleDiv);

    if (showTime) {
      evtBlock.appendChild(createTimeTokenElement(timeStr, timeHtml));
    }

    evtBlock.addEventListener('click', (e) => {
      e.stopPropagation();
      if (document.getElementById('blocko-global-preview-host')) {
        openMobilePreview(ctx, { type: 'event', eventId: item.id, occurrenceStart: timedMeta.occurrenceStart }, handlers);
      } else if (evtRaw) {
        handlers.onOpenEditModal(evtRaw);
      }
    });

    colArea.appendChild(evtBlock);
  });

  if (scrollContainer) {
    scrollContainer.scrollTop = TIMELINE_PAD_TOP + (480 * 48) / 60;
  }
}
