// Service worker : ouverture instantanée et hors ligne de l'interface.
// Les données EcoleDirecte (/api/) ne passent jamais par ici : elles ne sont pas mises en cache par le navigateur.
// Changer la version force le rechargement complet des copies locales.
const SHELL = 'shell-v1';
const ASSETS = 'assets-v1';
const MAX_ASSETS = 80;

/** Page d'accueil et fichiers qu'elle charge (scripts, styles), pour un fonctionnement hors ligne dès l'installation. */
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
    /* liste absente : seulement les fichiers de la page d'accueil */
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

  // Pages : réseau d'abord (toujours la dernière version), copie locale hors ligne.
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

  // Fichiers du site (noms versionnés) : copie locale d'abord.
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

// Notifications : un clic ouvre (ou ramène au premier plan) la page concernée.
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
