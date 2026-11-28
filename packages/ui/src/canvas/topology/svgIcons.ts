const SVG_NS = 'http://www.w3.org/2000/svg';

export function isSafeCssColor(color: string): boolean {
  const trimmed = color.trim();
  if (!trimmed || trimmed.length > 64) return false;
  if (trimmed.includes('\0') || /[\r\n;{}<>]/.test(trimmed)) return false;
  if (/url\s*\(|expression\s*\(|javascript:|vbscript:/i.test(trimmed)) return false;
  return true;
}

export function clearElementChildren(el: HTMLElement): void {
  if (typeof el.replaceChildren === 'function') {
    el.replaceChildren();
    return;
  }
  while (el.firstChild) {
    if (typeof el.removeChild === 'function') {
      el.removeChild(el.firstChild);
    } else {
      break;
    }
  }
  el.innerHTML = '';
}

export function createSvgElement(
  tag: string,
  attrs: Record<string, string | number>
): Element {
  const el =
    typeof document.createElementNS === 'function'
      ? document.createElementNS(SVG_NS, tag)
      : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

export function createClockIcon(size: number): Element {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2
  });
  svg.appendChild(createSvgElement('circle', { cx: 12, cy: 12, r: 10 }));
  svg.appendChild(createSvgElement('polyline', { points: '12 6 12 12 16 14' }));
  return svg;
}

export function createCalendarIcon(): Element {
  const svg = createSvgElement('svg', {
    class: 'section-icon',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2
  });
  svg.appendChild(createSvgElement('rect', { x: 3, y: 4, width: 18, height: 18, rx: 2, ry: 2 }));
  svg.appendChild(createSvgElement('line', { x1: 16, y1: 2, x2: 16, y2: 6 }));
  svg.appendChild(createSvgElement('line', { x1: 8, y1: 2, x2: 8, y2: 6 }));
  svg.appendChild(createSvgElement('line', { x1: 3, y1: 10, x2: 21, y2: 10 }));
  return svg;
}

export function createChecklistIcon(): Element {
  const svg = createSvgElement('svg', {
    class: 'section-icon',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2
  });
  svg.appendChild(createSvgElement('polyline', { points: '9 11 12 14 22 4' }));
  svg.appendChild(createSvgElement('path', { d: 'M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11' }));
  return svg;
}

export function createRepeatIcon(): Element {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: 13,
    height: 13,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2
  });
  svg.appendChild(createSvgElement('polyline', { points: '23 4 23 10 17 10' }));
  svg.appendChild(createSvgElement('polyline', { points: '1 20 1 14 7 14' }));
  svg.appendChild(createSvgElement('path', { d: 'M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15' }));
  return svg;
}

export function createBellIcon(): Element {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: 13,
    height: 13,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2
  });
  svg.appendChild(createSvgElement('path', { d: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9' }));
  svg.appendChild(createSvgElement('path', { d: 'M13.73 21a2 2 0 0 1-3.46 0' }));
  return svg;
}

export function createNotesIcon(): Element {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: 13,
    height: 13,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2
  });
  svg.appendChild(createSvgElement('path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }));
  svg.appendChild(createSvgElement('polyline', { points: '14 2 14 8 20 8' }));
  svg.appendChild(createSvgElement('line', { x1: 16, y1: 13, x2: 8, y2: 13 }));
  svg.appendChild(createSvgElement('line', { x1: 16, y1: 17, x2: 8, y2: 17 }));
  svg.appendChild(createSvgElement('polyline', { points: '10 9 9 9 8 9' }));
  return svg;
}

export function createCloseButton(onClose?: () => void): HTMLButtonElement {
  const closeBtn = document.createElement('button');
  closeBtn.className = 'part-preview-close';
  closeBtn.setAttribute('data-action', 'close-preview');
  closeBtn.setAttribute('title', '关闭预览');
  closeBtn.setAttribute('aria-label', '关闭预览');

  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: 16,
    height: 16,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': 2
  });
  svg.appendChild(createSvgElement('line', { x1: 18, y1: 6, x2: 6, y2: 18 }));
  svg.appendChild(createSvgElement('line', { x1: 6, y1: 6, x2: 18, y2: 18 }));
  closeBtn.appendChild(svg);

  if (onClose) {
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onClose();
    });
  }

  return closeBtn;
}

export function createCardHeader(
  icon: Element,
  title: string,
  options?: { showClose?: boolean; onClose?: (() => void) | undefined; titleClassName?: string }
): HTMLDivElement {
  const header = document.createElement('div');
  header.className = 'card-header';
  header.appendChild(icon as unknown as Node);
  const heading = document.createElement('h3');
  if (options?.titleClassName) {
    heading.className = options.titleClassName;
  }
  heading.textContent = title;
  header.appendChild(heading);
  if (options?.showClose) {
    header.appendChild(createCloseButton(options.onClose));
  }
  return header;
}

export function createActionToggleButton(isCompleted: boolean, onClick?: () => void): HTMLButtonElement {
  const toggleBtn = document.createElement('button');
  toggleBtn.className = 'part-action-toggle';
  toggleBtn.setAttribute('role', 'checkbox');
  toggleBtn.setAttribute('aria-checked', isCompleted ? 'true' : 'false');
  toggleBtn.setAttribute('aria-label', '完成状态切换');
  toggleBtn.setAttribute('data-action', 'toggle');
  if (onClick) {
    toggleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
  }
  return toggleBtn;
}
