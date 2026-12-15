/**
 * Web apps (PWAs) inside Plokmin: parsing an app's address and manifest, remembering apps you
 * add, and how much a framed app may do. Pure except for loadApps/saveApps (localStorage).
 *
 * Safety: a framed page is sandboxed. Another site keeps its own origin, so it can't touch
 * Plokmin's data. A page on Plokmin's own origin (e.g. another app on the same github.io
 * domain) would share Plokmin's storage, so by default it runs as an anonymous origin with no
 * storage. Trusting it gives it its storage back (and with it, access to Plokmin's), which it
 * already has whenever you open it directly.
 */

export interface WebApp {
  v: 1;
  /** Where it opens (the manifest's start_url, else the address you gave). */
  url: string;
  name: string;
  /** Icon URL from the manifest, if any. */
  icon?: string;
  themeColor?: string;
  /** Same-origin apps only: run with storage. */
  trusted: boolean;
  addedAt: number;
}

/** "example.com/app" → https URL. Only http(s); throws with a hint otherwise. */
export function parseWebUrl(input: string, here: string): URL {
  const s = input.trim();
  if (!s) throw new Error('Give a web address, e.g. example.com');
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(s) || s.startsWith('/') || s.startsWith('.') ? s : `https://${s}`;
  let url: URL;
  try {
    url = new URL(withScheme, here);
  } catch {
    throw new Error(`“${s}” isn't a web address`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error('Only http and https pages can be opened');
  return url;
}

export const isSameOrigin = (url: string | URL, here: string) => new URL(url).origin === new URL(here).origin;

/** The iframe sandbox for a page (see the note at the top). */
export function sandboxFor(url: string | URL, here: string, trusted = false): string {
  const base = 'allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-downloads allow-modals';
  return isSameOrigin(url, here) && !trusted ? base : `${base} allow-same-origin`;
}

/** One line on what a framed page can and can't do, for under its title bar. */
export function describeSandbox(url: string | URL, here: string, trusted = false): string {
  if (!isSameOrigin(url, here)) return 'Runs as its own site, with its own storage (separate from the installed app). Blank? It may not allow embedding: open it in a new tab.';
  return trusted
    ? 'Trusted: same site as Plokmin, so it has its storage, and could read your PDFs and notes.'
    : 'Same site as Plokmin, so it runs without storage and can’t see your PDFs or notes. Trust it if it needs to save.';
}

/** The manifest link in a page's HTML, resolved against the page. Null if there is none. */
export function findManifestHref(html: string, pageUrl: string): string | null {
  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const rel = /\brel\s*=\s*["']?([^"'>\s]+)/i.exec(tag)?.[1];
    const href = /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    if (rel?.toLowerCase() === 'manifest' && href) return new URL(href[1] ?? href[2] ?? href[3] ?? '', pageUrl).href;
  }
  return null;
}

/** The page's <title>, for apps without a manifest. */
export function findTitle(html: string): string | null {
  const t = /<title[^>]*>([^<]*)<\/title>/i.exec(html)?.[1]?.trim();
  return t ? t.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"') : null;
}

/** Name, start URL, icon and colour from a web app manifest (fields resolved against its URL). */
export function parseManifest(raw: unknown, manifestUrl: string, fallbackUrl: string): Pick<WebApp, 'url' | 'name' | 'icon' | 'themeColor'> {
  const m = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const str = (k: string) => (typeof m[k] === 'string' && (m[k] as string).trim() ? (m[k] as string).trim() : undefined);
  const resolve = (u: string | undefined) => {
    try {
      return u ? new URL(u, manifestUrl).href : undefined;
    } catch {
      return undefined;
    }
  };
  // start_url must stay on the manifest's origin (the spec ignores it otherwise).
  const start = resolve(str('start_url'));
  const url = start && new URL(start).origin === new URL(manifestUrl).origin ? start : fallbackUrl;
  const icons = Array.isArray(m.icons) ? (m.icons as Record<string, unknown>[]).filter((i) => i && typeof i.src === 'string') : [];
  const size = (i: Record<string, unknown>) => Math.max(0, ...String(i.sizes ?? '').split(/\s+/).map((s) => (s === 'any' ? 512 : Number(s.split('x')[0]) || 0)));
  // The smallest icon that is still at least 48px, else the biggest.
  const sorted = [...icons].sort((a, b) => size(a) - size(b));
  const icon = sorted.find((i) => size(i) >= 48) ?? sorted.at(-1);
  return { url, name: str('short_name') ?? str('name') ?? new URL(url).host, icon: resolve(icon?.src as string | undefined), themeColor: str('theme_color') };
}

/** An app by name (exact, then prefix, then contains) or by address. */
export function findApp(apps: readonly WebApp[], query: string): WebApp | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  return (
    apps.find((a) => a.name.toLowerCase() === q) ??
    apps.find((a) => a.name.toLowerCase().startsWith(q)) ??
    apps.find((a) => a.name.toLowerCase().includes(q)) ??
    apps.find((a) => a.url.toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '') === q.replace(/^https?:\/\//, '').replace(/\/$/, '')) ??
    null
  );
}

export function sanitizeApps(raw: unknown): WebApp[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((a): a is WebApp => {
    if (!a || a.v !== 1 || typeof a.name !== 'string' || typeof a.url !== 'string') return false;
    try {
      return /^https?:$/.test(new URL(a.url).protocol);
    } catch {
      return false;
    }
  }).map((a) => ({ ...a, trusted: a.trusted === true }));
}

/** Adds or replaces (same address) an app; newest first. */
export function putApp(apps: readonly WebApp[], app: WebApp): WebApp[] {
  return [app, ...apps.filter((a) => a.url !== app.url)];
}

const KEY = 'plokmin:apps';
export function loadApps(): WebApp[] {
  try {
    return sanitizeApps(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
  } catch {
    return [];
  }
}
export function saveApps(apps: readonly WebApp[]): void {
  localStorage.setItem(KEY, JSON.stringify(apps));
}
