import { getLunarDateInfo, getHolidayStatus } from '@blocko/core';
import { CalendarAppContext, getCategoryColor } from '../calendar-state';
import { MobileViewHandlers, partitionDayTimelineEvents } from './shared';
import { openMobilePreview } from './preview';

export function renderAstrolabeAgendaCard(
  cardEl: HTMLElement,
  dateKey: string,
  _dateObj: Date,
  titleSuffix: string,
  ctx: CalendarAppContext,
  handlers: MobileViewHandlers
) {
  try {
    cardEl.replaceChildren();
    const [y, m, d] = dateKey.split('-').map(Number);
    const lunar = getLunarDateInfo(y!, m!, d!);
    const holiday = getHolidayStatus(y!, m!, d!);

    const header = document.createElement('div');
    header.className = 'astrolabe-agenda-header';
    const titleWrap = document.createElement('div');
    titleWrap.className = 'astrolabe-agenda-title';

    const star = document.createElement('span');
    star.style.cssText = 'font-size: 13px; color: var(--accent-soft, #38bdf8);';
    star.textContent = '✦';
    const dateSpan = document.createElement('span');
    dateSpan.textContent = `${m}月${d}日${titleSuffix ? ` · ${titleSuffix}` : ''}`;
    titleWrap.appendChild(star);
    titleWrap.appendChild(dateSpan);

    if (holiday) {
      const holBadge = document.createElement('span');
      holBadge.style.cssText = `font-size: 9.5px; padding: 1px 4px; border-radius: 4px; margin-left: 4px; background: ${holiday.isWork ? 'rgba(244, 63, 94, 0.2)' : 'rgba(52, 211, 153, 0.2)'}; color: ${holiday.isWork ? '#fda4af' : '#6ee7b7'};`;
      holBadge.textContent = holiday.isWork ? '班' : '休';
      titleWrap.appendChild(holBadge);
    }

    const subEl = document.createElement('div');
    subEl.className = 'astrolabe-agenda-sub';
    subEl.textContent = `${lunar.lunarMonthChinese}${lunar.lunarDayChinese} · ${lunar.solarTerm || `${lunar.yearGanZhi}年`}`;

    header.appendChild(titleWrap);
    header.appendChild(subEl);
    cardEl.appendChild(header);

    const { allDay, timed } = partitionDayTimelineEvents(dateKey, ctx.events);
    const evts = [...allDay, ...timed];
    if (evts.length === 0) {
      const emptyEl = document.createElement('div');
      emptyEl.className = 'astrolabe-agenda-empty';
      emptyEl.textContent = '本日无星轨日程';
      cardEl.appendChild(emptyEl);
    } else {
      const listEl = document.createElement('div');
      listEl.className = 'astrolabe-agenda-list';
      evts.forEach(({ event: evt, occurrenceStart }) => {
        const itemEl = document.createElement('div');
        itemEl.className = 'astrolabe-agenda-item';
        const catColor = getCategoryColor(evt.category_id || 'work');
        itemEl.style.borderLeftColor = catColor.border;

        const sD = new Date(occurrenceStart);
        const eD = new Date(occurrenceStart + evt.end_timestamp - evt.start_timestamp);
        const sTime = evt.is_all_day ? '全天' : `${String(sD.getHours()).padStart(2, '0')}:${String(sD.getMinutes()).padStart(2, '0')}`;
        const eTime = evt.is_all_day ? '' : ` - ${String(eD.getHours()).padStart(2, '0')}:${String(eD.getMinutes()).padStart(2, '0')}`;

        const metaWrap = document.createElement('div');
        metaWrap.style.cssText = 'flex: 1; min-width: 0;';
        const evtTitle = document.createElement('div');
        evtTitle.className = 'astrolabe-agenda-item-title';
        evtTitle.textContent = evt.title;
        const evtTime = document.createElement('div');
        evtTime.className = 'astrolabe-agenda-item-time';
        evtTime.textContent = `${sTime}${eTime}`;
        metaWrap.appendChild(evtTitle);
        metaWrap.appendChild(evtTime);

        const iconSpan = document.createElement('span');
        iconSpan.style.cssText = `font-size: 11px; color: ${catColor.border}; margin-left: 8px;`;
        iconSpan.textContent = '✦';

        itemEl.appendChild(metaWrap);
        itemEl.appendChild(iconSpan);
        itemEl.addEventListener('click', (e) => {
          e.stopPropagation();
          if (document.getElementById('blocko-global-preview-host')) {
            openMobilePreview(ctx, { type: 'event', eventId: evt.id, occurrenceStart }, handlers);
          } else {
            handlers.onOpenEditModal(evt);
          }
        });
        listEl.appendChild(itemEl);
      });
      cardEl.appendChild(listEl);
    }

    const addBtn = document.createElement('button');
    addBtn.className = 'astrolabe-agenda-add-btn';
    const plusSpan = document.createElement('span');
    plusSpan.textContent = '+';
    addBtn.appendChild(plusSpan);
    const labelSpan = document.createElement('span');
    labelSpan.textContent = ' 添加当日星轨日程';
    addBtn.appendChild(labelSpan);
    addBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onOpenCreateModal(dateKey, 540);
    });
    cardEl.appendChild(addBtn);
  } catch {
    // Graceful error recovery
  }
}
