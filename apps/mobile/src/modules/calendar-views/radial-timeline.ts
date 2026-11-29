import { PolarGeometryEngine } from '@blocko/ui';
import { getLunarDateInfo, getHolidayStatus } from '@blocko/core';
import {
  CalendarAppContext,
  getEventsForDay,
  formatMinutesToTime,
  getCategoryColor,
  getWeekRange
} from '../calendar-state';
import { MobileViewHandlers, createSvgElement, partitionDayTimelineEvents } from './shared';
import { createAstrolabeDialBase } from './radial';
import { renderAstrolabeAgendaCard } from './astrolabe-agenda';

export function renderRadialWeekView(
  ctx: CalendarAppContext,
  handlers: MobileViewHandlers
) {
  const headerBar = document.getElementById('m-week-header');
  const columnsGrid = document.getElementById('m-week-columns');
  if (!columnsGrid) return;
  columnsGrid.innerHTML = '';

  const scrollContainer = document.getElementById('m-week-timeline-scroll');
  if (scrollContainer) {
    scrollContainer.scrollTop = 0;
  }

  columnsGrid.style.display = 'flex';
  columnsGrid.style.flexDirection = 'column';
  columnsGrid.style.alignItems = 'center';
  columnsGrid.style.width = '100%';
  columnsGrid.style.height = 'auto';
  columnsGrid.style.minHeight = '100%';
  columnsGrid.style.background = 'transparent';
  columnsGrid.style.backgroundImage = 'none';
  columnsGrid.style.padding = '0 12px 60px';

  const [startD, endD] = getWeekRange(ctx.currentYear, ctx.currentMonth, ctx.currentDay);

  if (headerBar) {
    headerBar.innerHTML = `
      <div style="display: flex; align-items: center; justify-content: space-between; width: 100%; padding: 4px 12px;">
        <span style="font-weight: 700; font-size: 13px; color: #818cf8;">七曜星轨 · 周罗盘</span>
        <span style="font-size: 11px; color: #94a3b8;">${startD.getMonth() + 1}/${startD.getDate()} - ${endD.getMonth() + 1}/${endD.getDate()}</span>
      </div>
    `;
  }

  const { container, svg, hub, cx, cy, radius, innerRadius } = createAstrolabeDialBase(columnsGrid, {
    dialClass: 'astrolabe-week-dial',
    radiusRatio: 0.38,
    innerRadiusRatio: 0.22,
    outerStroke: 'rgba(129, 140, 248, 0.3)',
    outerDasharray: '4 4',
    innerStroke: 'rgba(56, 189, 248, 0.25)'
  });

  const sevenDaysNames = [
    { name: '周一', yao: '月曜' },
    { name: '周二', yao: '火曜' },
    { name: '周三', yao: '水曜' },
    { name: '周四', yao: '木曜' },
    { name: '周五', yao: '金曜' },
    { name: '周六', yao: '土曜' },
    { name: '周日', yao: '日曜' }
  ];

  const weekDates: Date[] = [];
  const baseDate = new Date(startD);
  for (let i = 0; i < 7; i++) {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + i);
    weekDates.push(d);
  }

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  for (let i = 0; i < 7; i++) {
    const angle = PolarGeometryEngine.dayOfWeekToAngle(i);
    const p1 = PolarGeometryEngine.polarToCartesian(cx, cy, innerRadius, angle);
    const p2 = PolarGeometryEngine.polarToCartesian(cx, cy, radius + 15, angle);

    const ray = createSvgElement('line');
    ray.setAttribute('x1', String(p1.x));
    ray.setAttribute('y1', String(p1.y));
    ray.setAttribute('x2', String(p2.x));
    ray.setAttribute('y2', String(p2.y));
    ray.setAttribute('stroke', 'rgba(129, 140, 248, 0.2)');
    ray.setAttribute('stroke-width', '1');
    ray.setAttribute('stroke-dasharray', '2 3');
    svg.appendChild(ray);

    const curD = weekDates[i]!;
    const dKey = `${curD.getFullYear()}-${String(curD.getMonth() + 1).padStart(2, '0')}-${String(curD.getDate()).padStart(2, '0')}`;
    const dayEvts = getEventsForDay(ctx.events, dKey);

    if (dayEvts.length > 0) {
      const stepHalf = (360 / 14) * 0.7;
      const arcD = PolarGeometryEngine.describeArc(cx, cy, radius * 0.75, angle - stepHalf, angle + stepHalf);
      const arcPath = createSvgElement('path');
      arcPath.setAttribute('d', arcD);
      arcPath.setAttribute('stroke', 'rgba(56, 189, 248, 0.65)');
      arcPath.setAttribute('stroke-width', '4');
      arcPath.setAttribute('stroke-linecap', 'round');
      arcPath.setAttribute('fill', 'none');
      svg.appendChild(arcPath);
    }
  }

  container.appendChild(svg);

  // Determine active selected day within week
  let activeIndex = weekDates.findIndex(
    (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` === ctx.selectedDateKey
  );
  if (activeIndex === -1) {
    activeIndex = weekDates.findIndex(
      (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` === todayStr
    );
    if (activeIndex === -1) activeIndex = 0;
  }

  const selDateObj = weekDates[activeIndex]!;
  const selDateKey = `${selDateObj.getFullYear()}-${String(selDateObj.getMonth() + 1).padStart(2, '0')}-${String(selDateObj.getDate()).padStart(2, '0')}`;

  hub.innerHTML = `
    <div class="astrolabe-center-title">七曜罗盘</div>
    <div class="astrolabe-center-sub">${selDateObj.getMonth() + 1}月${selDateObj.getDate()}日 · ${sevenDaysNames[activeIndex]?.yao}</div>
  `;
  container.appendChild(hub);

  const agendaCard = document.createElement('div');
  agendaCard.className = 'astrolabe-agenda-card';

  for (let i = 0; i < 7; i++) {
    const angle = PolarGeometryEngine.dayOfWeekToAngle(i);
    const pos = PolarGeometryEngine.polarToCartesian(cx, cy, radius, angle);
    const curD = weekDates[i]!;
    const dKey = `${curD.getFullYear()}-${String(curD.getMonth() + 1).padStart(2, '0')}-${String(curD.getDate()).padStart(2, '0')}`;
    const isToday = dKey === todayStr;
    const isSelected = i === activeIndex;
    const dayEvts = getEventsForDay(ctx.events, dKey);

    const node = document.createElement('div');
    node.className = `astrolabe-node ${isToday ? 'is-today' : ''} ${isSelected ? 'selected' : ''}`;
    node.style.width = '38px';
    node.style.height = '38px';
    node.style.left = `${pos.x}px`;
    node.style.top = `${pos.y}px`;
    node.style.transform = 'translate(-50%, -50%)';

    node.innerHTML = `
      <span class="astrolabe-node-day">${curD.getDate()}</span>
      <span class="astrolabe-node-lunar">${sevenDaysNames[i]?.yao || ''}</span>
      ${dayEvts.length > 0 ? '<span class="astrolabe-node-dot"></span>' : ''}
    `;

    node.addEventListener('click', (e) => {
      e.stopPropagation();
      container.querySelectorAll('.astrolabe-node').forEach((n) => n.classList.remove('selected'));
      node.classList.add('selected');
      hub.innerHTML = `
        <div class="astrolabe-center-title">七曜罗盘</div>
        <div class="astrolabe-center-sub">${curD.getMonth() + 1}月${curD.getDate()}日 · ${sevenDaysNames[i]?.yao}</div>
      `;
      handlers.onSelectDate(dKey, curD.getFullYear(), curD.getMonth() + 1, curD.getDate());
      renderAstrolabeAgendaCard(agendaCard, dKey, curD, sevenDaysNames[i]?.yao || '', ctx, handlers);
    });

    container.appendChild(node);
  }

  columnsGrid.appendChild(container);

  renderAstrolabeAgendaCard(agendaCard, selDateKey, selDateObj, sevenDaysNames[activeIndex]?.yao || '', ctx, handlers);
  columnsGrid.appendChild(agendaCard);
}

export function renderRadialDayView(
  ctx: CalendarAppContext,
  handlers: MobileViewHandlers
) {
  const headerBar = document.getElementById('m-day-header');
  const colArea = document.getElementById('m-day-column');
  if (!colArea) return;
  colArea.innerHTML = '';

  const scrollContainer = document.getElementById('m-day-timeline-scroll');
  if (scrollContainer) {
    scrollContainer.scrollTop = 0;
  }

  colArea.style.display = 'flex';
  colArea.style.flexDirection = 'column';
  colArea.style.alignItems = 'center';
  colArea.style.width = '100%';
  colArea.style.height = 'auto';
  colArea.style.minHeight = '100%';
  colArea.style.background = 'transparent';
  colArea.style.backgroundImage = 'none';
  colArea.style.padding = '0 12px 60px';

  const [y, m, d] = ctx.selectedDateKey.split('-').map(Number);
  const targetDate = new Date(y!, m! - 1, d!);
  const dayNames = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const lunarInfo = getLunarDateInfo(y!, m!, d!);
  const holiday = getHolidayStatus(y!, m!, d!);

  let holidayBadge = '';
  if (holiday) {
    holidayBadge = `<span class="m-badge ${holiday.isWork ? 'work' : 'rest'}" style="position: static; margin-left: 6px; transform: none; display: inline-block;">${holiday.name} (${holiday.isWork ? '班' : '休'})</span>`;
  }

  if (headerBar) {
    headerBar.innerHTML = `
      <div style="display: flex; align-items: center; justify-content: space-between; width: 100%;">
        <div style="display: flex; align-items: center;">
          <span style="font-weight: 700; font-size: 12.5px; color: #818cf8;">${ctx.selectedDateKey} · ${dayNames[targetDate.getDay()]}</span>
          ${holidayBadge}
        </div>
        <span style="font-size: 9.5px; color: var(--m-sub); font-weight: normal;">恒星时 24辰星盘 · ${lunarInfo.solarTerm || lunarInfo.lunarDayChinese}</span>
      </div>
    `;
  }

  const { container, svg, hub, size, cx, cy, radius: dialRadius } = createAstrolabeDialBase(colArea, {
    dialClass: 'astrolabe-day-dial',
    radiusRatio: 0.42,
    innerRadiusRatio: 0.18,
    outerStroke: 'rgba(129, 140, 248, 0.35)',
    hubScale: 1.8
  });
  const eventArcRadius = size * 0.28;

  // Day & Night Shaded Celestial Arcs
  // 昼弧: 06:00 (90°) ~ 18:00 (270°) 为白昼微光弧 (晨昼自右向底向左)
  const dayArcD = PolarGeometryEngine.describeArc(cx, cy, dialRadius, 90, 270);
  const dayArc = createSvgElement('path');
  dayArc.setAttribute('d', dayArcD);
  dayArc.setAttribute('stroke', 'rgba(56, 189, 248, 0.28)');
  dayArc.setAttribute('stroke-width', '8');
  dayArc.setAttribute('fill', 'none');
  svg.appendChild(dayArc);

  // 夜弧: 18:00 (270°) ~ 06:00 (90°) 为墨夜星空弧 (子夜0点在正上方)
  const nightArcD = PolarGeometryEngine.describeArc(cx, cy, dialRadius, 270, 90);
  const nightArc = createSvgElement('path');
  nightArc.setAttribute('d', nightArcD);
  nightArc.setAttribute('stroke', 'rgba(99, 102, 241, 0.22)');
  nightArc.setAttribute('stroke-width', '8');
  nightArc.setAttribute('fill', 'none');
  svg.appendChild(nightArc);

  // Event Orbital Arcs
  const dayEvts = getEventsForDay(ctx.events, ctx.selectedDateKey);
  const partitioned = partitionDayTimelineEvents(targetDate, dayEvts);
  let arcIdx = 0;

  partitioned.allDay.forEach((item) => {
    const rOffset = eventArcRadius + (arcIdx % 3) * 12;
    arcIdx++;
    const arcD = PolarGeometryEngine.describeArc(cx, cy, rOffset, 0, 360);
    const catColor = getCategoryColor(item.event.category_id || 'work');

    const arcEl = createSvgElement('path');
    arcEl.setAttribute('class', 'astrolabe-event-arc astrolabe-allday-arc');
    arcEl.setAttribute('d', arcD);
    arcEl.setAttribute('stroke', catColor.border);
    arcEl.setAttribute('stroke-width', '5');
    arcEl.style.pointerEvents = 'auto';

    const arcTitle = createSvgElement('title');
    arcTitle.textContent = `${item.title} (${item.isSpanBanner ? '跨天' : '全天'})`;
    arcEl.appendChild(arcTitle);

    arcEl.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onOpenEditModal(item.event);
    });

    svg.appendChild(arcEl);
  });

  partitioned.timed.forEach((item) => {
    const startAngle = PolarGeometryEngine.minuteToDayAngle(item.startMinute);
    const endAngle = item.endMinute >= 1440 ? 360 : PolarGeometryEngine.minuteToDayAngle(item.endMinute);

    const rOffset = eventArcRadius + (arcIdx % 3) * 12;
    arcIdx++;
    const arcD = PolarGeometryEngine.describeArc(cx, cy, rOffset, startAngle, endAngle);
    const catColor = getCategoryColor(item.event.category_id || 'work');

    const arcEl = createSvgElement('path');
    arcEl.setAttribute('class', 'astrolabe-event-arc');
    arcEl.setAttribute('d', arcD);
    arcEl.setAttribute('stroke', catColor.border);
    arcEl.setAttribute('stroke-width', '6');
    arcEl.style.pointerEvents = 'auto';

    const arcTitle = createSvgElement('title');
    arcTitle.textContent = `${item.title} (${formatMinutesToTime(item.startMinute)} - ${formatMinutesToTime(item.endMinute)})`;
    arcEl.appendChild(arcTitle);

    arcEl.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onOpenEditModal(item.event);
    });

    svg.appendChild(arcEl);
  });

  container.appendChild(svg);

  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const isToday = ctx.selectedDateKey === todayStr;

  hub.innerHTML = `
    <div class="astrolabe-center-title">${m}月${d}日</div>
    <div class="astrolabe-center-sub">${partitioned.allDay.length + partitioned.timed.length} 项日程</div>
  `;

  hub.addEventListener('click', () => {
    handlers.onOpenCreateModal(ctx.selectedDateKey);
  });

  container.appendChild(hub);

  // 24 Hour Ticks/Nodes
  const majorHours = [0, 6, 12, 18];
  const hourLabels: Record<number, string> = {
    0: '0:00 (子)',
    6: '6:00 (卯)',
    12: '12:00 (午)',
    18: '18:00 (酉)'
  };

  for (let h = 0; h < 24; h++) {
    const angle = PolarGeometryEngine.minuteToDayAngle(h * 60);
    const isMajor = majorHours.includes(h);
    const nodePos = PolarGeometryEngine.polarToCartesian(cx, cy, dialRadius, angle);

    const hourTick = document.createElement('div');
    hourTick.className = `astrolabe-node ${isMajor ? 'selected' : ''}`;
    const tickSize = isMajor ? 26 : 18;
    hourTick.style.width = `${tickSize}px`;
    hourTick.style.height = `${tickSize}px`;
    hourTick.style.left = `${nodePos.x}px`;
    hourTick.style.top = `${nodePos.y}px`;
    hourTick.style.transform = 'translate(-50%, -50%)';

    hourTick.innerHTML = `
      <span class="astrolabe-node-day" style="font-size: ${isMajor ? '11px' : '9px'};">${isMajor ? h : ''}</span>
    `;
    hourTick.title = hourLabels[h] || `${h}:00`;

    hourTick.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onOpenCreateModal(ctx.selectedDateKey, h * 60);
    });

    container.appendChild(hourTick);
  }

  if (isToday) {
    const currentMin = now.getHours() * 60 + now.getMinutes();
    const pointerAngle = PolarGeometryEngine.minuteToDayAngle(currentMin);
    const pointer = document.createElement('div');
    pointer.className = 'astrolabe-ray-pointer';
    pointer.style.width = `${dialRadius}px`;
    pointer.style.transform = `rotate(${pointerAngle - 90}deg)`;
    container.appendChild(pointer);
  }

  colArea.appendChild(container);

  const agendaCard = document.createElement('div');
  agendaCard.className = 'astrolabe-agenda-card';
  renderAstrolabeAgendaCard(agendaCard, ctx.selectedDateKey, targetDate, dayNames[targetDate.getDay()] ?? '', ctx, handlers);
  colArea.appendChild(agendaCard);
}
