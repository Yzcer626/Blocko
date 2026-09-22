import { WebNotificationAdapter } from './adapters/web-notification.adapter';
import { WebWindowAdapter } from './adapters/web-window.adapter';

// 1. Register Service Worker for PWA offline capabilities
if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch((err) => {
      console.warn('[PWA] Service Worker registration failed:', err);
    });
  });
}

// 2. Initialize Platform Adapters
export const notificationScheduler = new WebNotificationAdapter({
  enableAudio: true,
  onInAppBanner: (notif) => {
    const banner = document.createElement('div');
    banner.className = 'blocko-inapp-banner';
    banner.innerHTML = `<strong>${notif.title}</strong><p>${notif.body}</p>`;
    document.body.appendChild(banner);
    setTimeout(() => {
      banner.classList.add('fade-out');
      setTimeout(() => banner.remove(), 300);
    }, 4000);
  }
});

export const windowService = new WebWindowAdapter();

// 3. PWA install prompt handler
let deferredPrompt: any = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  // Expose install prompt trigger to UI
  (window as any).__promptPwaInstall = async () => {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        deferredPrompt = null;
      }
    }
  };
});
