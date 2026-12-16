/* JejakKarbonKu Service Worker — Fast activation for instant PWA installability on root domains & GitHub Pages */
const CACHE_VERSION = 'jejakkarbonku-v16';
const FAST_SHELL_ASSETS = [
  './manifest.json',
  './icon-192.png'
];
const BACKGROUND_SHELL_ASSETS = [
  './',
  './index.html',
  './jk-core.js',
  './logo.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png'
];

function getScopeBase() {
  return (self.registration && self.registration.scope) || self.location.href.replace(/[^/]*$/, '');
}

async function warmAssets(cache, list, base) {
  await Promise.allSettled(
    list.map((rel) => {
      const url = new URL(rel, base).href;
      return fetch(new Request(url, { cache: 'no-cache' }))
        .then((res) => {
          if (res && res.ok) {
            return cache.put(url, res);
          }
        })
        .catch(() => {});
    })
  );
}

self.addEventListener('install', (event) => {
  const base = getScopeBase();
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => warmAssets(cache, FAST_SHELL_ASSETS, base))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const base = getScopeBase();
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_VERSION)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
      .then(() => {
        caches.open(CACHE_VERSION)
          .then((cache) => warmAssets(cache, BACKGROUND_SHELL_ASSETS, base))
          .catch(() => {});
      })
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.action === 'skipWaiting') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (!req || req.method !== 'GET') return;

  let reqUrl;
  try {
    reqUrl = new URL(req.url);
  } catch (_e) {
    return;
  }

  // Only handle same-origin http(s) requests; let external APIs and /api/ routes pass through normally
  if (reqUrl.origin !== self.location.origin) return;
  if (reqUrl.protocol !== 'http:' && reqUrl.protocol !== 'https:') return;
  if (reqUrl.pathname.indexOf('/api/') !== -1) return;

  const base = getScopeBase();

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((networkRes) => {
          if (networkRes && networkRes.ok) {
            const copy = networkRes.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return networkRes;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_VERSION);
          return (
            (await cache.match(req)) ||
            (await cache.match(new URL('./index.html', base).href)) ||
            (await cache.match(new URL('./', base).href))
          );
        })
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_VERSION).then(async (cache) => {
      const cached = await cache.match(req);
      const networkPromise = fetch(req)
        .then((networkRes) => {
          if (networkRes && networkRes.ok) {
            cache.put(req, networkRes.clone()).catch(() => {});
          }
          return networkRes;
        })
        .catch(() => cached);

      return cached || networkPromise;
    })
  );
});
