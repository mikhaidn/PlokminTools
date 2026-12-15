import '../../src/design/index.css';
import './style.css';
import { $, h, modKey, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import { describeGrid, gridColumns, MAX_COLS, type GridSetting } from './layout.ts';
import { LazyRenderer, PageView } from './page-view.ts';
import { Pane } from './pane.ts';
import { VIEW_MODES, viewerCommands, viewerKeymap, type ViewerApi, type ViewMode } from './viewer-commands.ts';
import { skimView } from './skim.ts';
import { describeSandbox, findApp, loadApps, parseWebUrl, sandboxFor } from '../../src/shared/webapps.ts';
import { handedOff } from './handoff.ts';
import { joinBus } from '../../src/shared/bus.ts';
import { toolHref } from '../../src/tools.ts';
import { sha256 } from '../../src/shared/idb.ts';
import { loadPdf, type LoadedDoc } from './pdf.ts';
import { formatBytes, timeAgo, type PaneSnapshot, type Session } from './session.ts';
import { describeSession, findView, listNames, pushHistory, putView, removeView } from './views.ts';
import * as store from './store.ts';
import * as notesStore from '../../src/shared/notes/store.ts';
import { notesByPage, type Note } from '../../src/shared/notes/model.ts';
import { addDraft, renderMargin, type SaveCard } from './margin.ts';
import { click, emptySelection, selectAll, sortedSelection, type Selection } from './selection.ts';

const MAX_PANES = 8;
const MODE_KEY = 'plokmin:viewer-mode';

const ui = {
  sidebar: $('.sidebar'),
  docSelect: $<HTMLSelectElement>('#doc-select'),
  selCount: $('#sel-count'),
  clearSel: $<HTMLButtonElement>('#clear-sel'),
  openSel: $<HTMLButtonElement>('#open-sel'),
  rangeForm: $<HTMLFormElement>('#range-form'),
  rangeInput: $<HTMLInputElement>('#range-input'),
  thumbs: $('#thumbs'),
  empty: $('#empty'),
  panes: $('#panes'),
  fileInput: $<HTMLInputElement>('#file-input'),
  gridCols: $<HTMLSelectElement>('#grid-cols'),
  dropOverlay: $('#drop-overlay'),
  recent: $('#recent'),
  recentList: $<HTMLUListElement>('#recent-list'),
  views: $('#views'),
  viewsList: $<HTMLUListElement>('#views-list'),
  history: $('#history'),
  historyList: $<HTMLUListElement>('#history-list'),
  viewName: $('#view-name'),
  webPanel: $('#web-panel'),
  webHost: $('#web-host'),
  webNewTab: $<HTMLAnchorElement>('#web-newtab'),
  webHint: $('#web-hint'),
};

const state = {
  docs: [] as LoadedDoc[],
  /** First-page aspect ratio per doc, used to size placeholders before pages render. */
  aspects: new Map<string, number>(),
  activeDoc: null as LoadedDoc | null,
  selection: emptySelection as Selection,
  panes: [] as Pane[],
  activePane: null as Pane | null,
  thumbRenderer: null as LazyRenderer | null,
  /** Pages, Overlay (notes beside each page) or Skim (the notes, pages collapsed); all panes. */
  mode: (VIEW_MODES.find((m) => m === localStorage.getItem(MODE_KEY)) ?? 'pages') as ViewMode,
  /** Notes per page, per open file (from the notes database). */
  notes: new Map<string, Map<number, Note[]>>(),
  /** Name of the saved view this session came from, if any. */
  viewName: undefined as string | undefined,
};

const isPopout = new URLSearchParams(location.search).has('popout');
/** Debounces context messages on the bus (see shareContext, near the end). */
let contextTimer = 0;
document.querySelectorAll('[data-mod]').forEach((el) => (el.textContent = modKey));

// ---------- Documents ----------

// Opens are queued so files land in the order chosen, even if a later one parses faster.
let openQueue = Promise.resolve();
function openFiles(files: Iterable<File>): Promise<void> {
  const list = [...files];
  openQueue = openQueue.then(() => openFilesNow(list));
  return openQueue;
}

async function openFilesNow(files: File[]): Promise<void> {
  for (const file of files) {
    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      toast(`Skipped ${file.name}: not a PDF`);
      continue;
    }
    try {
      const doc = await addDoc(file.name, await file.arrayBuffer());
      openPane(doc, allPages(doc));
    } catch (err) {
      console.error(err);
      toast(`Couldn't open ${file.name}`);
    }
  }
}

async function addDoc(name: string, bytes: ArrayBuffer, knownHash?: string): Promise<LoadedDoc> {
  const hash = knownHash ?? (await sha256(bytes));
  const existing = state.docs.find((d) => d.hash === hash);
  if (existing) {
    setActiveDoc(existing);
    return existing; // same file opened twice: share one document
  }
  const doc = await loadPdf(name, bytes, hash);
  if (!isPopout) void store.rememberFile({ hash, name, numPages: doc.pdf.numPages, size: bytes.byteLength }, bytes).catch(console.warn);
  const first = (await doc.pdf.getPage(1)).getViewport({ scale: 1 });
  state.aspects.set(doc.id, first.width / first.height);
  state.docs.push(doc);
  ui.docSelect.append(h('option', { value: doc.id }, name));
  ui.docSelect.hidden = state.docs.length < 2;
  setActiveDoc(doc);
  void refreshNotes();
  return doc;
}

const allPages = (doc: LoadedDoc) => Array.from({ length: doc.pdf.numPages }, (_, i) => i + 1);

function setActiveDoc(doc: LoadedDoc): void {
  if (state.activeDoc === doc) return;
  state.activeDoc = doc;
  ui.docSelect.value = doc.id;
  state.selection = emptySelection;
  renderThumbs();
}

function removeDocIfUnused(doc: LoadedDoc): void {
  if (state.panes.some((p) => p.doc === doc)) return;
  state.docs = state.docs.filter((d) => d !== doc);
  ui.docSelect.querySelector(`option[value="${doc.id}"]`)?.remove();
  ui.docSelect.hidden = state.docs.length < 2;
  void doc.destroy();
  if (state.activeDoc === doc) {
    state.activeDoc = null;
    const next = state.docs.at(-1);
    if (next) setActiveDoc(next);
    else renderThumbs();
  }
}

// ---------- Thumbnails & selection ----------

function renderThumbs(): void {
  state.thumbRenderer?.disconnect();
  ui.thumbs.replaceChildren();
  const doc = state.activeDoc;
  ui.sidebar.hidden = !doc || isPopout;
  if (!doc) return updateSelectionUI();

  state.thumbRenderer = new LazyRenderer(ui.thumbs, '400px');
  const aspect = state.aspects.get(doc.id) ?? 0.77;
  for (const p of allPages(doc)) {
    const view = new PageView(doc.pdf, p, aspect);
    const btn = h(
      'button',
      { className: 'thumb', type: 'button', role: 'option', ariaLabel: `Page ${p}`, dataset: { page: String(p) } },
      view.el,
      h('span', { className: 'thumb-num' }, String(p)),
    );
    ui.thumbs.append(btn);
    state.thumbRenderer.observe(view);
  }
  updateSelectionUI();
  renderNoteDots();
}

function setSelection(sel: Selection): void {
  state.selection = sel;
  updateSelectionUI();
}

function updateSelectionUI(): void {
  const n = state.selection.selected.size;
  for (const el of ui.thumbs.children) {
    el.setAttribute('aria-selected', String(state.selection.selected.has(Number((el as HTMLElement).dataset.page))));
  }
  ui.selCount.textContent = n === 0 ? 'No pages selected' : `${n} page${n === 1 ? '' : 's'} selected`;
  ui.clearSel.hidden = n === 0;
  ui.openSel.disabled = n === 0;
}

ui.thumbs.addEventListener('click', (e) => {
  const thumb = (e.target as Element).closest<HTMLElement>('.thumb');
  if (!thumb) return;
  const page = Number(thumb.dataset.page);
  const mods = { toggle: e.metaKey || e.ctrlKey, range: e.shiftKey };
  setSelection(click(state.selection, page, mods));
  // Plain click also jumps the active pane to that page, when it shows it.
  if (!mods.toggle && !mods.range && state.activePane?.doc === state.activeDoc) state.activePane?.scrollToPage(page);
});

ui.thumbs.addEventListener('dblclick', (e) => {
  const thumb = (e.target as Element).closest<HTMLElement>('.thumb');
  if (thumb && state.activeDoc) openPane(state.activeDoc, [Number(thumb.dataset.page)]);
});

// Sidebar buttons, the range form and the document picker run commands via data-cmd
// (see index.html and installPalette).

// ---------- Panes ----------

function openPane(doc: LoadedDoc, pages: number[]): Pane | undefined {
  if (state.panes.length >= MAX_PANES) {
    toast(`Up to ${MAX_PANES} panes — close one first`);
    return;
  }
  const pane = new Pane(doc, pages, state.aspects.get(doc.id) ?? 0.77, { onFocus: focusPane, onChange: scheduleSave }, { popout: isPopout });
  state.panes.push(pane);
  ui.panes.append(pane.el);
  applyGrid();
  applyMode(pane);
  focusPane(pane);
  ui.empty.hidden = true;
  scheduleSave();
  return pane;
}

function focusPane(pane: Pane): void {
  if (state.activePane === pane) return;
  state.activePane?.setActive(false);
  state.activePane = pane;
  pane.setActive(true);
  setActiveDoc(pane.doc);
  scheduleSave();
}

function closePane(pane: Pane): void {
  pane.destroy();
  state.panes = state.panes.filter((p) => p !== pane);
  applyGrid();
  if (state.activePane === pane) {
    state.activePane = null;
    const next = state.panes.at(-1);
    if (next) focusPane(next);
  }
  removeDocIfUnused(pane.doc);
  ui.empty.hidden = state.panes.length > 0;
  if (!state.panes.length) void renderRecent();
  scheduleSave();
}

let gridSetting: GridSetting = 0;

// Columns dropdown: Auto, 1 (stacked), then 2…MAX_COLS.
for (let n = 2; n <= MAX_COLS; n++) ui.gridCols.append(h('option', { value: String(n) }, String(n)));

/** Pane grid: 0 = auto (all panes side by side), n = n columns, wrapping into rows. */
function setGridCols(setting: GridSetting): void {
  gridSetting = setting;
  if (!ui.gridCols.querySelector(`option[value="${setting}"]`)) {
    ui.gridCols.append(h('option', { value: String(setting) }, describeGrid(setting)));
  }
  ui.gridCols.value = String(setting);
  localStorage.setItem('pdf-viewer:grid-cols', String(setting));
  applyGrid();
  scheduleSave();
}

function applyGrid(): void {
  ui.panes.style.setProperty('--cols', String(gridColumns(gridSetting, state.panes.length)));
  state.panes.forEach((p, i) => p.setNumber(i + 1));
}

setGridCols(Number(localStorage.getItem('pdf-viewer:grid-cols') ?? 0) || 0);

// ---------- Pop-out windows (multi-monitor) ----------
// The opener keeps the bytes; the popup asks for them once it has loaded.

const pendingPopouts = new Map<string, { doc: LoadedDoc; view: PaneSnapshot }>();

function popout(pane: Pane): void {
  const token = Math.random().toString(36).slice(2);
  pendingPopouts.set(token, { doc: pane.doc, view: pane.snapshot() });
  const win = window.open(`${location.pathname}?popout=${token}`, `pdf-${token}`, 'popup,width=900,height=1000');
  if (!win) {
    pendingPopouts.delete(token);
    return toast('Pop-up blocked by the browser');
  }
  closePane(pane);
}

window.addEventListener('message', async (e) => {
  if (e.origin !== location.origin) return;
  const msg = e.data as { type?: string; token?: string; name?: string; bytes?: ArrayBuffer; view?: PaneSnapshot };
  if (msg.type === 'popout-ready' && msg.token && pendingPopouts.has(msg.token)) {
    const { doc, view } = pendingPopouts.get(msg.token)!;
    pendingPopouts.delete(msg.token);
    (e.source as Window).postMessage({ type: 'popout-data', name: doc.name, bytes: doc.bytes, view }, location.origin);
  } else if (msg.type === 'popout-data' && isPopout && msg.bytes && msg.name && msg.view) {
    const doc = await addDoc(msg.name, msg.bytes);
    document.title = `${msg.name} · PDF Viewer`;
    // Same view as the pane it came from: zoom, pages per row and position.
    const pane = openPane(doc, msg.view.pages);
    await new Promise(requestAnimationFrame);
    pane?.restoreView(msg.view);
  }
});

if (isPopout) {
  document.body.classList.add('is-popout');
  ui.empty.hidden = true;
  const opener = window.opener as Window | null;
  if (opener) opener.postMessage({ type: 'popout-ready', token: new URLSearchParams(location.search).get('popout') }, location.origin);
  else location.replace(location.pathname);
}

// ---------- File input, drag & drop, OS "Open with" ----------

const pickFiles = () => ui.fileInput.click();
ui.fileInput.addEventListener('change', () => {
  if (ui.fileInput.files) void openFiles([...ui.fileInput.files]);
  ui.fileInput.value = '';
});

let dragDepth = 0;
window.addEventListener('dragenter', (e) => {
  if (!e.dataTransfer?.types.includes('Files')) return;
  dragDepth++;
  ui.dropOverlay.hidden = false;
});
window.addEventListener('dragleave', () => {
  if (--dragDepth <= 0) ui.dropOverlay.hidden = true;
});
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragDepth = 0;
  ui.dropOverlay.hidden = true;
  if (e.dataTransfer?.files.length) void openFiles([...e.dataTransfer.files]);
});

// Installed PWA: files opened via the OS ("Open with…") arrive through the Launch Queue API.
interface LaunchParams {
  files: FileSystemFileHandle[];
}
const launchQueue = (window as unknown as { launchQueue?: { setConsumer(cb: (p: LaunchParams) => void): void } }).launchQueue;
launchQueue?.setConsumer(async ({ files }) => {
  if (files.length) await openFiles(await Promise.all(files.map((f) => f.getFile())));
});

// ---------- Keyboard ----------
// Shortcuts are data (viewerKeymap in viewer-commands.ts); installPalette runs them.

// ---------- Session: save continuously, restore on load ----------

let restoring = false;
let saveTimer = 0;

function scheduleSave(): void {
  shareContext();
  if (isPopout || restoring) return;
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveNow, 400);
}

function currentSession(): Session {
  return {
    version: 1,
    panes: state.panes.map((p) => p.snapshot()),
    activePane: Math.max(0, state.panes.indexOf(state.activePane!)),
    gridCols: gridSetting,
    savedAt: Date.now(),
    ...(state.viewName ? { name: state.viewName } : {}),
  };
}

function saveNow(): void {
  clearTimeout(saveTimer);
  void store.saveSession(currentSession()).catch(console.warn);
}

// Don't lose the last few hundred ms of changes when the tab closes or reloads.
window.addEventListener('pagehide', () => {
  if (!isPopout && !restoring && saveTimer) saveNow();
});

/** Loads a stored file (once) and returns the open document for it. */
async function docFromStore(hash: string): Promise<LoadedDoc | null> {
  const open = state.docs.find((d) => d.hash === hash);
  if (open) return open;
  const file = await store.loadFile(hash);
  return file ? addDoc(file.meta.name, file.bytes, hash) : null;
}

async function restoreSession(): Promise<void> {
  const session = await store.loadSession().catch(() => null);
  if (!session?.panes.length) return void renderRecent();
  // Pane columns are a preference (localStorage, written instantly), not session state.
  const n = await applySession(session);
  if (n) toast(`Restored ${n} pane${n === 1 ? '' : 's'}${session.name ? ` of “${session.name}”` : ''} · new-session to start fresh`);
}

function setViewName(name: string | undefined): void {
  state.viewName = name;
  ui.viewName.textContent = name ?? '';
  ui.viewName.hidden = !name;
  document.title = name ? `${name} · PDF Viewer` : 'PDF Viewer · Plokmin Tools';
}

/** Opens a session's panes (into an empty workspace) and restores their views. Returns panes opened. */
async function applySession(session: Session): Promise<number> {
  restoring = true;
  setViewName(session.name);
  try {
    const restored: { pane: Pane; snap: Session['panes'][number] }[] = [];
    for (const snap of session.panes) {
      const doc = await docFromStore(snap.hash);
      const pages = doc ? snap.pages.filter((p) => p <= doc.pdf.numPages) : [];
      const pane = doc && pages.length ? openPane(doc, pages) : undefined;
      if (pane) restored.push({ pane, snap });
    }
    // Apply zoom / scroll once panes have their final size.
    await new Promise(requestAnimationFrame);
    for (const { pane, snap } of restored) pane.restoreView(snap);
    const active = restored[session.activePane]?.pane ?? restored.at(-1)?.pane;
    if (active) focusPane(active);
    if (!restored.length) void renderRecent();
    return restored.length;
  } finally {
    restoring = false;
    scheduleSave();
  }
}

/** Closes every pane, first remembering where you were in history (so `back` can return). */
async function leaveSession(): Promise<void> {
  await store.saveHistory(pushHistory(await store.loadHistory(), currentSession()));
  [...state.panes].forEach(closePane);
  setViewName(undefined);
}

async function openSession(session: Session): Promise<number> {
  await leaveSession();
  if (session.gridCols !== gridSetting) setGridCols(session.gridCols);
  const n = await applySession(session);
  if (!n) throw new Error('None of its files are stored any more — open them again');
  return n;
}

async function fileNames(): Promise<Map<string, { name: string; numPages: number }>> {
  const names = new Map<string, { name: string; numPages: number }>((await store.recentFiles()).map((f) => [f.hash, f]));
  for (const d of state.docs) names.set(d.hash, { name: d.name, numPages: d.pdf.numPages });
  return names;
}

async function renderViews(): Promise<void> {
  if (isPopout) return;
  const [views, history, names] = await Promise.all([store.loadViews(), store.loadHistory(), fileNames()]).catch(() => [[], [], new Map()] as const);
  const item = (title: string, desc: string, cmd: string) =>
    h('li', { className: 'list-item' }, h('a', { className: 'list-link', href: '#', dataset: { cmd } }, h('span', { className: 'list-body' }, h('span', { className: 'list-title' }, title), h('span', { className: 'list-desc' }, desc))));
  ui.views.hidden = !views.length;
  ui.viewsList.replaceChildren(...views.map((v) => item(v.name, `${describeSession(v, names)} · ${timeAgo(v.savedAt)}`, `open-view ${v.name}`)));
  ui.history.hidden = !history.length;
  ui.historyList.replaceChildren(...history.map((s, i) => item(describeSession(s, names), timeAgo(s.savedAt), `back ${i + 1}`)));
}

async function openView(query: string): Promise<string> {
  const view = findView(await store.loadViews(), query);
  const n = await openSession(view);
  return `Opened “${view.name}” · ${n} pane${n === 1 ? '' : 's'}`;
}

async function openHistory(n: number): Promise<string> {
  const history = await store.loadHistory();
  const s = history[n - 1];
  if (!s) throw new Error(history.length ? `Earlier sessions go back 1–${history.length}` : 'No earlier sessions yet');
  // Opening an earlier session takes it out of history; the one you leave goes in.
  await store.saveHistory(history.filter((_, i) => i !== n - 1));
  await openSession(s);
  return `Back to ${describeSession(s, await fileNames())}`;
}


async function renderRecent(): Promise<void> {
  if (isPopout) return;
  void renderViews();
  const files = await store.recentFiles().catch(() => []);
  ui.recent.hidden = !files.length;
  ui.recentList.replaceChildren(
    ...files.map((f) =>
      h(
        'li',
        { className: 'list-item' },
        h(
          'a',
          { className: 'list-link', href: '#', dataset: { cmd: `reopen ${f.name}` } },
          h('span', { className: 'list-icon' }, '📄'),
          h('span', { className: 'list-body' }, h('span', { className: 'list-title' }, f.name), h('span', { className: 'list-desc' }, `${f.numPages} pages · ${formatBytes(f.size)} · ${timeAgo(f.lastOpened)}`)),
        ),
      ),
    ),
  );
}

async function reopen(hash: string): Promise<void> {
  const doc = await docFromStore(hash);
  if (!doc) return void toast('That file is no longer stored — open it again');
  openPane(doc, allPages(doc));
}


// ---------- Notes on the PDF: dots on thumbnails, margin cards in Overlay mode ----------
// The notes database is the notes app's; a PDF's notes live in its buffer (one per PDF), so a
// card edited here is a paragraph edited there, and the other way round.

async function refreshNotes(): Promise<void> {
  const all = await notesStore.allNotes();
  state.notes = new Map(state.docs.map((d) => [d.hash, notesByPage(all, d.hash)]));
  renderNoteDots();
  state.panes.forEach(renderMargins);
}
notesStore.onNotesChanged(() => void refreshNotes());

function renderNoteDots(): void {
  const byPage = state.activeDoc ? state.notes.get(state.activeDoc.hash) : undefined;
  for (const el of ui.thumbs.children) {
    const n = byPage?.get(Number((el as HTMLElement).dataset.page))?.length ?? 0;
    el.toggleAttribute('data-notes', n > 0);
    el.setAttribute('aria-label', `Page ${(el as HTMLElement).dataset.page}${n ? ` · ${n} note${n === 1 ? '' : 's'}` : ''}`);
  }
}

function saveCard(doc: LoadedDoc): SaveCard {
  return async (page, id, text) => {
    const saved = id ? await notesStore.editNote(id, text) : await notesStore.addNote({ file: doc.hash, name: doc.name, page }, text);
    void refreshNotes();
    return saved?.id ?? null;
  };
}

/** Fills the pane's margins (Overlay) or outline (Skim) from the notes. */
function renderMargins(pane: Pane): void {
  const byPage = state.notes.get(pane.doc.hash) ?? new Map<number, Note[]>();
  const save = saveCard(pane.doc);
  if (pane.isOverlay) for (const p of pane.pages) renderMargin(pane.margin(p)!, p, byPage.get(p) ?? [], save);
  // Rebuilding the outline would blur a card you're typing in: it catches up next time.
  if (state.mode === 'skim' && !pane.el.querySelector('.pane-skim')?.contains(document.activeElement)) {
    pane.setSkim(skimView(pane.doc, pane.pages, byPage, state.aspects.get(pane.doc.id) ?? 0.77, save));
  }
}

function applyMode(pane: Pane): void {
  pane.setOverlay(state.mode === 'overlay');
  if (state.mode !== 'skim' && pane.isSkim) pane.setSkim(null);
  renderMargins(pane);
}

function setMode(mode: ViewMode): void {
  state.mode = mode;
  localStorage.setItem(MODE_KEY, mode);
  state.panes.forEach(applyMode);
}

// ---------- Web panel: another site or app beside your PDFs (sandboxed iframe) ----------

const WEB_KEY = 'plokmin:viewer-web';

/** Opens an address, or an app saved in the Apps tool (by name), in the panel beside the panes. */
function openWeb(address: string): string {
  const app = findApp(loadApps(), address);
  const url = app ? new URL(app.url) : parseWebUrl(address, location.href);
  const trusted = app?.trusted ?? false;
  // A fresh iframe each time: the sandbox has to be in place before the page loads.
  const frame = h('iframe', { className: 'web-frame', title: app?.name ?? url.host, referrerPolicy: 'no-referrer', src: 'about:blank' });
  frame.setAttribute('sandbox', sandboxFor(url, location.href, trusted));
  frame.setAttribute('allow', 'fullscreen; clipboard-write');
  ui.webPanel.querySelector('iframe')?.remove();
  ui.webPanel.append(frame);
  frame.src = url.href;
  ui.webHost.textContent = app?.name ?? url.host + (url.pathname === '/' ? '' : url.pathname);
  ui.webHost.title = url.href;
  ui.webNewTab.href = url.href;
  ui.webHint.textContent = describeSandbox(url, location.href, trusted);
  ui.webPanel.hidden = false;
  if (!isPopout) localStorage.setItem(WEB_KEY, app?.name ?? url.href);
  return `Opened ${app?.name ?? url.host}`;
}

function closeWeb(): boolean {
  if (ui.webPanel.hidden) return false;
  ui.webPanel.hidden = true;
  ui.webPanel.querySelector('iframe')?.remove();
  localStorage.removeItem(WEB_KEY);
  return true;
}

const lastWeb = isPopout ? null : localStorage.getItem(WEB_KEY);
if (lastWeb) {
  try {
    openWeb(lastWeb);
  } catch {
    localStorage.removeItem(WEB_KEY);
  }
}

// ---------- Commands (⌘K palette; also runnable from notes) ----------
// The commands themselves live in viewer-commands.ts; this is the viewer they drive.

const api: ViewerApi = {
  pickFiles,
  activeDoc: () => (state.activeDoc ? { name: state.activeDoc.name, numPages: state.activeDoc.pdf.numPages } : null),
  switchDoc: (query) => {
    const q = query.toLowerCase();
    const doc = state.docs.find((d) => d.id === query) ?? state.docs.find((d) => d.name.toLowerCase() === q) ?? state.docs.find((d) => d.name.toLowerCase().includes(q));
    if (!doc) return false;
    const pane = state.panes.find((p) => p.doc === doc);
    if (pane) focusPane(pane);
    else setActiveDoc(doc);
    return true;
  },
  openDocCount: () => state.docs.length,
  selection: () => sortedSelection(state.selection),
  setSelection: (pages) => setSelection(pages.length ? selectAll(pages) : emptySelection),
  revealThumb: (page) => ui.thumbs.querySelector(`[data-page="${page}"]`)?.scrollIntoView({ block: 'nearest' }),

  paneCount: () => state.panes.length,
  pane: (ref) => (ref === undefined ? state.activePane : (state.panes[ref - 1] ?? null)),
  activePaneNumber: () => state.panes.indexOf(state.activePane!) + 1,
  focusPane: (pane) => focusPane(pane as Pane),
  openPane: (pages) => void (state.activeDoc && openPane(state.activeDoc, pages)),
  closePane: (pane) => closePane(pane as Pane),
  closeAll: () => [...state.panes].forEach(closePane),
  popout: (pane) => popout(pane as Pane),
  setGridCols,

  newSession: leaveSession,
  viewName: () => state.viewName,
  saveView: async (name) => {
    const views = await store.loadViews();
    const existed = views.some((v) => v.name.toLowerCase() === name.toLowerCase());
    setViewName(name);
    await store.saveViews(putView(views, currentSession(), name));
    saveNow();
    return existed;
  },
  updateView: async () => {
    if (!state.viewName) throw new Error('Not in a saved view — try: save-view <name>');
    await store.saveViews(putView(await store.loadViews(), currentSession(), state.viewName));
  },
  openView,
  listViews: async () => listNames(await store.loadViews()),
  deleteView: async (query) => {
    const views = await store.loadViews();
    const view = findView(views, query);
    await store.saveViews(removeView(views, view.name));
    if (state.viewName === view.name) setViewName(undefined);
    saveNow();
    void renderViews();
    return `Deleted view “${view.name}”`;
  },
  back: openHistory,
  reopen: async (query) => {
    const q = query.toLowerCase();
    const files = await store.recentFiles();
    const f = files.find((r) => r.name.toLowerCase() === q) ?? files.find((r) => r.name.toLowerCase().includes(q));
    if (!f) throw new Error(`No recent file matches "${query}"`);
    await reopen(f.hash);
  },
  clearRecent: async () => {
    await store.clearRecent();
    await renderRecent();
  },
  openNotes: (annotate) => {
    const url = new URL(toolHref('notes'), location.href);
    if (annotate && bus) url.searchParams.set('pair', bus.self.id);
    const w = Math.min(560, Math.round(screen.availWidth / 3));
    const win = window.open(url, annotate ? `notes-${bus?.self.id}` : 'plokmin-notes', `popup,width=${w},height=${screen.availHeight},left=${screen.availWidth - w},top=0`);
    if (!win) throw new Error('Pop-up blocked by the browser');
  },
  mode: () => state.mode,
  setMode,
  openWeb,
  closeWeb,
  addNote: async (p, page, text, to) => {
    const pane = p as Pane;
    const note = await notesStore.addNote({ file: pane.doc.hash, name: pane.doc.name, page, to }, text);
    const buffer = await notesStore.getBuffer(note.buffer!.id);
    await refreshNotes();
    return `Added ${to ? `a chapter on pp. ${page}–${to}` : `a note on p. ${page}`} to “${buffer?.name ?? 'notes'}”`;
  },
  draftNote: (p, page) => {
    const pane = p as Pane;
    if (state.mode !== 'overlay') setMode('overlay');
    pane.scrollToPage(page);
    addDraft(pane.margin(page)!, page, saveCard(pane.doc));
  },
};

const commands = viewerCommands(api);

const palette = installPalette(commands, {
  keymap: viewerKeymap,
  when: (cond) => (cond === 'doc' ? !!state.activeDoc : cond === 'selection' ? state.selection.selected.size > 0 : cond === 'pane' ? !!state.activePane : false),
  // Controls inside a pane act on that pane.
  contextFor: (el, source) => {
    const i = state.panes.findIndex((p) => p.el.contains(el));
    return i >= 0 ? { source, pane: i + 1 } : { source };
  },
  describeContext: (ctx) => {
    const pane = ctx.pane === undefined ? state.activePane : state.panes[ctx.pane - 1];
    if (!pane) return ctx.pane ? `No pane ${ctx.pane}` : '';
    return `→ pane ${state.panes.indexOf(pane) + 1} · ${pane.doc.name} · ${pane.positionText}`;
  },
});

if (!isPopout) void openQueue.then(restoreSession).then(openHandedOff);

/** Files picked on another page (⌘O on the home page) arrive as #open=<hash>. */
async function openHandedOff(): Promise<void> {
  const hashes = handedOff(location.hash);
  if (!hashes.length) return;
  history.replaceState(null, '', location.pathname + location.search);
  for (const hash of hashes) {
    const doc = await docFromStore(hash);
    if (doc) openPane(doc, allPages(doc));
    else toast("Couldn't find that file — open it again");
  }
}

registerServiceWorker();

// ---------- The Plokmin bus: other windows (the notes app) see where you are and send commands ----------

const bus = joinBus('pdf-viewer');
bus?.serve(palette.registry);
/** Tells other windows what you're reading, at most every 200 ms. */
function shareContext(): void {
  clearTimeout(contextTimer);
  contextTimer = window.setTimeout(() => {
    const pane = state.activePane;
    bus?.setContext(pane ? { file: pane.doc.hash, name: pane.doc.name, page: pane.snapshot().page, pages: pane.doc.pdf.numPages, pane: state.panes.indexOf(pane) + 1 } : null);
  }, 200);
}
// A newcomer (e.g. a notes window that just opened) gets the current context straight away.
bus?.onChange(() => {
  if (bus.peers.size !== knownPeers) {
    knownPeers = bus.peers.size;
    shareContext();
  }
});
let knownPeers = 0;
window.addEventListener('focus', shareContext);

// Exposed for e2e tests and console debugging.
Object.assign(window, { __pdfViewer: { state, openFiles, setGridCols, palette, bus, refreshNotes } });
