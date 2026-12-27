const CACHE_NAME = 'ws-portal-v55';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/favicon.ico?v=ws29',
  '/assets/css/ws-brand.css?v=ws31',
  '/assets/images/ws-logo.svg?v=ws29',
  '/assets/js/scoring.js',
  '/assets/js/apt-exam-ui.js',
  '/assets/js/code-library-ui.js',
  '/assets/js/dsa-ui.js',
  '/assets/js/ws-features-ui.js',
  '/assets/js/firebase-portal.js',
  '/assets/images/icon-192.png?v=ws29',
  '/assets/images/icon-512.png?v=ws29',
  '/assets/images/icon-maskable-512.png?v=ws29',
  '/assets/images/apple-touch-icon.png?v=ws29'
];

function isSafeCacheableResponse(res) {
  if (!res || res.status !== 200 || res.type !== 'basic') return false;
  if (res.headers.has('Set-Cookie')) return false;
  const cc = (res.headers.get('Cache-Control') || '').toLowerCase();
  if (cc.includes('no-store') || cc.includes('private')) return false;
  return true;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (req.headers && req.headers.has('Authorization')) return;

  const url = new URL(req.url);
  // Leave YouTube embeds, external origins, and other domains completely untouched.
  if (url.origin !== self.location.origin) return;

  // Never cache or intercept API routes, the service worker script, or backend JSON stores.
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname === '/sw.js' ||
    (url.pathname.endsWith('.json') && url.pathname !== '/manifest.json')
  ) {
    return;
  }

  const isAppShell =
    req.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname === '/index.html' ||
    url.pathname === '/manifest.json' ||
    url.pathname.startsWith('/assets/js/');

  if (isAppShell) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const net = fetch(req, { cache: 'no-cache' })
          .then((res) => {
            if (isSafeCacheableResponse(res)) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || net;
      })
    );
    return;
  }

  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const net = fetch(req)
          .then((res) => {
            if (isSafeCacheableResponse(res)) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || net;
      })
    );
  }
});
