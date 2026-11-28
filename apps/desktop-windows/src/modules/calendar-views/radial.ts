import { PolarGeometryEngine } from '@blocko/ui';
import type { SkinManifest } from '@blocko/core';
import { CalendarAppContext, getEventsForDay } from '../calendar-state';
import {
  DesktopViewHandlers,
  createSvgElement,
  getToggleOnReclick,
  getNavigationJumpTarget,
  updateActiveSelectionDOM
} from './shared';
import { linearGridTogglePreview, linearGridJumpView } from './preview';

export function renderRadialMonthGrid(
  grid: HTMLElement,
  ctx: CalendarAppContext,
  handlers: DesktopViewHandlers,
  manifest: SkinManifest
) {
  grid.classList.add('topology-radial-host');
  grid.setAttribute('data-topology-type', 'radial_ring');

  const size = Math.min(Math.max(400, (grid.clientWidth || 600) - 48), 540);
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.41;
  const innerRadius = size * 0.21;

  const dial = document.createElement('div');
  dial.className = 'astrolabe-dial-container astrolabe-desktop-dial';
  dial.style.width = `${size}px`;
  dial.style.height = `${size}px`;

  const svg = createSvgElement('svg');
  svg.setAttribute('class', 'astrolabe-celestial-canvas');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', `0 0 ${size} ${size}`);

  const ring = createSvgElement('circle');
  ring.setAttribute('cx', String(cx));
  ring.setAttribute('cy', String(cy));
  ring.setAttribute('r', String(radius));
  ring.setAttribute('fill', 'none');
  ring.setAttribute('stroke', 'var(--accent, #818cf8)');
  ring.setAttribute('stroke-opacity', '0.35');
  ring.setAttribute('stroke-width', '1.5');
  svg.appendChild(ring);
  dial.appendChild(svg);

  const hub = document.createElement('div');
  hub.className = 'astrolabe-center-hub';
  hub.style.width = `${innerRadius * 1.55}px`;
  hub.style.height = `${innerRadius * 1.55}px`;
  hub.style.left = `${cx}px`;
  hub.style.top = `${cy}px`;
  const hubTitle = document.createElement('div');
  hubTitle.className = 'astrolabe-center-title';
  hubTitle.textContent = `${ctx.currentYear} · ${ctx.currentMonth}月`;
  hub.appendChild(hubTitle);
  dial.appendChild(hub);

  const totalDays = new Date(ctx.currentYear, ctx.currentMonth, 0).getDate();
  const allowToggle = getToggleOnReclick(manifest, 'month', 'day');

  for (let day = 1; day <= totalDays; day++) {
    const angle = PolarGeometryEngine.monthDayToAngle(day, totalDays);
    const pos = PolarGeometryEngine.polarToCartesian(cx, cy, radius, angle);
    const dateKey = `${ctx.currentYear}-${String(ctx.currentMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dayEvts = getEventsForDay(ctx.events, dateKey);

    if (dayEvts.length > 0) {
      const arc = createSvgElement('path');
      arc.setAttribute('d', PolarGeometryEngine.describeArc(cx, cy, radius - 22, angle - 4, angle + 4));
      arc.setAttribute('stroke', 'var(--accent, #38bdf8)');
      arc.setAttribute('stroke-width', String(Math.min(7, 2 + dayEvts.length * 1.5)));
      arc.setAttribute('fill', 'none');
      svg.appendChild(arc);
    }

    const node = document.createElement('div');
    node.className = `astrolabe-node blocko-slot ${dateKey === ctx.selectedDateKey ? 'selected' : ''}`;
    node.setAttribute('data-slot-id', dateKey);
    node.style.left = `${pos.x}px`;
    node.style.top = `${pos.y}px`;
    const span = document.createElement('span');
    span.className = 'astrolabe-node-day cell-day';
    span.textContent = String(day);
    node.appendChild(span);

    node.addEventListener('click', (e) => {
      e.stopPropagation();
      handlers.onSelectDate(dateKey, ctx.currentYear, ctx.currentMonth, day);
      updateActiveSelectionDOM(dateKey);
      linearGridTogglePreview(
        ctx,
        { type: 'day', dateKey },
        handlers,
        `day-${dateKey}`,
        e,
        allowToggle,
        undefined,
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

  grid.appendChild(dial);
}
