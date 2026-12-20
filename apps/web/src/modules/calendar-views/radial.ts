import { PolarGeometryEngine } from '@blocko/ui';
import type { SkinManifest } from '@blocko/core';
import { getLunarDateInfo } from '@blocko/core';
import { CalendarAppContext, eventPreview, getCategoryColor, getEventsForDay, getWeekRange } from '../calendar-state';
import { mountTopologyCanvasHost, syncWeekdaysBarVisibility } from './freeboard';
import { linearGridJumpView, linearGridTogglePreview } from './preview';
import {
  ViewRendererHandlers,
  createSvgElement,
  getNavigationJumpTarget,
  getToggleOnReclick,
  updateActiveSelectionDOM
} from './shared';

interface RadialDialParts {
  dial: HTMLDivElement;
  svg: SVGSVGElement;
  hubSub: HTMLDivElement | null;
  cx: number;
  cy: number;
}

function computeRadialDialSize(
  host: HTMLElement,
  minSize: number,
  maxSize: number,
  fallbackWidth: number
): number {
  const availW = (host.clientWidth || fallbackWidth) - 48;
  const availH = host.clientHeight > 0 ? host.clientHeight - 36 : maxSize;
  const fitted = Math.min(availW, availH);
  return Math.round(Math.min(Math.max(minSize, fitted), maxSize));
}

function stopPointerPan(el: HTMLElement) {
  el.addEventListener('pointerdown', (ev) => {
    ev.stopPropagation();
  });
}

function createRadialDial(
  size: number,
  radius: number,
  innerRadius: number,
  titleText: string,
  subText?: string,
  options?: { dashedOuter?: boolean; innerRingRadius?: number }
): RadialDialParts {
  const cx = size / 2;
  const cy = size / 2;

  const dial = document.createElement('div');
  dial.className = 'astrolabe-dial-container astrolabe-web-dial';
  dial.style.width = `${size}px`;
  dial.style.height = `${size}px`;

  const svg = createSvgElement<SVGSVGElement>('svg');
  svg.setAttribute('class', 'astrolabe-celestial-canvas');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);

  const outerRing = createSvgElement('circle');
  outerRing.setAttribute('cx', String(cx));
  outerRing.setAttribute('cy', String(cy));
  outerRing.setAttribute('r', String(radius));
  outerRing.setAttribute('fill', 'none');
  outerRing.setAttribute('stroke', 'var(--accent, #818cf8)');
  outerRing.setAttribute('stroke-opacity', '0.35');
  outerRing.setAttribute('stroke-width', '1.5');
  if (options?.dashedOuter) {
    outerRing.setAttribute('stroke-dasharray', '4 4');
  }
  svg.appendChild(outerRing);

  if (options?.innerRingRadius) {
    const innerRing = createSvgElement('circle');
    innerRing.setAttribute('cx', String(cx));
    innerRing.setAttribute('cy', String(cy));
    innerRing.setAttribute('r', String(options.innerRingRadius));
    innerRing.setAttribute('fill', 'none');
    innerRing.setAttribute('stroke', 'var(--accent-soft, #38bdf8)');
    innerRing.setAttribute('stroke-opacity', '0.28');
    innerRing.setAttribute('stroke-width', '1');
    svg.appendChild(innerRing);
  }

  dial.appendChild(svg);

  const hub = document.createElement('div');
  hub.className = 'astrolabe-center-hub';
  hub.style.width = `${innerRadius * 1.55}px`;
  hub.style.height = `${innerRadius * 1.55}px`;
  hub.style.left = `${cx}px`;
  hub.style.top = `${cy}px`;

  const hubTitle = document.createElement('div');
  hubTitle.className = 'astrolabe-center-title';
  hubTitle.textContent = titleText;
  hub.appendChild(hubTitle);

  let hubSub: HTMLDivElement | null = null;
  if (subText !== undefined) {
    hubSub = document.createElement('div');
    hubSub.className = 'astrolabe-center-sub';
    hubSub.textContent = subText;
    hub.appendChild(hubSub);
  }

  dial.appendChild(hub);
  return { dial, svg, hubSub, cx, cy };
}

export function renderRadialMonthGrid(
  grid: HTMLElement,
  ctx: CalendarAppContext,
  handlers: ViewRendererHandlers,
  manifest: SkinManifest
) {
  grid.classList.add('topology-radial-host');
  grid.setAttribute('data-topology-type', 'radial_ring');
  syncWeekdaysBarVisibility('radial_ring');

  const session = mountTopologyCanvasHost(grid, {
    viewId: 'month',
    manifest,
    topology: 'radial_ring',
    enableHistoryControls: false
  });

  const size = computeRadialDialSize(grid, 420, 560, 620);
  const radius = size * 0.41;
  const innerRadius = size * 0.21;

  const totalDays = new Date(ctx.currentYear, ctx.currentMonth, 0).getDate();
  const [selY, selM, selD] = ctx.selectedDateKey.split('-').map(Number);
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const activeDay = selY === ctx.currentYear && selM === ctx.currentMonth && selD ? selD : 1;
  const initialLunar = getLunarDateInfo(ctx.currentYear, ctx.currentMonth, activeDay);

  const { dial, svg, hubSub, cx, cy } = createRadialDial(
    size,
    radius,
    innerRadius,
    `${ctx.currentYear} · ${ctx.currentMonth}月`,
    `${activeDay}日 · ${initialLunar.lunarDayChinese}`,
    { dashedOuter: true, innerRingRadius: innerRadius }
  );

  const allowToggle = getToggleOnReclick(manifest, 'month', 'day');
  const agenda = document.createElement('aside');
  agenda.className = 'radial-month-agenda';
  agenda.setAttribute('aria-live', 'polite');
  function showAgenda(day: number, events: CalendarAppContext['events']) {
    agenda.replaceChildren();
    const heading = document.createElement('strong');
    heading.textContent = `${ctx.currentMonth}月${day}日 · ${events.length} 项日程`;
    agenda.appendChild(heading);
    for (const event of events) {
      const entry = document.createElement('p');
      const start = new Date(event.start_timestamp);
      const time = event.is_all_day ? '全天' : start.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
      entry.textContent = `${time}　${event.title}`;
      agenda.appendChild(entry);
    }
  }

  for (let day = 1; day <= totalDays; day++) {
    const angle = PolarGeometryEngine.monthDayToAngle(day, totalDays);
    const pos = PolarGeometryEngine.polarToCartesian(cx, cy, radius, angle);
    const dateKey = `${ctx.currentYear}-${String(ctx.currentMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dayEvts = getEventsForDay(ctx.events, dateKey);
    if (day === activeDay) showAgenda(day, dayEvts);
    const isToday = dateKey === todayStr;
    const isSelected = dateKey === ctx.selectedDateKey;

    if (dayEvts.length > 0) {
      const arcSpan = Math.min(10, (360 / totalDays) * 0.75);
      const arc = createSvgElement('path');
      arc.setAttribute('d', PolarGeometryEngine.describeArc(cx, cy, radius - 22, angle - arcSpan / 2, angle + arcSpan / 2));
      arc.setAttribute('stroke', 'var(--accent, #38bdf8)');
      arc.setAttribute('stroke-width', String(Math.min(7, 2 + dayEvts.length * 1.5)));
      arc.setAttribute('stroke-linecap', 'round');
      arc.setAttribute('fill', 'none');
      svg.appendChild(arc);
    }

    const node = document.createElement('button');
    node.className = `astrolabe-node blocko-slot ${isToday ? 'is-today today' : ''} ${isSelected ? 'selected' : ''}`;
    node.setAttribute('data-slot-id', dateKey);
    node.style.left = `${pos.x}px`;
    node.style.top = `${pos.y}px`;
    stopPointerPan(node);

    const dayLabel = document.createElement('span');
    dayLabel.className = 'astrolabe-node-day cell-day';
    dayLabel.textContent = String(day);
    node.appendChild(dayLabel);

    if (dayEvts.length > 0) {
      const count = document.createElement('span');
      count.className = 'astrolabe-node-count';
      count.textContent = String(dayEvts.length);
      node.appendChild(count);
      node.title = `${dayEvts.length} 项 · ${dayEvts[0]!.title}`;
    }
    node.setAttribute('aria-label', `${ctx.currentMonth}月${day}日，${dayEvts.length} 项日程`);

    node.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onSelectDate(dateKey, ctx.currentYear, ctx.currentMonth, day);
      updateActiveSelectionDOM(dateKey);
      showAgenda(day, dayEvts);
      if (hubSub) {
        hubSub.textContent = `${day}日 · ${getLunarDateInfo(ctx.currentYear, ctx.currentMonth, day).lunarDayChinese}`;
      }

      linearGridTogglePreview(
        ctx,
        { type: 'day', dateKey },
        handlers,
        `day-${dateKey}`,
        e,
        allowToggle,
        () => handlers.onSelectDate(dateKey, ctx.currentYear, ctx.currentMonth, day),
        () => {
          const targetView = getNavigationJumpTarget(manifest, 'month', 'day');
          if (!targetView) return;
          ctx.selectedDateKey = dateKey;
          ctx.currentDay = day;
          linearGridJumpView(ctx, targetView, handlers);
        }
      );
    });

    dial.appendChild(node);
  }

  session.host.getWorld().appendChild(dial);
  grid.appendChild(agenda);
}

export function renderRadialWeekView(
  headerBar: HTMLElement,
  hoursCol: HTMLElement,
  columnsGrid: HTMLElement,
  ctx: CalendarAppContext,
  handlers: ViewRendererHandlers,
  manifest: SkinManifest
) {
  hoursCol.style.display = 'none';
  columnsGrid.classList.add('topology-radial-host');
  columnsGrid.setAttribute('data-topology-type', 'radial_ring');

  const session = mountTopologyCanvasHost(columnsGrid, {
    viewId: 'week',
    manifest,
    topology: 'radial_ring',
    enableHistoryControls: false
  });

  const [startD, endD] = getWeekRange(ctx.currentYear, ctx.currentMonth, ctx.currentDay);
  const weekDays: Date[] = [];
  for (let i = 0; i < 7; i++) {
    weekDays.push(new Date(startD.getTime() + i * 86400000));
  }

  const hdrInfo = document.createElement('div');
  hdrInfo.className = 'week-radial-header';
  hdrInfo.textContent = `星轨周环 · ${startD.getMonth() + 1}/${startD.getDate()} - ${endD.getMonth() + 1}/${endD.getDate()}`;
  headerBar.appendChild(hdrInfo);

  const size = computeRadialDialSize(columnsGrid, 400, 520, 560);
  const radius = size * 0.39;
  const innerRadius = size * 0.21;
  const { dial, svg, cx, cy } = createRadialDial(size, radius, innerRadius, '七曜周环');

  const dayNames = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
  const allowToggle = getToggleOnReclick(manifest, 'week', 'day');

  weekDays.forEach((dateObj, idx) => {
    const dKey = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
    const angle = PolarGeometryEngine.dayOfWeekToAngle(idx);
    const pos = PolarGeometryEngine.polarToCartesian(cx, cy, radius, angle);
    const dayEvts = getEventsForDay(ctx.events, dKey);

    if (dayEvts.length > 0) {
      const arc = createSvgElement('path');
      arc.setAttribute('d', PolarGeometryEngine.describeArc(cx, cy, radius - 26, angle - 16, angle + 16));
      arc.setAttribute('stroke', 'var(--accent, #38bdf8)');
      arc.setAttribute('stroke-width', '4');
      arc.setAttribute('fill', 'none');
      svg.appendChild(arc);
    }

    const node = document.createElement('div');
    node.className = `astrolabe-node astrolabe-node-lg blocko-slot ${dKey === ctx.selectedDateKey ? 'selected' : ''}`;
    node.setAttribute('data-slot-id', dKey);
    node.style.left = `${pos.x}px`;
    node.style.top = `${pos.y}px`;
    stopPointerPan(node);

    const label = document.createElement('span');
    label.className = 'astrolabe-node-day';
    label.textContent = `${dateObj.getDate()} ${dayNames[idx]}`;
    node.appendChild(label);

    node.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onSelectDate(dKey, dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
      linearGridTogglePreview(
        ctx,
        { type: 'day', dateKey: dKey },
        handlers,
        `day-${dKey}`,
        e,
        allowToggle,
        undefined,
        () => {
          const targetView = getNavigationJumpTarget(manifest, 'week', 'day');
          if (!targetView) return;
          ctx.selectedDateKey = dKey;
          ctx.currentYear = dateObj.getFullYear();
          ctx.currentMonth = dateObj.getMonth() + 1;
          ctx.currentDay = dateObj.getDate();
          linearGridJumpView(ctx, targetView, handlers);
        }
      );
    });

    dial.appendChild(node);
  });

  session.host.getWorld().appendChild(dial);
}

export function renderRadialDayView(
  hoursCol: HTMLElement,
  colArea: HTMLElement,
  ctx: CalendarAppContext,
  handlers: ViewRendererHandlers,
  manifest: SkinManifest
) {
  hoursCol.style.display = 'none';
  colArea.classList.add('topology-radial-host');
  colArea.setAttribute('data-topology-type', 'radial_ring');

  const session = mountTopologyCanvasHost(colArea, {
    viewId: 'day',
    manifest,
    topology: 'radial_ring',
    enableHistoryControls: false
  });

  const size = computeRadialDialSize(colArea, 400, 520, 560);
  const radius = size * 0.4;
  const innerRadius = size * 0.2;
  const { dial, svg, cx, cy } = createRadialDial(size, radius, innerRadius, ctx.selectedDateKey);

  const allowToggle = getToggleOnReclick(manifest, 'day', 'event');
  const dayEvts = getEventsForDay(ctx.events, ctx.selectedDateKey);

  dayEvts.forEach((evt, idx) => {
    const s = new Date(evt.start_timestamp);
    const e = new Date(evt.end_timestamp);
    const startMin = evt.is_all_day ? 0 : s.getHours() * 60 + s.getMinutes();
    const endMin = evt.is_all_day ? 1440 : Math.max(startMin + 30, e.getHours() * 60 + e.getMinutes());
    const a1 = PolarGeometryEngine.minuteToDayAngle(startMin);
    const a2 = PolarGeometryEngine.minuteToDayAngle(endMin);
    const catColor = getCategoryColor(evt.category_id || 'work');

    const arc = createSvgElement('path');
    arc.setAttribute('d', PolarGeometryEngine.describeArc(cx, cy, radius - 14 - (idx % 3) * 14, a1, a2));
    arc.setAttribute('stroke', catColor.border);
    arc.setAttribute('stroke-width', '8');
    arc.setAttribute('stroke-linecap', 'round');
    arc.setAttribute('fill', 'none');
    svg.appendChild(arc);

    const midPos = PolarGeometryEngine.polarToCartesian(cx, cy, radius - 14 - (idx % 3) * 14, (a1 + a2) / 2);
    const sliceDot = document.createElement('button');
    sliceDot.className = 'astrolabe-node astrolabe-event-chip blocko-slice';
    sliceDot.setAttribute('data-entity-id', evt.id);
    sliceDot.style.left = `${midPos.x}px`;
    sliceDot.style.top = `${midPos.y}px`;
    sliceDot.textContent = evt.title.slice(0, 6);
    stopPointerPan(sliceDot);
    sliceDot.addEventListener('click', (ev) => {
      ev.stopPropagation();
      linearGridTogglePreview(ctx, eventPreview(evt), handlers, `event-${evt.id}`, ev, allowToggle, undefined, () => {
        handlers.onOpenEditModal(evt);
      });
    });
    dial.appendChild(sliceDot);
  });

  for (let h = 0; h < 24; h += 3) {
    const ang = PolarGeometryEngine.minuteToDayAngle(h * 60);
    const pos = PolarGeometryEngine.polarToCartesian(cx, cy, radius + 18, ang);
    const tick = document.createElement('button');
    tick.className = 'astrolabe-node astrolabe-hour-tick';
    tick.style.left = `${pos.x}px`;
    tick.style.top = `${pos.y}px`;
    tick.textContent = `${h}`;
    stopPointerPan(tick);
    tick.addEventListener('click', (ev) => {
      ev.stopPropagation();
      handlers.onOpenCreateModal(ctx.selectedDateKey, h * 60);
    });
    dial.appendChild(tick);
  }

  session.host.getWorld().appendChild(dial);
}

export function renderRadialYearView(
  container: HTMLElement,
  ctx: CalendarAppContext,
  handlers: ViewRendererHandlers,
  manifest: SkinManifest
) {
  container.classList.add('topology-radial-host');
  container.setAttribute('data-topology-type', 'radial_ring');

  const session = mountTopologyCanvasHost(container, {
    viewId: 'year',
    manifest,
    topology: 'radial_ring',
    enableHistoryControls: false
  });

  const size = computeRadialDialSize(container, 420, 540, 580);
  const radius = size * 0.4;
  const innerRadius = size * 0.21;
  const lunar = getLunarDateInfo(ctx.currentYear, 1, 1);

  const { dial, cx, cy } = createRadialDial(
    size,
    radius,
    innerRadius,
    `${ctx.currentYear}年`,
    `${lunar.yearGanZhi}${lunar.yearShengXiao}`
  );

  const allowToggle = getToggleOnReclick(manifest, 'year', 'month');
  const monthNodes: HTMLElement[] = [];

  for (let m = 1; m <= 12; m++) {
    const angle = PolarGeometryEngine.monthToYearAngle(m);
    const pos = PolarGeometryEngine.polarToCartesian(cx, cy, radius, angle);
    const node = document.createElement('div');
    const isSelected = ctx.activePreview?.type === 'month' && ctx.activePreview.month === m;
    node.className = `astrolabe-node astrolabe-year-node blocko-month-cluster ${isSelected ? 'selected' : ''}`.trim();
    node.setAttribute('data-month', String(m));
    node.setAttribute('data-month-id', `${ctx.currentYear}-${String(m).padStart(2, '0')}`);
    node.style.left = `${pos.x}px`;
    node.style.top = `${pos.y}px`;
    node.textContent = `${m}月`;
    stopPointerPan(node);

    node.addEventListener('click', (e) => {
      e.stopPropagation();
      monthNodes.forEach((item) => {
        if (item.getAttribute('data-month') === String(m)) {
          item.classList.add('selected');
        } else {
          item.classList.remove('selected');
        }
      });
      linearGridTogglePreview(
        ctx,
        { type: 'month', year: ctx.currentYear, month: m },
        handlers,
        `year-month-${ctx.currentYear}-${m}`,
        e,
        allowToggle,
        undefined,
        () => {
          const targetView = getNavigationJumpTarget(manifest, 'year', 'month');
          if (!targetView) return;
          ctx.currentMonth = m;
          linearGridJumpView(ctx, targetView, handlers);
        }
      );
    });

    monthNodes.push(node);
    dial.appendChild(node);
  }

  session.host.getWorld().appendChild(dial);
}
