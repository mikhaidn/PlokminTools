// Generated into dist/sw.js at build time (see vite.config.ts). Plain JS, no bundling.
const VERSION = '__VERSION__';
const BUILD = __BUILD__;
const SHELL = `shell-${VERSION}`;
const RUNTIME = 'runtime-v1';
const PRECACHE = __PRECACHE__;

/** Asks the server whether a page has changed. GitHub Pages lets browsers reuse one for ten minutes without asking, which mixes old pages with new ones after a deploy. Files in assets/ get a new name instead. */
const fresh = (url) => (url.startsWith('./assets/') ? url : new Request(url, { cache: 'no-cache' }));

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE.map(fresh))));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('shell-') && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
      // Pages from an older deploy can reload themselves (see src/shared/pwa.ts).
      .then(() => self.clients.matchAll({ includeUncontrolled: true }))
      .then((pages) => pages.forEach((page) => page.postMessage({ build: BUILD }))),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;

  // Pages: network first so deploys show up immediately; cache when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('./'))),
    );
    return;
  }

  // Everything else (hashed assets, pdf.js fonts/cmaps): cache first, fill runtime cache on miss.
  event.respondWith(
    caches.match(req, { ignoreVary: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(RUNTIME).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
