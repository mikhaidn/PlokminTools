import '../../src/design/index.css';
import './style.css';
import type { Command } from '../../src/shared/commands.ts';
import { $, h, modKey, shortcut, toast } from '../../src/shared/dom.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import { describeGrid, gridColumns, MAX_COLS, parseGridSetting, parseZoom, type GridSetting } from './layout.ts';
import { describePages, parsePageRanges } from './pages.ts';
import { LazyRenderer, PageView } from './page-view.ts';
import { Pane } from './pane.ts';
import { sha256 } from '../../src/shared/idb.ts';
import { loadPdf, type LoadedDoc } from './pdf.ts';
import { formatBytes, timeAgo, type PaneSnapshot, type Session } from './session.ts';
import { cleanName, describeSession, findView, listNames, pushHistory, putView, removeView } from './views.ts';
import * as store from './store.ts';
import { click, emptySelection, selectAll, sortedSelection, type Selection } from './selection.ts';

const MAX_PANES = 8;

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
  /** Name of the saved view this session came from, if any. */
  viewName: undefined as string | undefined,
};

const isPopout = new URLSearchParams(location.search).has('popout');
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

function openSelection(): void {
  const pages = sortedSelection(state.selection);
  if (state.activeDoc && pages.length) openPane(state.activeDoc, pages);
}

ui.openSel.addEventListener('click', openSelection);
ui.clearSel.addEventListener('click', () => setSelection(emptySelection));
ui.docSelect.addEventListener('change', () => {
  const doc = state.docs.find((d) => d.id === ui.docSelect.value);
  if (doc) setActiveDoc(doc);
});

ui.rangeForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const doc = state.activeDoc;
  if (!doc) return;
  try {
    const pages = parsePageRanges(ui.rangeInput.value, doc.pdf.numPages);
    if (!pages.length) return toast('No pages in that range');
    openPane(doc, pages);
    ui.rangeInput.value = '';
  } catch (err) {
    toast((err as Error).message);
  }
});

// ---------- Panes ----------

function openPane(doc: LoadedDoc, pages: number[]): Pane | undefined {
  if (state.panes.length >= MAX_PANES) {
    toast(`Up to ${MAX_PANES} panes — close one first`);
    return;
  }
  const pane = new Pane(doc, pages, state.aspects.get(doc.id) ?? 0.77, { onFocus: focusPane, onClose: closePane, onPopout: popout, onChange: scheduleSave }, { popout: isPopout });
  state.panes.push(pane);
  ui.panes.append(pane.el);
  applyGrid();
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
}

setGridCols(Number(localStorage.getItem('pdf-viewer:grid-cols') ?? 0) || 0);
ui.gridCols.addEventListener('change', () => setGridCols(Number(ui.gridCols.value)));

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
$('#open-btn').addEventListener('click', pickFiles);
$('#empty-open').addEventListener('click', pickFiles);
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

document.addEventListener('keydown', (e) => {
  const mod = e.metaKey || e.ctrlKey;
  const typing = (e.target as Element).matches('input, select, textarea');
  if (mod && e.key.toLowerCase() === 'o') {
    e.preventDefault();
    pickFiles();
  } else if (typing) {
    return;
  } else if (mod && e.key.toLowerCase() === 'a' && state.activeDoc) {
    e.preventDefault();
    setSelection(selectAll(allPages(state.activeDoc)));
  } else if (e.key === 'Escape') {
    setSelection(emptySelection);
  } else if (e.key === 'Enter' && state.selection.selected.size) {
    e.preventDefault();
    openSelection();
  }
});

// ---------- Session: save continuously, restore on load ----------

let restoring = false;
let saveTimer = 0;

function scheduleSave(): void {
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
  const item = (title: string, desc: string, data: Record<string, string>) =>
    h('li', { className: 'list-item' }, h('a', { className: 'list-link', href: '#', dataset: data }, h('span', { className: 'list-body' }, h('span', { className: 'list-title' }, title), h('span', { className: 'list-desc' }, desc))));
  ui.views.hidden = !views.length;
  ui.viewsList.replaceChildren(...views.map((v) => item(v.name, `${describeSession(v, names)} · ${timeAgo(v.savedAt)}`, { view: v.name })));
  ui.history.hidden = !history.length;
  ui.historyList.replaceChildren(...history.map((s, i) => item(describeSession(s, names), timeAgo(s.savedAt), { history: String(i + 1) })));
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

ui.viewsList.addEventListener('click', (e) => {
  const a = (e.target as Element).closest<HTMLElement>('[data-view]');
  if (!a) return;
  e.preventDefault();
  openView(a.dataset.view!).then(toast, (err: Error) => toast(err.message));
});
ui.historyList.addEventListener('click', (e) => {
  const a = (e.target as Element).closest<HTMLElement>('[data-history]');
  if (!a) return;
  e.preventDefault();
  openHistory(Number(a.dataset.history)).then(toast, (err: Error) => toast(err.message));
});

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
          { className: 'list-link', href: '#', dataset: { hash: f.hash } },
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

ui.recentList.addEventListener('click', (e) => {
  const a = (e.target as Element).closest<HTMLElement>('[data-hash]');
  if (!a) return;
  e.preventDefault();
  void reopen(a.dataset.hash!);
});

// ---------- Commands (⌘K palette; also runnable from notes) ----------

function needPane(): Pane {
  if (!state.activePane) throw new Error('No pane open');
  return state.activePane;
}
function needDoc(): LoadedDoc {
  if (!state.activeDoc) throw new Error('Open a PDF first');
  return state.activeDoc;
}
const hasDoc = () => !!state.activeDoc;
const hasPane = () => !!state.activePane;

const commands: Command[] = [
  { id: 'open', title: 'Open PDF files', shortcut: shortcut('O'), run: pickFiles },
  {
    id: 'set-col',
    title: 'Set pane columns',
    aliases: ['cols', 'grid'],
    args: `<1-${MAX_COLS} | auto | stacked>`,
    run: (a) => {
      const setting = parseGridSetting(a);
      if (setting === null) throw new Error(`Columns are 1–${MAX_COLS}, auto, or stacked`);
      setGridCols(setting);
      return `Columns: ${describeGrid(setting)}`;
    },
  },
  {
    id: 'page-cols',
    title: 'Set pages per row in the active pane',
    aliases: ['pcols'],
    args: `<1-${MAX_COLS}>`,
    enabled: hasPane,
    run: (a) => {
      const n = Number(a);
      if (!Number.isInteger(n) || n < 1 || n > MAX_COLS) throw new Error(`Pages per row is 1–${MAX_COLS}`);
      needPane().setPageCols(n);
    },
  },
  {
    id: 'pop',
    title: 'Open selection (or a page range) in a new pane',
    aliases: ['split', 'open-pages'],
    args: '[pages, e.g. 1-3, 8]',
    argsOptional: true,
    shortcut: '↵',
    enabled: hasDoc,
    run: (a) => {
      const doc = needDoc();
      const pages = a ? parsePageRanges(a, doc.pdf.numPages) : sortedSelection(state.selection);
      if (!pages.length) throw new Error(a ? 'No pages in that range' : 'Select pages first, or give a range: pop 1-3');
      openPane(doc, pages);
    },
  },
  {
    id: 'new-session',
    title: 'Start a fresh session (close all panes; files stay in Recent)',
    aliases: ['fresh'],
    run: async () => {
      await leaveSession();
      return 'New session · back goes to the one you left';
    },
  },
  {
    id: 'save-view',
    title: 'Save the current panes as a named view',
    aliases: ['name-view'],
    args: '<name>',
    enabled: hasPane,
    run: async (a) => {
      const name = cleanName(a);
      const views = await store.loadViews();
      const existed = views.some((v) => v.name.toLowerCase() === name.toLowerCase());
      setViewName(name);
      await store.saveViews(putView(views, currentSession(), name));
      saveNow();
      return `${existed ? 'Updated' : 'Saved'} view “${name}”`;
    },
  },
  {
    id: 'update-view',
    title: 'Save changes to the current view',
    enabled: () => hasPane() && !!state.viewName,
    run: async () => {
      const name = state.viewName!;
      await store.saveViews(putView(await store.loadViews(), currentSession(), name));
      return `Updated view “${name}”`;
    },
  },
  {
    id: 'open-view',
    title: 'Open a saved view (replaces the current panes)',
    aliases: ['view'],
    args: '<name>',
    run: openView,
  },
  {
    id: 'views',
    title: 'List saved views',
    run: async () => listNames(await store.loadViews()),
  },
  {
    id: 'delete-view',
    title: 'Delete a saved view (its panes stay open)',
    args: '<name>',
    run: async (a) => {
      const views = await store.loadViews();
      const view = findView(views, a);
      await store.saveViews(removeView(views, view.name));
      if (state.viewName === view.name) setViewName(undefined);
      saveNow();
      void renderViews();
      return `Deleted view “${view.name}”`;
    },
  },
  {
    id: 'back',
    title: 'Go back to an earlier session (1 = the one you just left)',
    aliases: ['previous-session'],
    args: '[1-5]',
    argsOptional: true,
    run: (a) => {
      const n = a ? Number(a) : 1;
      if (!Number.isInteger(n) || n < 1) throw new Error('back takes 1–5: how many sessions to go back');
      return openHistory(n);
    },
  },
  {
    id: 'reopen',
    title: 'Reopen a recent file',
    aliases: ['recent'],
    args: '<name>',
    run: async (a) => {
      const q = a.toLowerCase();
      const f = (await store.recentFiles()).find((r) => r.name.toLowerCase().includes(q));
      if (!f) throw new Error(`No recent file matches "${a}"`);
      await reopen(f.hash);
    },
  },
  {
    id: 'clear-recent',
    title: 'Forget stored files (except ones open now)',
    run: async () => {
      await store.clearRecent();
      await renderRecent();
      return 'Recent files cleared';
    },
  },
  { id: 'popout', title: 'Move the active pane into a new window', enabled: hasPane, run: () => popout(needPane()) },
  { id: 'close', title: 'Close the active pane', enabled: hasPane, run: () => closePane(needPane()) },
  { id: 'close-all', title: 'Close all panes', enabled: hasPane, run: () => [...state.panes].forEach(closePane) },
  {
    id: 'zoom',
    title: 'Zoom the active pane',
    args: '<in | out | fit | 150%>',
    enabled: hasPane,
    run: (a) => {
      const z = parseZoom(a);
      const pane = needPane();
      if (z.kind === 'step') pane.stepZoom(z.dir);
      else pane.setZoom(z.value);
    },
  },
  {
    id: 'goto',
    title: 'Go to page in the active pane',
    aliases: ['g', 'page'],
    args: '<page>',
    enabled: hasPane,
    run: (a) => {
      const n = Number(a);
      if (!needPane().scrollToPage(n)) throw new Error(`Page ${a} isn't in this pane — try: pop ${a}`);
      ui.thumbs.querySelector(`[data-page="${n}"]`)?.scrollIntoView({ block: 'nearest' });
    },
  },
  {
    id: 'select',
    title: 'Select pages',
    aliases: ['sel'],
    args: '<pages | all | none>',
    enabled: hasDoc,
    run: (a) => {
      const doc = needDoc();
      if (a === 'none') return void setSelection(emptySelection);
      const pages = a === 'all' ? allPages(doc) : parsePageRanges(a, doc.pdf.numPages);
      setSelection(selectAll(pages));
      return `Selected ${describePages(pages, doc.pdf.numPages).toLowerCase()}`;
    },
  },
  {
    id: 'doc',
    title: 'Switch to an open document',
    args: '<name>',
    enabled: () => state.docs.length > 1,
    run: (a) => {
      const q = a.toLowerCase();
      const doc = state.docs.find((d) => d.name.toLowerCase().includes(q));
      if (!doc) throw new Error(`No open document matches "${a}"`);
      const pane = state.panes.find((p) => p.doc === doc);
      if (pane) focusPane(pane);
      else setActiveDoc(doc);
    },
  },
];

const palette = installPalette(commands);

if (!isPopout) void openQueue.then(restoreSession);

registerServiceWorker();

// Exposed for e2e tests and console debugging.
Object.assign(window, { __pdfViewer: { state, openFiles, setGridCols, palette } });
