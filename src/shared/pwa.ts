/** How often a page that has gone out of date looks for a moment to reload. */
const TRY_MS = 3000;
/** A page can stay open for days, so it asks for news now and then. */
const ASK_MS = 10 * 60_000;

/**
 * Registers the site-wide service worker (production builds only; dev stays cache-free).
 * With `free`, a page left behind by a new deploy reloads itself, as soon as that says nobody would lose anything.
 */
export function registerServiceWorker(free?: () => boolean): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const { serviceWorker } = navigator;
  let waiting = false;
  if (free) {
    // The new service worker says which deploy it belongs to when it takes over.
    serviceWorker.addEventListener('message', (e: MessageEvent<{ build?: string } | null>) => {
      if (waiting || !e.data?.build || e.data.build === __BUILD__) return;
      waiting = true;
      const reload = () => free() && location.reload();
      reload();
      setInterval(reload, TRY_MS);
    });
  }
  window.addEventListener('load', async () => {
    try {
      const registration = await serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
      if (!free) return;
      const ask = () => void registration.update().catch(() => undefined); // offline
      setInterval(ask, ASK_MS);
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && ask());
    } catch (err) {
      console.warn('Service worker registration failed', err);
    }
  });
}
