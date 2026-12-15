import '../../src/design/index.css';
import './style.css';
import { $, h, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import type { Command } from '../../src/shared/commands.ts';
import { joinBus } from '../../src/shared/bus.ts';
import { toolHref } from '../../src/tools.ts';
import {
  describeSandbox,
  findApp,
  findManifestHref,
  findTitle,
  isSameOrigin,
  loadApps,
  parseManifest,
  parseWebUrl,
  putApp,
  sandboxFor,
  sanitizeApps,
  saveApps,
  type WebApp,
} from '../../src/shared/webapps.ts';

const ui = {
  list: $<HTMLUListElement>('#app-list'),
  stage: $('#stage'),
  empty: $('#apps-empty'),
  hint: $('#frame-hint'),
  name: $('#app-name'),
  trust: $<HTMLButtonElement>('#trust-btn'),
  beside: $<HTMLButtonElement>('#beside-btn'),
  newTab: $<HTMLAnchorElement>('#newtab'),
  importInput: $<HTMLInputElement>('#import-input'),
};

const LAST = 'plokmin:apps-last';
/** The viewer's side panel opens this on load (see the pdf-viewer's web panel). */
const VIEWER_WEB = 'plokmin:viewer-web';

const state = {
  apps: loadApps(),
  current: null as WebApp | null,
};

const bus = joinBus('apps');

// ---------- Adding: read the app's manifest when the site lets us ----------

/**
 * Reads name, start page and icon from the app's manifest. Works for apps on Plokmin's own site
 * and for sites that allow cross-origin reads (CORS); anything else is added by address alone.
 */
async function describe(url: URL): Promise<{ app: Pick<WebApp, 'url' | 'name' | 'icon' | 'themeColor'>; read: boolean }> {
  const fallback = { url: url.href, name: url.host + (url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '')) };
  try {
    const page = await fetch(url, { credentials: 'omit' });
    if (!page.ok) throw new Error(String(page.status));
    const html = await page.text();
    const href = findManifestHref(html, page.url || url.href);
    if (!href) return { app: { ...fallback, name: findTitle(html) ?? fallback.name }, read: false };
    const manifest = await fetch(href, { credentials: 'omit' }).then((r) => (r.ok ? r.json() : null));
    return { app: parseManifest(manifest, href, url.href), read: !!manifest };
  } catch {
    return { app: fallback, read: false };
  }
}

async function add(address: string): Promise<string> {
  const url = parseWebUrl(address, location.href);
  const { app, read } = await describe(url);
  const existing = state.apps.find((a) => a.url === app.url);
  const entry: WebApp = { v: 1, ...app, trusted: existing?.trusted ?? false, addedAt: existing?.addedAt ?? Date.now() };
  state.apps = putApp(state.apps, entry);
  saveApps(state.apps);
  open(entry);
  return read ? `Added ${entry.name}` : `Added ${entry.name} by address (its site doesn't share its manifest)`;
}

// ---------- Showing an app ----------

function open(app: WebApp | null): void {
  state.current = app;
  ui.stage.querySelector('iframe')?.remove();
  ui.empty.hidden = !!app;
  ui.hint.hidden = !app;
  ui.name.hidden = !app;
  ui.beside.hidden = !app;
  ui.newTab.hidden = !app;
  ui.trust.hidden = !app || !isSameOrigin(app.url, location.href);
  if (app) {
    // A fresh iframe each time: the sandbox has to be in place before the page loads.
    const frame = h('iframe', { className: 'apps-frame', title: app.name, referrerPolicy: 'no-referrer' });
    frame.setAttribute('sandbox', sandboxFor(app.url, location.href, app.trusted));
    frame.setAttribute('allow', 'fullscreen; clipboard-write');
    frame.src = app.url;
    ui.stage.append(frame);
    ui.hint.textContent = describeSandbox(app.url, location.href, app.trusted);
    ui.name.textContent = app.name;
    ui.newTab.href = app.url;
    ui.trust.textContent = app.trusted ? 'Untrust' : 'Trust';
    ui.trust.dataset.cmd = app.trusted ? 'untrust' : 'trust';
    ui.trust.title = app.trusted ? 'Run it without storage again' : 'Give it its storage (it could then read your PDFs and notes)';
    localStorage.setItem(LAST, app.url);
    document.title = `${app.name} · Apps`;
  } else {
    localStorage.removeItem(LAST);
    document.title = 'Apps · Plokmin Tools';
  }
  renderList();
}

function renderList(): void {
  ui.list.hidden = !state.apps.length;
  ui.list.replaceChildren(
    ...state.apps.map((a) => {
      const icon = a.icon ? h('img', { src: a.icon, alt: '', width: 24, height: 24, referrerPolicy: 'no-referrer' }) : a.name.slice(0, 1).toUpperCase();
      return h(
        'li',
        { className: 'list-item' },
        h(
          'a',
          { className: 'list-link', href: '#', dataset: { cmd: `app ${a.name}` }, ariaCurrent: String(state.current?.url === a.url), title: a.url },
          h('span', { className: 'list-icon' }, icon),
          h('span', { className: 'list-body' }, h('span', { className: 'list-title' }, a.name), h('span', { className: 'list-desc' }, new URL(a.url).host + (a.trusted ? ' · trusted' : ''))),
        ),
      );
    }),
  );
}

function need(query: string): WebApp {
  const app = query.trim() ? findApp(state.apps, query) : state.current;
  if (!app) throw new Error(query.trim() ? `No app matches “${query}” — add it with: add <address>` : 'Open an app first');
  return app;
}

function setTrust(app: WebApp, trusted: boolean): string {
  if (!isSameOrigin(app.url, location.href)) throw new Error(`${app.name} is on another site, so it already has its own storage and can't see Plokmin's`);
  const next = { ...app, trusted };
  state.apps = state.apps.map((a) => (a.url === app.url ? next : a));
  saveApps(state.apps);
  if (state.current?.url === app.url) open(next);
  else renderList();
  return trusted ? `Trusted ${app.name}: it has its storage, and could read your PDFs and notes` : `${app.name} runs without storage again`;
}

function download(name: string, text: string): void {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

ui.importInput.addEventListener('change', async () => {
  const file = ui.importInput.files?.[0];
  ui.importInput.value = '';
  if (!file) return;
  try {
    const raw = JSON.parse(await file.text());
    // Imported apps are never trusted: trust is yours to give on this device.
    const incoming = sanitizeApps(Array.isArray(raw) ? raw : raw?.apps).map((a) => ({ ...a, trusted: false }));
    if (!incoming.length) throw new Error('No apps in that file');
    for (const a of [...incoming].reverse()) if (!state.apps.some((x) => x.url === a.url)) state.apps = putApp(state.apps, a);
    saveApps(state.apps);
    renderList();
    toast(`Imported ${incoming.length} app${incoming.length === 1 ? '' : 's'}`);
  } catch (err) {
    toast(err instanceof SyntaxError ? 'That file isn’t JSON' : (err as Error).message);
  }
});

// ---------- Commands ----------

const commands: Command[] = [
  { id: 'add', title: 'Add a web app by its address and open it', aliases: ['load'], args: '<address>', run: (a) => add(a) },
  { id: 'app', title: 'Open one of your apps', args: '<app>', run: (a) => void open(need(a)) },
  {
    id: 'beside',
    title: 'Open an app in the PDF Viewer’s side panel',
    args: '[app]',
    argsOptional: true,
    run: async (a) => {
      const app = need(a);
      const viewer = bus?.last('pdf-viewer');
      if (viewer) {
        const r = await bus!.run(viewer.ref.id, `web ${app.name}`);
        if (!r.ok) throw new Error(r.message ?? 'The viewer refused');
        return `Opened ${app.name} beside ${viewer.context?.name ?? 'the PDF'}`;
      }
      localStorage.setItem(VIEWER_WEB, app.name);
      location.href = toolHref('pdf-viewer');
    },
  },
  { id: 'trust', title: 'Give an app on Plokmin’s own site its storage', args: '[app]', argsOptional: true, run: (a) => setTrust(need(a), true) },
  { id: 'untrust', title: 'Run an app without storage again', args: '[app]', argsOptional: true, run: (a) => setTrust(need(a), false) },
  {
    id: 'remove',
    title: 'Remove an app from the list',
    args: '[app]',
    argsOptional: true,
    run: (a) => {
      const app = need(a);
      state.apps = state.apps.filter((x) => x.url !== app.url);
      saveApps(state.apps);
      if (state.current?.url === app.url) open(null);
      else renderList();
      return `Removed ${app.name}`;
    },
  },
  {
    id: 'apps',
    title: 'List your apps',
    run: () => (state.apps.length ? `Apps: ${state.apps.map((a) => a.name).join(', ')}` : 'No apps yet — add one with: add <address>'),
  },
  {
    id: 'export',
    title: 'Download your app list as JSON',
    run: () => {
      if (!state.apps.length) throw new Error('No apps to export');
      download(`plokmin-apps-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ apps: state.apps.map(({ trusted: _t, ...a }) => a) }, null, 2));
      return `Exported ${state.apps.length} app${state.apps.length === 1 ? '' : 's'}`;
    },
  },
  { id: 'import', title: 'Add apps from an exported list', gesture: true, run: () => ui.importInput.click() },
  { id: 'close', title: 'Close the open app', enabled: () => !!state.current, run: () => void open(null) },
];

const palette = installPalette(commands);
bus?.serve(palette.registry);

// Reopen the last app; ?add=<address> adds one (e.g. from a bookmark or another tool).
const params = new URLSearchParams(location.search);
const toAdd = params.get('add');
if (toAdd) {
  history.replaceState(null, '', location.pathname);
  add(toAdd).then(toast, (err: Error) => toast(err.message));
} else {
  const last = localStorage.getItem(LAST);
  const app = last ? state.apps.find((a) => a.url === last) : null;
  if (app) open(app);
  else renderList();
}

registerServiceWorker();
Object.assign(window, { __apps: { state, palette } });
