/* ReviseAI service worker — installable PWA, offline app shell.
   Bump VERSION together with the ?v= cache-buster in index.html on
   every deploy so old shells are dropped cleanly. */
const VERSION = '20261221h';
const SHELL_CACHE = 'reviseai-shell-' + VERSION;
const DATA_CACHE = 'reviseai-data-v1';
const SHELL = [
  '/',
  '/index.html',
  '/app',
  '/styles.css?v=' + VERSION,
  '/assets.js?v=' + VERSION,
  '/backend.js?v=' + VERSION,
  '/app.js?v=' + VERSION,
  '/manifest.webmanifest',
  '/favicon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then(cache => cache.addAll(SHELL))
      .catch(() => {}) // a missing asset must not block install
  );
  // No skipWaiting here: the page shows an "update ready" prompt and
  // posts SKIP_WAITING when the student taps it. First install has no
  // previous worker, so it activates immediately anyway.
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys
        .filter(k => k !== SHELL_CACHE && k !== DATA_CACHE)
        .map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return; // never cache tutor/config POSTs
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // API: network-first, never served from cache (live config/AI only).
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(fetch(req));
    return;
  }

  // Course data: stale-while-revalidate — instant offline study from
  // the last downloaded copy, refreshed in the background when online.
  if (url.pathname.startsWith('/data/') && url.pathname.endsWith('.json')) {
    event.respondWith(
      caches.open(DATA_CACHE).then(async cache => {
        const cached = await cache.match(req);
        const network = fetch(req).then(res => {
          if (res && res.ok) cache.put(req, res.clone());
          return res;
        }).catch(() => cached);
        return cached || network;
      })
    );
    return;
  }

  // Page navigations: network-first (fresh HTML + cache-buster), fall
  // back to the cached shell offline so the installed app still opens.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).catch(() =>
        caches.match('/index.html').then(r => r || caches.match('/')))
    );
    return;
  }

  // Static shell assets (versioned): cache-first.
  event.respondWith(
    caches.match(req, { ignoreSearch: false }).then(cached => {
      if (cached) return cached;
      return fetch(req).then(res => {
        if (res && res.ok && /\.(css|js|png|svg|webmanifest)$/.test(url.pathname)) {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then(c => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
