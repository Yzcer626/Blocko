// Blocko Offline-First App Shell Service Worker
const CACHE_VERSION = 'blocko-shell-v1';
const STATIC_CACHE = `${CACHE_VERSION}-static`;
const RUNTIME_CACHE = `${CACHE_VERSION}-runtime`;
const ACTIVE_CACHES = new Set([STATIC_CACHE, RUNTIME_CACHE]);

const APP_SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/favicon.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png'
];

function isCacheableResponse(response) {
  if (!response || !response.ok) return false;
  if (response.type && response.type !== 'basic' && response.type !== 'default') {
    return false;
  }
  return true;
}

function isNavigationRequest(request, url) {
  if (request.mode === 'navigate') return true;
  if (url.pathname === '/' || url.pathname === '/index.html') return true;
  const accept = request.headers && typeof request.headers.get === 'function'
    ? request.headers.get('accept') || ''
    : '';
  return accept.includes('text/html');
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE)
      .then((cache) =>
        Promise.allSettled(
          APP_SHELL_URLS.map(async (url) => {
            const response = await fetch(url, { cache: 'reload' });
            if (isCacheableResponse(response)) {
              await cache.put(url, response);
            }
          })
        )
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !ACTIVE_CACHES.has(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (!request || request.method !== 'GET') {
    return;
  }

  let url;
  try {
    url = new URL(request.url, self.location.origin);
  } catch {
    return;
  }

  // Bypass cross-origin, non-HTTP(S), API routes, and the service worker script itself
  if (url.origin !== self.location.origin) {
    return;
  }
  if (url.pathname === '/api' || url.pathname.startsWith('/api/') || url.pathname === '/sw.js') {
    return;
  }

  // 1. HTML / SPA navigation: network-first with cached app shell fallback for true offline startup
  if (isNavigationRequest(request, url)) {
    event.respondWith(
      (async () => {
        try {
          const networkResponse = await fetch(request);
          if (isCacheableResponse(networkResponse)) {
            const cache = await caches.open(STATIC_CACHE);
            await cache.put(request, networkResponse.clone());
            if (url.pathname === '/' || url.pathname === '/index.html') {
              await cache.put('/index.html', networkResponse.clone());
              await cache.put('/', networkResponse.clone());
            }
            return networkResponse;
          }
          if (networkResponse && networkResponse.status >= 500) {
            const fallback =
              (await caches.match(request)) ||
              (await caches.match('/index.html')) ||
              (await caches.match('/'));
            if (fallback) return fallback;
          }
          return networkResponse;
        } catch {
          const fallback =
            (await caches.match(request)) ||
            (await caches.match('/index.html')) ||
            (await caches.match('/'));
          if (fallback) return fallback;
          throw new Error('Offline and no cached app shell available');
        }
      })()
    );
    return;
  }

  // 2. Hashed Vite static assets (/assets/*): cache-first with runtime caching
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      (async () => {
        const cached = await caches.match(request);
        if (cached) return cached;

        const networkResponse = await fetch(request);
        if (isCacheableResponse(networkResponse)) {
          const cache = await caches.open(RUNTIME_CACHE);
          await cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      })()
    );
    return;
  }

  // 3. Other same-origin static files (manifest, icons, fonts, etc.): stale-while-revalidate
  event.respondWith(
    (async () => {
      const cached = await caches.match(request);
      const networkPromise = fetch(request)
        .then(async (networkResponse) => {
          if (isCacheableResponse(networkResponse)) {
            const cache = await caches.open(STATIC_CACHE);
            await cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        })
        .catch(() => null);

      if (cached) {
        if (typeof event.waitUntil === 'function') {
          event.waitUntil(networkPromise);
        }
        return cached;
      }

      const networkResponse = await networkPromise;
      if (networkResponse) return networkResponse;
      throw new Error(`Offline and asset not cached: ${url.pathname}`);
    })()
  );
});
