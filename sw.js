/* Planify service worker.
   planify-v6 cached the page and every GET, including /api/state, so the
   installed app kept a stale shell and never saw a save from the website.
   This worker leaves /api and /sw.js to the network, loads the page from
   the network when it can, and reloads open windows when it replaces that
   old cache. */
const CACHE = 'planify-v7';

self.addEventListener('install', event => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const stale = keys.filter(k => k !== CACHE);
    await Promise.all(stale.map(k => caches.delete(k)));
    await self.clients.claim();
    if (!stale.length) return;
    const windows = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
    for (const client of windows) {
      try { client.postMessage({type: 'planify-reload'}); } catch (e) {}
      // Don't await navigate here. Waiting inside activate deadlocks the
      // navigation, so the open PWA would keep the stale page.
      if (typeof client.navigate === 'function') client.navigate(client.url).catch(() => {});
    }
  })());
});

function shellRequest(req, url) {
  return req.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html';
}

async function networkShell(req) {
  try {
    const res = await fetch(req);
    if (res && res.ok && res.type === 'basic') {
      const cache = await caches.open(CACHE);
      await cache.put('/index.html', res.clone());
    }
    return res;
  } catch (e) {
    const cached = await caches.match('/index.html');
    if (cached) return cached;
    throw e;
  }
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname === '/sw.js' || url.pathname.startsWith('/api/')) return;
  if (url.pathname === '/config.js') {
    event.respondWith(fetch(req));
    return;
  }
  if (shellRequest(req, url)) {
    event.respondWith(networkShell(req));
    return;
  }
  if (url.pathname.startsWith('/icons/') || url.pathname.endsWith('.webmanifest')) {
    event.respondWith((async () => {
      const cached = await caches.match(req);
      if (cached) return cached;
      const res = await fetch(req);
      if (res && res.ok && res.type === 'basic') {
        const cache = await caches.open(CACHE);
        await cache.put(req, res.clone());
      }
      return res;
    })());
  }
});
