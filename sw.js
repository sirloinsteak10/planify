/* Planify service worker — fast open + quick update to match web */
const CACHE = 'planify-v11';
const PRECACHE = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-192.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/icons/favicon-32.png'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(c => c.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

function isGoogle(url) {
  return /googleapis\.com|accounts\.google\.com|gstatic\.com|google\.com/.test(url.hostname);
}

function put(req, res) {
  if (!res || !res.ok) return res;
  const copy = res.clone();
  caches.open(CACHE).then(c => c.put(req, copy));
  return res;
}

function networkFirst(req, timeoutMs, fallback) {
  return new Promise(resolve => {
    let done = false;
    const finish = res => { if (!done) { done = true; resolve(res); } };
    const timer = setTimeout(() => {
      caches.match(req).then(c => finish(c || fallback));
    }, timeoutMs);
    fetch(req).then(res => {
      clearTimeout(timer);
      put(req, res);
      finish(res.clone());
    }).catch(() => {
      clearTimeout(timer);
      caches.match(req).then(c => finish(c || fallback));
    });
  });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    if (isGoogle(url)) return;
    return;
  }
  // Never cache API — always live sync / AI.
  if (url.pathname.startsWith('/api/')) return;

  if (url.pathname === '/config.js') {
    event.respondWith(
      fetch(req).then(res => put(req, res)).catch(() => caches.match(req))
    );
    return;
  }

  // HTML/app shell: try network quickly so phone matches web, fall back to cache.
  if (
    url.pathname === '/' ||
    url.pathname === '/index.html' ||
    url.pathname.endsWith('.webmanifest') ||
    url.pathname === '/sw.js'
  ) {
    event.respondWith(
      networkFirst(req, 1800, caches.match('/index.html'))
    );
    return;
  }

  if (url.pathname.startsWith('/icons/')) {
    event.respondWith(
      caches.match(req).then(cached =>
        cached ||
        fetch(req).then(res => put(req, res)).catch(() => caches.match('/index.html'))
      )
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(cached =>
      cached ||
      fetch(req)
        .then(res => put(req, res))
        .catch(() => caches.match('/index.html'))
    )
  );
});
