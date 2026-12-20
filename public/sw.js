// SALGES Mobile - Production Offline Service Worker v4.0
const CACHE_NAME = 'salges-pos-v3.0.451-b451';
const TILE_CACHE = 'salges-tiles-v1';
const TILE_HOSTS = ['tile.openstreetmap.org'];
const OFFLINE_URL = '/offline.html';

const PRECACHE_ASSETS = [
  '/',
  OFFLINE_URL,
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
  '/danone-logo.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_ASSETS).catch((err) => {
        console.warn('[SW] Precache partial error:', err);
      });
    })
  );
  // Wait for explicit SKIP_WAITING from SWRegistrar once sales_sync_queue is empty
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);

  // Skip non-GET requests and Next.js HMR/WebSocket
  if (req.method !== 'GET' || url.pathname.startsWith('/_next/webpack-hmr')) {
    return;
  }

  // Handle navigation requests (HTML pages)
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        const cachedPage = await cache.match(req);
        if (cachedPage) return cachedPage;
        const offlinePage = await cache.match(OFFLINE_URL);
        return offlinePage || new Response('Hors-ligne', { status: 503 });
      })
    );
    return;
  }

  // Product images: cache-first for /products/ (offline sales screen)
  if (url.pathname.startsWith('/products/')) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req).then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              const copy = networkResponse.clone();
              cache.put(req, copy);
            }
            return networkResponse;
          });
        })
      )
    );
    return;
  }

  // Cache static assets (CSS, JS, Fonts, Images)
  if (
    url.pathname.startsWith('/_next/static/') ||
    url.pathname.match(/\.(png|jpg|jpeg|svg|webp|woff2|woff|ttf|css|js)$/)
  ) {
    event.respondWith(
      caches.match(req).then((cachedResponse) => {
        if (cachedResponse) {
          fetch(req)
            .then((networkResponse) => {
              if (networkResponse && networkResponse.status === 200) {
                caches.open(CACHE_NAME).then((c) => c.put(req, networkResponse));
              }
            })
            .catch(() => {});
          return cachedResponse;
        }

        return fetch(req)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              const copy = networkResponse.clone();
              caches.open(CACHE_NAME).then((c) => c.put(req, copy));
            }
            return networkResponse;
          })
          .catch(() => new Response('', { status: 504 }));
      })
    );
    return;
  }

  // Cache map tiles (OSM)
  if (TILE_HOSTS.some((h) => url.hostname.includes(h)) && url.pathname.match(/\/\d+\/\d+\/\d+\.png$/)) {
    event.respondWith(
      caches.open(TILE_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const res = await fetch(req);
          if (res && res.status === 200) cache.put(req, res.clone());
          return res;
        } catch {
          return new Response('', { status: 504 });
        }
      })
    );
    return;
  }
  event.respondWith(
    fetch(req).catch(async () => {
      const cached = await caches.match(req);
      return cached || new Response('Offline', { status: 503 });
    })
  );
});

self.addEventListener('message', (event) => {
  if (event?.data?.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})

// Background sync trigger
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-pending-sales') {
    event.waitUntil(
      self.clients.matchAll().then((clients) => {
        clients.forEach((client) => {
          client.postMessage({ type: 'TRIGGER_BACKGROUND_SYNC' });
        });
      })
    );
  }
});
