// Self-destroying service worker to instantly purge any active SW and its caches
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).then(() => {
      return self.registration.unregister();
    }).then(() => {
      return self.clients.claim();
    }).then(() => {
      return self.clients.matchAll().then((clients) => {
        clients.forEach((c) => c.navigate(c.url));
      });
    })
  );
});

self.addEventListener('fetch', (event) => {
  // Always bypass cache and fetch from network
  event.respondWith(fetch(event.request));
});
