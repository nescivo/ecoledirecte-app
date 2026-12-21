// Service worker: instant and offline loading of the interface.
// EcoleDirecte data (/api/) never goes through here: it is not cached by the browser.
// Changing the version forces a full reload of the local copies.
const SHELL = 'shell-v1';
const ASSETS = 'assets-v1';
const MAX_ASSETS = 80;

/** Home page and the files it loads (scripts, styles), so the app works offline right after install. */
async function precache() {
  const shell = await caches.open(SHELL);
  await shell.addAll(['/manifest.webmanifest', '/icons/icon-192.png']);
  const r = await fetch('/', { cache: 'no-cache' });
  if (!r.ok) return;
  const html = await r.clone().text();
  await shell.put('/', r);
  let listed = [];
  try {
    listed = await (await fetch('/precache.json', { cache: 'no-cache' })).json();
  } catch {
    /* no list: only the home page files */
  }
  const assets = [...new Set([...(html.match(/\/assets\/[^"'\s)]+/g) ?? []), ...listed])];
  if (assets.length) await (await caches.open(ASSETS)).addAll(assets);
}

self.addEventListener('install', (e) => {
  e.waitUntil(precache().catch(() => undefined));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== ASSETS).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

async function trim(cache) {
  const keys = await cache.keys();
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_ASSETS))) await cache.delete(k);
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;

  // Pages: network first (always the latest version), local copy when offline.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((r) => {
          if (r.ok && (r.headers.get('content-type') || '').includes('text/html')) {
            const copy = r.clone();
            caches.open(SHELL).then((c) => c.put('/', copy));
          }
          return r;
        })
        .catch(() => caches.match('/', { cacheName: SHELL })),
    );
    return;
  }

  // Site files (versioned names): local copy first.
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((r) => {
            if (r.ok) {
              const copy = r.clone();
              caches.open(ASSETS).then((c) => c.put(req, copy).then(() => trim(c)));
            }
            return r;
          }),
      ),
    );
  }
});

// Notifications: a click opens (or brings to the front) the relevant page.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const target = e.notification.data?.url || '/';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if ('focus' in c) {
          c.postMessage({ type: 'navigate', url: target });
          return c.focus();
        }
      }
      return self.clients.openWindow(target);
    }),
  );
});
