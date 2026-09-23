import { WebNotificationAdapter } from '../adapters/web-notification.adapter';
import { WebWindowAdapter } from '../adapters/web-window.adapter';

export const notificationScheduler = new WebNotificationAdapter({
  enableAudio: true,
  onInAppBanner: (notif) => {
    const banner = document.createElement('div');
    banner.className = 'blocko-inapp-banner';
    banner.innerHTML = `
      <div class="banner-content">
        <strong>${notif.title}</strong>
        <p>${notif.body}</p>
      </div>
      <button class="banner-close-btn" title="关闭提醒">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    `;

    let dismissed = false;
    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      banner.classList.add('fade-out');
      setTimeout(() => banner.remove(), 300);
    };

    const closeBtn = banner.querySelector('.banner-close-btn');
    closeBtn?.addEventListener('click', (e) => {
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
