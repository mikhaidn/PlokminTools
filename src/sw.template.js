// Generated into dist/sw.js at build time (see vite.config.ts). Plain JS, no bundling.
const VERSION = '__VERSION__';
const BUILD = __BUILD__;
const SHELL = `shell-${VERSION}`;
const RUNTIME = 'runtime-v1';
const PRECACHE = __PRECACHE__;
/** The part of it that the Game Lobby's own page needs, without the games. */
const LOBBY = __LOBBY__;
const urlOf = (file) => new URL(file, location.href).href;
/** These go with the deploy they came from. */
const OURS = new Set(PRECACHE.map(urlOf));

/** Asks the server whether a page has changed. GitHub Pages lets browsers reuse one for ten minutes without asking, which mixes old pages with new ones after a deploy. Files in assets/ get a new name instead. */
const fresh = (url) => (url.startsWith('./assets/') ? url : new Request(url, { cache: 'no-cache' }));

/** A big screen only gets the lobby, and then each game as somebody opens it. It is often a weak TV, with little room, and phones need the internet to join it anyway. */
async function firstFiles() {
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  return pages.some((page) => page.url.startsWith(urlOf('./tools/lobby/'))) ? LOBBY : PRECACHE;
}

self.addEventListener('install', (event) => {
  event.waitUntil(Promise.all([caches.open(SHELL), firstFiles()]).then(([c, files]) => c.addAll(files.map(fresh))));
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

  // Everything else (hashed assets, pdf.js fonts/cmaps): cache first, and kept on a miss.
  event.respondWith(
    caches.match(req, { ignoreVary: true }).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(OURS.has(req.url) ? SHELL : RUNTIME).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
