import { PolarGeometryEngine } from '@blocko/ui';
import { getLunarDateInfo } from '@blocko/core';
import { CalendarAppContext, getEventsForDay } from '../calendar-state';
import { MobileViewHandlers, createSvgElement } from './shared';

export interface AstrolabeDialBaseOptions {
  dialClass: string;
  radiusRatio: number;
  innerRadiusRatio: number;
  outerStroke: string;
  outerDasharray?: string;
  innerStroke?: string;
  hubScale?: number;
}

export interface AstrolabeDialBase {
  container: HTMLElement;
  svg: SVGElement;
  hub: HTMLElement;
  size: number;
  cx: number;
  cy: number;
  radius: number;
  innerRadius: number;
}

export function createAstrolabeDialBase(
  hostEl: HTMLElement,
  options: AstrolabeDialBaseOptions
): AstrolabeDialBase {
  const container = document.createElement('div');
  container.className = `astrolabe-dial-container ${options.dialClass}`;

  const availWidth = typeof window !== 'undefined' ? window.innerWidth : 360;
  const width = hostEl.clientWidth || availWidth;
  const size = Math.min(Math.max(280, width - 24), 340);
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * options.radiusRatio;
  const innerRadius = size * options.innerRadiusRatio;

  container.style.width = `${size}px`;
  container.style.height = `${size}px`;
  container.style.minHeight = `${size}px`;

  const svg = createSvgElement('svg');
  svg.setAttribute('class', 'astrolabe-celestial-canvas');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);

  const ringOuter = createSvgElement('circle');
  ringOuter.setAttribute('cx', String(cx));
  ringOuter.setAttribute('cy', String(cy));
  ringOuter.setAttribute('r', String(radius));
  ringOuter.setAttribute('stroke', options.outerStroke);
  ringOuter.setAttribute('stroke-width', '1.5');
  if (options.outerDasharray) {
    ringOuter.setAttribute('stroke-dasharray', options.outerDasharray);
  }
  ringOuter.setAttribute('fill', 'none');
  svg.appendChild(ringOuter);

  if (options.innerStroke) {
    const ringInner = createSvgElement('circle');
    ringInner.setAttribute('cx', String(cx));
    ringInner.setAttribute('cy', String(cy));
    ringInner.setAttribute('r', String(innerRadius));
    ringInner.setAttribute('stroke', options.innerStroke);
    ringInner.setAttribute('stroke-width', '1');
    ringInner.setAttribute('fill', 'none');
    svg.appendChild(ringInner);
  }

  const hub = document.createElement('div');
  hub.className = 'astrolabe-center-hub';
  const hubSize = innerRadius * (options.hubScale ?? 1.6);
  hub.style.width = `${hubSize}px`;
  hub.style.height = `${hubSize}px`;
  hub.style.left = `${cx}px`;
  hub.style.top = `${cy}px`;
  hub.style.transform = 'translate(-50%, -50%)';

  return { container, svg, hub, size, cx, cy, radius, innerRadius };
}

export function renderRadialMonthView(
  ctx: CalendarAppContext,
  handlers: MobileViewHandlers
) {
  const currGrid = document.getElementById('m-calendar-grid');
  if (!currGrid) return;
  currGrid.innerHTML = '';

  const prevGrid = document.getElementById('m-calendar-grid-prev');
  if (prevGrid) prevGrid.innerHTML = '';
  const nextGrid = document.getElementById('m-calendar-grid-next');
  if (nextGrid) nextGrid.innerHTML = '';

  const matrixWrapper = document.getElementById('m-month-matrix-wrapper');
  if (matrixWrapper) {
    matrixWrapper.classList.add('is-radial-compass');
    matrixWrapper.style.setProperty('--month-rows', '1');
    matrixWrapper.style.setProperty('--selected-row-idx', '0');
    matrixWrapper.style.height = '350px';
    const weekdaysEl = matrixWrapper.querySelector('.m-weekdays') as HTMLElement | null;
    if (weekdaysEl) weekdaysEl.style.display = 'none';
  }

  currGrid.style.display = 'flex';
  currGrid.style.width = '100%';
  currGrid.style.height = '100%';
  currGrid.style.flex = '1 1 100%';
  currGrid.style.gridTemplateColumns = 'none';
  currGrid.style.gridTemplateRows = 'none';
  currGrid.style.gap = '0';
  currGrid.style.padding = '0';
  currGrid.style.alignItems = 'center';
  currGrid.style.justifyContent = 'center';
  currGrid.style.background = 'transparent';

  const { container, svg, hub, cx, cy, radius, innerRadius } = createAstrolabeDialBase(currGrid, {
    dialClass: 'astrolabe-month-dial',
    radiusRatio: 0.4,
    innerRadiusRatio: 0.22,
    outerStroke: 'rgba(129, 140, 248, 0.28)',
    outerDasharray: '3 4',
    innerStroke: 'rgba(56, 189, 248, 0.22)'
  });

  const totalDays = new Date(ctx.currentYear, ctx.currentMonth, 0).getDate();
  const [selY, selM, selD] = ctx.selectedDateKey.split('-').map(Number);
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  for (const deg of [0, 90, 180, 270]) {
    const p1 = PolarGeometryEngine.polarToCartesian(cx, cy, innerRadius, deg);
    const p2 = PolarGeometryEngine.polarToCartesian(cx, cy, radius + 10, deg);
    const line = createSvgElement('line');
    line.setAttribute('x1', String(p1.x));
    line.setAttribute('y1', String(p1.y));
    line.setAttribute('x2', String(p2.x));
    line.setAttribute('y2', String(p2.y));
    line.setAttribute('stroke', 'rgba(99, 102, 241, 0.18)');
    line.setAttribute('stroke-width', '1');
    line.setAttribute('stroke-dasharray', '2 3');
    svg.appendChild(line);
  }

  container.appendChild(svg);

  const curSelectedDay = selY === ctx.currentYear && selM === ctx.currentMonth && selD ? selD : 1;
  const initialLunar = getLunarDateInfo(ctx.currentYear, ctx.currentMonth, curSelectedDay);
  hub.innerHTML = `
    <div class="astrolabe-center-title">${ctx.currentMonth}月 · 宿</div>
    <div class="astrolabe-center-sub">${curSelectedDay}日 · ${initialLunar.lunarDayChinese}</div>
  `;
  container.appendChild(hub);

  for (let day = 1; day <= totalDays; day++) {
    const angle = PolarGeometryEngine.monthDayToAngle(day, totalDays);
    const pos = PolarGeometryEngine.polarToCartesian(cx, cy, radius, angle);
    const dateKey = `${ctx.currentYear}-${String(ctx.currentMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const isToday = dateKey === todayStr;
    const isSelected = selY === ctx.currentYear && selM === ctx.currentMonth && selD === day;
    const dayEvts = getEventsForDay(ctx.events, dateKey);
    const hasEvents = dayEvts.length > 0;

    const node = document.createElement('div');
    node.className = `astrolabe-node ${isToday ? 'is-today' : ''} ${isSelected ? 'selected' : ''}`;
    const nodeSize = Math.max(22, Math.min(28, ((2 * Math.PI * radius) / totalDays) * 0.85));
    node.style.width = `${nodeSize}px`;
    node.style.height = `${nodeSize}px`;
    node.style.left = `${pos.x}px`;
    node.style.top = `${pos.y}px`;
    node.style.transform = 'translate(-50%, -50%)';

    node.innerHTML = `
      <span class="astrolabe-node-day">${day}</span>
      ${hasEvents ? '<span class="astrolabe-node-dot"></span>' : ''}
    `;

    node.addEventListener('click', (e) => {
      e.stopPropagation();
      container.querySelectorAll('.astrolabe-node').forEach((n) => n.classList.remove('selected'));
      node.classList.add('selected');
      const dLunar = getLunarDateInfo(ctx.currentYear, ctx.currentMonth, day);
      hub.innerHTML = `
        <div class="astrolabe-center-title">${ctx.currentMonth}月 · 宿</div>
        <div class="astrolabe-center-sub">${day}日 · ${dLunar.lunarDayChinese}</div>
      `;
      handlers.onSelectDate(dateKey, ctx.currentYear, ctx.currentMonth, day);
    });

    container.appendChild(node);
  }

  currGrid.appendChild(container);
}

export function renderRadialYearView(
  ctx: CalendarAppContext,
  handlers: MobileViewHandlers
) {
  const containerGrid = document.getElementById('m-year-grid');
  if (!containerGrid) return;
  containerGrid.innerHTML = '';

  containerGrid.style.display = 'flex';
  containerGrid.style.alignItems = 'center';
  containerGrid.style.justifyContent = 'center';
  containerGrid.style.width = '100%';
  containerGrid.style.height = '100%';
  containerGrid.style.gridTemplateColumns = 'none';

  const { container, svg, hub, cx, cy, radius, innerRadius } = createAstrolabeDialBase(containerGrid, {
    dialClass: 'astrolabe-year-dial',
    radiusRatio: 0.4,
    innerRadiusRatio: 0.22,
    outerStroke: 'rgba(129, 140, 248, 0.35)',
    outerDasharray: '4 4',
    innerStroke: 'rgba(56, 189, 248, 0.25)'
  });

  for (const deg of [-90, 0, 90, 180]) {
    const p1 = PolarGeometryEngine.polarToCartesian(cx, cy, innerRadius, deg);
    const p2 = PolarGeometryEngine.polarToCartesian(cx, cy, radius + 15, deg);
    const line = createSvgElement('line');
    line.setAttribute('x1', String(p1.x));
    line.setAttribute('y1', String(p1.y));
    line.setAttribute('x2', String(p2.x));
    line.setAttribute('y2', String(p2.y));
    line.setAttribute('stroke', 'rgba(99, 102, 241, 0.25)');
    line.setAttribute('stroke-width', '1');
    line.setAttribute('stroke-dasharray', '2 3');
    svg.appendChild(line);
  }

  container.appendChild(svg);

  const lunar = getLunarDateInfo(ctx.currentYear, 1, 1);
  hub.innerHTML = `
    <div class="astrolabe-center-title">${ctx.currentYear}年</div>
    <div class="astrolabe-center-sub">${lunar.yearGanZhi}${lunar.yearShengXiao}年 · 周天</div>
  `;
  container.appendChild(hub);

  const now = new Date();
  const isCurrentYear = now.getFullYear() === ctx.currentYear;
  const currentMonthNum = now.getMonth() + 1;

  for (let m = 1; m <= 12; m++) {
    const angle = PolarGeometryEngine.monthToYearAngle(m);
    const pos = PolarGeometryEngine.polarToCartesian(cx, cy, radius, angle);
    const isCurrentMonth = isCurrentYear && m === currentMonthNum;

    const node = document.createElement('div');
    node.className = `astrolabe-node ${isCurrentMonth ? 'is-today' : ''}`;
    node.style.width = '34px';
    node.style.height = '34px';
    node.style.left = `${pos.x}px`;
    node.style.top = `${pos.y}px`;
    node.style.transform = 'translate(-50%, -50%)';

    node.innerHTML = `
      <span class="astrolabe-node-day">${m}月</span>
    `;

    node.addEventListener('click', (e) => {
      e.stopPropagation();
      ctx.currentMonth = m;
      ctx.currentView = 'month';
      handlers.onRefreshView();
    });

    container.appendChild(node);
  }

  containerGrid.appendChild(container);
}
