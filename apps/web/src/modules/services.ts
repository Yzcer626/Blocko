import { WebNotificationAdapter } from '../adapters/web-notification.adapter';
import { WebWindowAdapter } from '../adapters/web-window.adapter';

function createCloseIcon(): Element {
  const svgNs = 'http://www.w3.org/2000/svg';
  const svg = typeof document.createElementNS === 'function'
    ? document.createElementNS(svgNs, 'svg')
    : document.createElement('svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');

  const line1 = typeof document.createElementNS === 'function'
    ? document.createElementNS(svgNs, 'line')
    : document.createElement('line');
  line1.setAttribute('x1', '18');
  line1.setAttribute('y1', '6');
  line1.setAttribute('x2', '6');
  line1.setAttribute('y2', '18');

  const line2 = typeof document.createElementNS === 'function'
    ? document.createElementNS(svgNs, 'line')
    : document.createElement('line');
  line2.setAttribute('x1', '6');
  line2.setAttribute('y1', '6');
  line2.setAttribute('x2', '18');
  line2.setAttribute('y2', '18');

  svg.appendChild(line1);
  svg.appendChild(line2);
  return svg;
}

export const notificationScheduler = new WebNotificationAdapter({
  enableAudio: true,
  onInAppBanner: (notif) => {
    const banner = document.createElement('div');
    banner.className = 'blocko-inapp-banner';

    const content = document.createElement('div');
    content.className = 'banner-content';
    const titleEl = document.createElement('strong');
    titleEl.textContent = notif.title;
    const bodyEl = document.createElement('p');
    bodyEl.textContent = notif.body;
    content.appendChild(titleEl);
    content.appendChild(bodyEl);

    const closeBtn = document.createElement('button');
    closeBtn.className = 'banner-close-btn';
    closeBtn.title = '关闭提醒';
    closeBtn.appendChild(createCloseIcon() as Node);

    banner.appendChild(content);
    banner.appendChild(closeBtn);

    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      banner.classList.add('fade-out');
      setTimeout(() => banner.remove(), 300);
    };

    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      dismiss();
    });

    banner.addEventListener('click', () => {
      dismiss();
    });

    document.body.appendChild(banner);
    setTimeout(dismiss, 8000);
  }
});

export const windowService = new WebWindowAdapter();
