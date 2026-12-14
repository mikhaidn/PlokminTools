import '../../src/design/index.css';
import './style.css';
import { joinBus, type ReadingContext } from '../../src/shared/bus.ts';
import { parseInvocation, type Command, type RunResult } from '../../src/shared/commands.ts';
import { $, h, toast } from '../../src/shared/dom.ts';
import { toMarkdown } from '../../src/shared/notes/export.ts';
import { asWritten, blockStartLines, byLocation, cleanBufferName, describePlace, locate, pinTo, SCRATCH_ID, type Note, type NoteBuffer, type Stamp } from '../../src/shared/notes/model.ts';
import { commandLines, commandOf, lineAt, lineKind, refAt, refCommands, setResult, type PageRef } from '../../src/shared/notes/refs.ts';
import * as store from '../../src/shared/notes/store.ts';
import { installPalette } from '../../src/shared/palette.ts';
import { registerServiceWorker } from '../../src/shared/pwa.ts';
import { highlight } from './highlight.ts';

const ui = {
  editor: $<HTMLTextAreaElement>('#editor'),
  gutter: $('#gutter'),
  backdrop: $('#backdrop'),
  bufferName: $('#buffer-name'),
  bufferList: $<HTMLUListElement>('#buffer-list'),
  status: $('#status'),
  viewerStatus: $('#viewer-status'),
  banner: $('#pair-banner'),
  bannerText: $('#pair-text'),
  editorView: $('#editor-view'),
  allView: $('#all-view'),
  allList: $<HTMLUListElement>('#all-list'),
  allSearch: $<HTMLInputElement>('#all-search'),
  allOrder: $<HTMLSelectElement>('#all-order'),
  allBtn: $<HTMLButtonElement>('#all-btn'),
};

const LAST_BUFFER = 'notes:last-buffer';

const state = {
  buffer: null as NoteBuffer | null,
  /** The buffer's notes in paragraph order, as of the last save (for page labels). */
  notes: [] as Note[],
  /** The viewer window this buffer is annotating (new paragraphs are stamped with its page). */
  pairedWith: null as string | null,
  view: 'editor' as 'editor' | 'all',
  order: 'location' as 'location' | 'written',
};

const bus = joinBus('notes');

// ---------- Editor ----------

function render(): void {
  ui.backdrop.innerHTML = highlight(ui.editor.value, blockStartLines(ui.editor.value));
  renderGutter();
}

/**
 * A page label beside each paragraph: where it's tied ("p. 4"). Clicking it re-pins the paragraph
 * to the page the viewer is on now, so where a note belongs is always visible and editable.
 */
function renderGutter(): void {
  const ctx = viewerContext();
  const labels: HTMLElement[] = [];
  for (const span of ui.backdrop.querySelectorAll<HTMLElement>('[data-block]')) {
    const k = Number(span.dataset.block);
    const note = state.notes[k];
    const place = note ? describePlace(note) : '';
    if (!place && !ctx) continue;
    const here = ctx ? `p. ${ctx.page}` : '';
    const title = place ? (ctx && here !== place ? `Tied to ${place} · click to move it to ${here}` : `Tied to ${place}`) : `Click to tie this paragraph to ${here}`;
    labels.push(
      h('button', { className: `gutter-pin text-xs${place ? '' : ' is-empty'}`, type: 'button', title, ariaLabel: title, dataset: { cmd: `pin ${k + 1}` }, style: `top: ${span.offsetTop}px` }, place || '+'),
    );
  }
  ui.gutter.replaceChildren(...labels);
}
new ResizeObserver(() => renderGutter()).observe(ui.editor);

async function loadNotes(): Promise<void> {
  state.notes = state.buffer ? (await store.notesOf(state.buffer.id)).sort((a, b) => a.buffer!.order - b.buffer!.order) : [];
  renderGutter();
}

let saveTimer = 0;
let saving: Promise<void> = Promise.resolve();
function scheduleSave(): void {
  ui.status.textContent = 'Editing…';
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveNow, 400);
}
function saveNow(): Promise<void> {
  clearTimeout(saveTimer);
  const buffer = state.buffer;
  if (!buffer) return saving;
  const text = ui.editor.value;
  saving = saving.then(async () => {
    if (text === buffer.text && state.buffer === buffer) return void (ui.status.textContent = 'Saved');
    const saved = await store.saveText(state.buffer!.id === buffer.id ? state.buffer! : buffer, text, stamp());
    if (state.buffer?.id === saved.id) {
      state.buffer = saved;
      await loadNotes();
    }
    ui.status.textContent = `Saved${state.pairedWith ? ' · new paragraphs are tied to the page you’re on' : ''}`;
  });
  return saving;
}
window.addEventListener('pagehide', () => void saveNow());

ui.editor.addEventListener('input', () => {
  render();
  scheduleSave();
});

async function openBuffer(b: NoteBuffer): Promise<void> {
  await saveNow();
  state.buffer = b;
  ui.editor.value = b.text;
  ui.bufferName.textContent = b.name ?? 'Scratch';
  document.title = `${b.name ?? 'Scratch'} · Notes`;
  localStorage.setItem(LAST_BUFFER, b.id);
  state.notes = [];
  render();
  await loadNotes();
  ui.status.textContent = 'Saved';
  await renderBuffers();
  if (state.view === 'all') showView('editor');
}

async function renderBuffers(): Promise<void> {
  const named = await store.listBuffers();
  const item = (label: string, id: string, cmd: string) =>
    h('li', { className: 'list-item' }, h('a', { className: 'list-link', href: '#', dataset: { cmd }, ariaCurrent: String(state.buffer?.id === id) }, h('span', { className: 'list-title' }, label)));
  ui.bufferList.replaceChildren(item('Scratch', SCRATCH_ID, 'scratch'), ...named.map((b) => item(b.name!, b.id, `buffer ${b.name}`)));
}

// ---------- Running lines: here, or in the viewer over the bus ----------

/** Runs one command line: this window's command if it has one, otherwise the last viewer's. */
async function runLine(line: string): Promise<RunResult> {
  const { name } = parseInvocation(line);
  const local = palette.registry.find(name);
  if (local && !['run-line', 'run-all'].includes(local.id)) return palette.registry.run(line, { source: 'notes' });
  if (!bus) return { ok: false, message: 'This browser can’t talk to other windows' };
  return bus.run('pdf-viewer', line);
}

async function follow(ref: PageRef): Promise<string> {
  let last: RunResult = { ok: true };
  for (const line of refCommands(ref)) {
    last = await runLine(line);
    if (!last.ok) throw new Error(last.message ?? 'Failed');
  }
  return last.message ?? `Went to ${ref.to ? `pp. ${ref.page}–${ref.to}` : `p. ${ref.page}`}`;
}

/** ⌘↵: the selection, a ":" line, or the page link under the caret. Results go on a → line. */
async function runAtCaret(): Promise<string | void> {
  const el = ui.editor;
  const text = el.value;
  const sel = text.slice(el.selectionStart, el.selectionEnd).trim();
  const { line, end } = lineAt(text, el.selectionStart);
  if (!sel) {
    const ref = refAt(text, el.selectionStart);
    if (lineKind(line) !== 'command' && ref) return follow(ref);
    if (lineKind(line) !== 'command') throw new Error('Start a line with : to run it, e.g. :goto 3 — or put the caret on a page link like p.12');
  }
  const cmd = sel ? commandOf(sel) : commandOf(line);
  const result = await runLine(cmd);
  const at = sel ? lineAt(text, el.selectionEnd).end : end;
  writeResult(at, result);
  if (!result.ok) throw new Error(result.message ?? 'Failed');
}

/** ⌘⇧↵: every ":" line, top to bottom, like a macro. */
async function runAll(): Promise<string> {
  const lines = commandLines(ui.editor.value);
  if (!lines.length) throw new Error('No : lines in this buffer');
  const results: { end: number; r: RunResult }[] = [];
  for (const { line, end } of lines) results.push({ end, r: await runLine(line) });
  // Write results bottom-up so earlier positions stay valid.
  for (const { end, r } of results.reverse()) writeResult(end, r);
  const failed = results.filter((x) => !x.r.ok).length;
  return failed ? `Ran ${lines.length} lines · ${failed} failed` : `Ran ${lines.length} line${lines.length === 1 ? '' : 's'}`;
}

function writeResult(lineEnd: number, r: RunResult): void {
  const el = ui.editor;
  const caret = el.selectionStart;
  el.value = setResult(el.value, lineEnd, r.ok ? (r.message ?? 'Done') : `✗ ${r.message ?? 'Failed'}`);
  el.setSelectionRange(caret, caret);
  render();
  scheduleSave();
}

// ⌘-click (Ctrl-click) on a page link jumps the viewer; a plain click just places the caret.
ui.editor.addEventListener('click', (e) => {
  if (!(e.metaKey || e.ctrlKey)) return;
  const ref = refAt(ui.editor.value, ui.editor.selectionStart);
  if (ref) follow(ref).then(toast, (err: Error) => toast(err.message));
});

// ---------- Pairing with a viewer ("annotate") ----------

function viewerContext(): ReadingContext | null {
  if (!bus) return null;
  const peer = state.pairedWith ? bus.peers.get(state.pairedWith) : bus.last('pdf-viewer');
  return peer?.context ?? null;
}

function stamp(): Stamp | undefined {
  const ctx = state.pairedWith ? viewerContext() : null;
  return ctx ? { file: ctx.file, name: ctx.name, page: ctx.page, at: Date.now() } : undefined;
}

function renderViewer(): void {
  const ctx = viewerContext();
  const paired = state.pairedWith && bus?.peers.has(state.pairedWith);
  ui.banner.hidden = !state.pairedWith;
  if (state.pairedWith) ui.bannerText.textContent = paired && ctx ? `Annotating ${ctx.name} · p. ${ctx.page}` : 'The viewer you were annotating is closed';
  ui.viewerStatus.textContent = ctx && !state.pairedWith ? `Viewer: ${ctx.name} · p. ${ctx.page}` : '';
}
bus?.onChange(() => {
  renderViewer();
  renderGutter();
});

async function pair(viewerId: string | undefined): Promise<string> {
  const peer = viewerId ? bus?.peers.get(viewerId) : bus?.last('pdf-viewer');
  if (!peer) throw new Error('Open a PDF in the viewer first');
  const ctx = peer.context;
  if (!ctx) throw new Error('Open a PDF in the viewer first');
  state.pairedWith = peer.ref.id;
  // One buffer per PDF (named after the file): the viewer's margin cards edit the same one.
  await openBuffer(await store.pdfBuffer(ctx.file, ctx.name));
  renderViewer();
  return `Annotating ${ctx.name}`;
}

// ---------- All notes ----------

function showView(view: 'editor' | 'all'): void {
  state.view = view;
  ui.editorView.hidden = view !== 'editor';
  ui.allView.hidden = view !== 'all';
  ui.allBtn.textContent = view === 'all' ? 'Back to buffer' : 'All notes';
  if (view === 'all') void renderAll();
  else ui.editor.focus();
}

async function noteNames(): Promise<{ files: Map<string, string>; buffers: Map<string, string> }> {
  const all = await store.allNotes();
  const files = new Map<string, string>();
  for (const n of all) if (n.stamp) files.set(n.stamp.file, n.stamp.name);
  const buffers = new Map((await store.listBuffers()).map((b) => [b.id, b.name!] as [string, string]));
  buffers.set(SCRATCH_ID, 'Scratch');
  return { files, buffers };
}

async function renderAll(): Promise<void> {
  const q = ui.allSearch.value.trim().toLowerCase();
  const { files, buffers } = await noteNames();
  const name = (hash: string) => files.get(hash) ?? `${hash.slice(0, 8)}…`;
  const notes = (await store.allNotes()).filter((n) => !q || n.body.toLowerCase().includes(q));
  const ordered = state.order === 'location' ? byLocation(notes, name) : asWritten(notes).reverse();
  const rows: HTMLElement[] = [];
  let group: string | null | undefined;
  for (const n of ordered) {
    const file = locate(n)?.file ?? null;
    if (state.order === 'location' && file !== group) {
      group = file;
      rows.push(h('li', { className: 'all-group' }, file ? name(file) : 'Not tied to a page'));
    }
    rows.push(noteRow(n, name, buffers));
  }
  ui.allList.replaceChildren(...(rows.length ? rows : [h('li', { className: 'muted text-sm' }, q ? 'No notes match' : 'No notes yet')]));
}

function noteRow(n: Note, name: (h: string) => string, buffers: Map<string, string>): HTMLElement {
  const loc = locate(n);
  const place = describePlace(n);
  const cmd = loc ? `show ${n.id}` : `buffer-of ${n.id}`;
  const where = [state.order === 'written' && loc ? name(loc.file) : '', n.buffer ? (buffers.get(n.buffer.id) ?? '') : ''].filter(Boolean).join(' · ');
  return h(
    'li',
    { className: 'list-item all-note' },
    h(
      'a',
      { className: 'list-link', href: '#', dataset: { cmd }, title: loc ? 'Show this page in the viewer' : 'Open its buffer' },
      h('span', { className: 'note-place text-sm muted' }, place || '·'),
      h('span', { className: 'list-body' }, h('span', { className: 'list-title' }, n.body.split('\n')[0]!), h('span', { className: 'list-desc' }, [n.body.split('\n').slice(1, 3).join(' '), where].filter(Boolean).join(' — '))),
    ),
  );
}
ui.allSearch.addEventListener('input', () => void renderAll());

function download(name: string, text: string): void {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/markdown' })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- Commands ----------

const needBuffer = () => {
  if (!state.buffer) throw new Error('No buffer open');
  return state.buffer;
};

const commands: Command[] = [
  { id: 'run-line', title: 'Run the current : line, selection or page link', aliases: ['run'], run: () => runAtCaret() },
  { id: 'run-all', title: 'Run every : line in this buffer, top to bottom', run: runAll },
  { id: 'scratch', title: 'Open the scratch buffer', run: async () => openBuffer((await store.getBuffer(SCRATCH_ID))!) },
  {
    id: 'buffer',
    title: 'Open a named buffer',
    aliases: ['open-buffer', 'b'],
    args: '<name>',
    run: async (a) => {
      const b = await store.findBuffer(a);
      if (!b) throw new Error(`No buffer matches "${a}" — new-buffer ${a} makes one`);
      await openBuffer(b);
    },
  },
  {
    id: 'new-buffer',
    title: 'Start a new named buffer',
    aliases: ['new'],
    args: '<name>',
    run: async (a) => {
      await openBuffer(await store.newBuffer(cleanBufferName(a)));
      return `New buffer “${state.buffer!.name}”`;
    },
  },
  {
    id: 'save-as',
    title: 'Name this buffer (scratch starts fresh)',
    args: '<name>',
    run: async (a) => {
      const name = cleanBufferName(a);
      await saveNow();
      const named = await store.saveAs(needBuffer(), name);
      await openBuffer(named);
      return `Saved as “${name}”`;
    },
  },
  {
    id: 'rename',
    title: 'Rename this buffer',
    args: '<name>',
    enabled: () => !!state.buffer?.name,
    run: async (a) => {
      const b = await store.renameBuffer(needBuffer(), cleanBufferName(a));
      await openBuffer(b);
    },
  },
  {
    id: 'clear',
    title: 'Empty this buffer (deletes its notes)',
    run: async () => {
      const b = needBuffer();
      await saveNow();
      await store.deleteBuffer(b.id);
      if (b.id !== SCRATCH_ID) await store.newBuffer(b.name!).then(openBuffer);
      else await openBuffer((await store.getBuffer(SCRATCH_ID))!);
      return 'Cleared';
    },
  },
  {
    id: 'delete-buffer',
    title: 'Delete this named buffer and its notes',
    enabled: () => !!state.buffer?.name,
    run: async () => {
      const b = needBuffer();
      await store.deleteBuffer(b.id);
      await openBuffer((await store.getBuffer(SCRATCH_ID))!);
      return `Deleted “${b.name}”`;
    },
  },
  {
    id: 'pin',
    title: 'Tie a paragraph to the page the viewer is on (default: the one at the caret)',
    args: '[paragraph number]',
    argsOptional: true,
    run: async (a) => {
      const ctx = viewerContext();
      if (!ctx) throw new Error('Open a PDF in the viewer first');
      await saveNow();
      const starts = blockStartLines(ui.editor.value);
      const caretLine = ui.editor.value.slice(0, ui.editor.selectionStart).split('\n').length - 1;
      const k = a ? Number(a) - 1 : Math.max(0, starts.filter((l) => l <= caretLine).length - 1);
      const note = state.notes[k];
      if (!Number.isInteger(k) || !note) throw new Error(a ? `There is no paragraph ${a}` : 'Type a paragraph first');
      await store.putNote(pinTo(note, ctx, Date.now()));
      await loadNotes();
      return `Tied to ${ctx.name} p. ${ctx.page}`;
    },
  },
  { id: 'pair', title: 'Annotate the open PDF: tie new paragraphs to the page you’re on', aliases: ['annotate'], run: () => pair(undefined) },
  {
    id: 'unpair',
    title: 'Stop annotating (notes keep their pages)',
    enabled: () => !!state.pairedWith,
    run: () => {
      state.pairedWith = null;
      renderViewer();
      return 'Stopped annotating';
    },
  },
  { id: 'all-notes', title: 'Show every note, by location or as written', aliases: ['all'], run: () => showView(state.view === 'all' ? 'editor' : 'all') },
  {
    id: 'order',
    title: 'Order All notes by location or as written',
    args: '<location | written>',
    run: (a) => {
      if (a !== 'location' && a !== 'written') throw new Error('Order is location or written');
      state.order = a;
      ui.allOrder.value = a;
      if (state.view !== 'all') showView('all');
      else void renderAll();
    },
  },
  {
    id: 'show',
    title: 'Show a note’s page in the viewer',
    args: '<note id>',
    run: async (a) => {
      const n = (await store.allNotes()).find((x) => x.id === a);
      const loc = n && locate(n);
      if (!n || !loc) throw new Error('That note isn’t tied to a page');
      const name = n.stamp?.name ?? (await noteNames()).files.get(loc.file);
      return follow({ start: 0, end: 0, page: loc.page, ...(name ? { file: name } : {}) });
    },
  },
  {
    id: 'buffer-of',
    title: 'Open the buffer a note is in',
    args: '<note id>',
    run: async (a) => {
      const n = (await store.allNotes()).find((x) => x.id === a);
      const b = n?.buffer && (await store.getBuffer(n.buffer.id));
      if (!b) throw new Error('That note isn’t in a buffer');
      await openBuffer(b);
    },
  },
  {
    id: 'export',
    title: 'Download every note as Markdown, by location',
    run: async () => {
      const { files, buffers } = await noteNames();
      const date = new Date().toISOString().slice(0, 10);
      download(`notes-${date}.md`, toMarkdown(await store.allNotes(), { fileName: (h) => files.get(h) ?? h.slice(0, 8), bufferName: (id) => buffers.get(id) ?? '', date }));
      return 'Exported';
    },
  },
];

const palette = installPalette(commands, {
  keymap: [
    { key: 'mod+enter', run: 'run-line', global: true },
    { key: 'mod+shift+enter', run: 'run-all', global: true },
  ],
});

// ---------- Start ----------

store.onNotesChanged((id) => {
  if (state.view === 'all') void renderAll();
  if (id === state.buffer?.id) void reloadBuffer();
  else void renderBuffers();
});

/** Another window (e.g. a margin card in the viewer) changed this buffer: take its text, unless you're mid-edit. */
async function reloadBuffer(): Promise<void> {
  const current = state.buffer;
  if (!current || ui.editor.value !== current.text) return;
  const b = await store.getBuffer(current.id);
  if (!b || state.buffer !== current || ui.editor.value !== current.text) return;
  state.buffer = b;
  if (b.text !== ui.editor.value) {
    const { selectionStart, selectionEnd } = ui.editor;
    ui.editor.value = b.text;
    ui.editor.setSelectionRange(Math.min(selectionStart, b.text.length), Math.min(selectionEnd, b.text.length));
    render();
  }
  await loadNotes();
}

async function start(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const last = localStorage.getItem(LAST_BUFFER) ?? SCRATCH_ID;
  await openBuffer((await store.getBuffer(last)) ?? (await store.getBuffer(SCRATCH_ID))!);
  // Opened by the viewer's `annotate`: pair with that window once it says hello.
  const viewer = params.get('pair');
  if (viewer && bus) {
    history.replaceState(null, '', location.pathname);
    for (let i = 0; i < 30 && !bus.peers.get(viewer)?.context; i++) await new Promise((r) => setTimeout(r, 100));
    await pair(viewer).then(toast, (err: Error) => toast(err.message));
  }
  renderViewer();
  ui.editor.focus();
}
void start();
registerServiceWorker();

Object.assign(window, { __notes: { state, bus, palette } });
