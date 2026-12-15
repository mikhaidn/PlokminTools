/**
 * The PDF viewer's commands, written against a small ViewerApi instead of module state, so
 * each one can be unit-tested with a fake and later exposed to other windows over the bus.
 * DOM wiring (and the real ViewerApi) lives in main.ts.
 */
import type { Command, CommandContext } from '../../src/shared/commands.ts';
import type { KeyBinding } from '../../src/shared/keymap.ts';
import { describeGrid, MAX_COLS, parseGridSetting, parseZoom, type GridSetting } from './layout.ts';
import { describePages, parsePageRanges } from './pages.ts';
import { cleanName } from './views.ts';

/** The part of a pane commands can drive. */
export interface PaneApi {
  readonly pages: readonly number[];
  readonly pageCols: number;
  /** The page at the top of the pane. */
  readonly page: number;
  setZoom(z: number): void;
  stepZoom(dir: 1 | -1): void;
  setPageCols(n: number): void;
  /** False if the pane doesn't show that page. */
  scrollToPage(page: number): boolean;
  /** Next/previous row of pages; false at either end. */
  step(dir: 1 | -1): boolean;
}

export interface DocInfo {
  name: string;
  numPages: number;
}

export interface ViewerApi {
  // Documents and page selection (sidebar)
  pickFiles(): void;
  activeDoc(): DocInfo | null;
  /** Switches to the first open document whose name contains `query`; false if none. */
  switchDoc(query: string): boolean;
  openDocCount(): number;
  selection(): number[];
  setSelection(pages: number[]): void;
  revealThumb(page: number): void;

  // Panes
  paneCount(): number;
  /** The pane a command targets: `ref` is 1-based; absent = active pane. Null if none. */
  pane(ref?: number): PaneApi | null;
  /** 1-based number of the active pane, 0 if none. */
  activePaneNumber(): number;
  focusPane(pane: PaneApi): void;
  openPane(pages: number[]): void;
  closePane(pane: PaneApi): void;
  closeAll(): void;
  popout(pane: PaneApi): void;
  setGridCols(setting: GridSetting): void;

  // Sessions, views and stored files
  newSession(): Promise<void>;
  viewName(): string | undefined;
  /** Saves the current layout under `name`; resolves true if it replaced an existing view. */
  saveView(name: string): Promise<boolean>;
  updateView(): Promise<void>;
  openView(query: string): Promise<string>;
  listViews(): Promise<string>;
  deleteView(query: string): Promise<string>;
  back(n: number): Promise<string>;
  reopen(query: string): Promise<void>;
  clearRecent(): Promise<void>;

  // Notes
  /** Opens the notes app in a window beside this one; `annotate` pairs it with this viewer. */
  openNotes(annotate: boolean): void;
  /** Pages: just the PDF · Overlay: notes in a margin beside each page · Skim: the notes, pages collapsed. */
  mode(): ViewMode;
  setMode(mode: ViewMode): void;
  /** Adds a note on `page` (to `to`: a Span) of the pane's PDF to that PDF's notes buffer; resolves to a status line. */
  addNote(pane: PaneApi, page: number, text: string, to?: number): Promise<string>;
  /** Opens a web page (address as typed) in the panel beside the panes; resolves to a status line. */
  openWeb(address: string): string;
  /** False if the panel wasn't open. */
  closeWeb(): boolean;
  /** Opens an empty margin card beside `page` (turning Overlay on) and focuses it. */
  draftNote(pane: PaneApi, page: number): void;
}

export type ViewMode = 'pages' | 'overlay' | 'skim';
export const VIEW_MODES: readonly ViewMode[] = ['pages', 'overlay', 'skim'];

/** `note [p.N | pp.A-B] [text]` → the page or range (if given) and the text. */
export function parseNoteArgs(input: string): { page?: number; to?: number; text: string } {
  const s = input.trim();
  const range = /^pp\.?\s*(\d+)\s*[-–]\s*(\d+)\b\s*/i.exec(s);
  if (range) {
    const [from, to] = [Number(range[1]), Number(range[2])];
    if (to < from) throw new Error(`pp. ${from}–${to} runs backwards`);
    return { page: from, ...(to > from ? { to } : {}), text: s.slice(range[0].length) };
  }
  const m = /^p(?:p|age)?\.?\s*(\d+)\b\s*/i.exec(s);
  return m ? { page: Number(m[1]), text: s.slice(m[0].length) } : { text: s };
}

/** Keyboard shortcuts. The palette shows these as hints; a unit test checks each names a command. */
export const viewerKeymap: KeyBinding[] = [
  { key: 'mod+o', run: 'open', global: true },
  { key: 'mod+a', run: 'select all', when: 'doc' },
  { key: 'escape', run: 'select none', when: 'selection' },
  { key: 'enter', run: 'pop', when: 'selection' },
  { key: 'j', run: 'next', when: 'pane' },
  { key: 'k', run: 'prev', when: 'pane' },
  { key: ']', run: 'focus next', when: 'pane' },
  { key: '[', run: 'focus prev', when: 'pane' },
  { key: 'mod+shift+a', run: 'annotate', when: 'doc', global: true },
  { key: 'm', run: 'mode', when: 'pane' },
  { key: 'n', run: 'note', when: 'pane' },
];

/** Pages-per-row button cycles 1 → 2 → 3 → 4 → 1. */
const CYCLE = 4;

export function viewerCommands(api: ViewerApi): Command[] {
  const hasDoc = () => !!api.activeDoc();
  const hasPane = (ctx: CommandContext) => !!api.pane(ctx.pane);
  const needDoc = () => {
    const doc = api.activeDoc();
    if (!doc) throw new Error('Open a PDF first');
    return doc;
  };
  const needPane = (ctx: CommandContext) => {
    const pane = api.pane(ctx.pane);
    if (!pane) throw new Error(ctx.pane ? `No pane ${ctx.pane} — there ${api.paneCount() === 1 ? 'is 1 pane' : `are ${api.paneCount()} panes`}` : 'No pane open');
    return pane;
  };

  return [
    { id: 'open', title: 'Open PDF files', gesture: true, run: () => api.pickFiles() },
    {
      id: 'set-col',
      title: 'Set pane columns',
      aliases: ['cols', 'grid'],
      args: `<1-${MAX_COLS} | auto | stacked>`,
      run: (a) => {
        const setting = parseGridSetting(a);
        if (setting === null) throw new Error(`Columns are 1–${MAX_COLS}, auto, or stacked`);
        api.setGridCols(setting);
        return `Columns: ${describeGrid(setting)}`;
      },
    },
    {
      id: 'page-cols',
      title: 'Set pages per row in the active pane',
      aliases: ['pcols'],
      args: `<1-${MAX_COLS} | next>`,
      enabled: hasPane,
      run: (a, ctx) => {
        const pane = needPane(ctx);
        const n = a === 'next' ? (pane.pageCols % CYCLE) + 1 : Number(a);
        if (!Number.isInteger(n) || n < 1 || n > MAX_COLS) throw new Error(`Pages per row is 1–${MAX_COLS}, or next`);
        pane.setPageCols(n);
      },
    },
    {
      id: 'pop',
      title: 'Open selection (or a page range) in a new pane',
      aliases: ['split', 'open-pages'],
      args: '[pages, e.g. 1-3, 8]',
      argsOptional: true,
      enabled: hasDoc,
      run: (a) => {
        const doc = needDoc();
        const pages = a ? parsePageRanges(a, doc.numPages) : api.selection();
        if (!pages.length) throw new Error(a ? 'No pages in that range' : 'Select pages first, or give a range: pop 1-3');
        api.openPane(pages);
      },
    },
    {
      id: 'new-session',
      title: 'Start a fresh session (close all panes; files stay in Recent)',
      aliases: ['fresh'],
      run: async () => {
        await api.newSession();
        return 'New session · back goes to the one you left';
      },
    },
    {
      id: 'save-view',
      title: 'Save the current panes as a named view',
      aliases: ['name-view'],
      args: '<name>',
      enabled: () => api.paneCount() > 0,
      run: async (a) => {
        const name = cleanName(a);
        return `${(await api.saveView(name)) ? 'Updated' : 'Saved'} view “${name}”`;
      },
    },
    {
      id: 'update-view',
      title: 'Save changes to the current view',
      enabled: () => api.paneCount() > 0 && !!api.viewName(),
      run: async () => {
        await api.updateView();
        return `Updated view “${api.viewName()}”`;
      },
    },
    { id: 'open-view', title: 'Open a saved view (replaces the current panes)', aliases: ['view'], args: '<name>', run: (a) => api.openView(a) },
    { id: 'views', title: 'List saved views', run: () => api.listViews() },
    { id: 'delete-view', title: 'Delete a saved view (its panes stay open)', args: '<name>', run: (a) => api.deleteView(a) },
    {
      id: 'back',
      title: 'Go back to an earlier session (1 = the one you just left)',
      aliases: ['previous-session'],
      args: '[1-5]',
      argsOptional: true,
      run: (a) => {
        const n = a ? Number(a) : 1;
        if (!Number.isInteger(n) || n < 1) throw new Error('back takes 1–5: how many sessions to go back');
        return api.back(n);
      },
    },
    { id: 'reopen', title: 'Reopen a recent file', aliases: ['recent'], args: '<name>', run: (a) => api.reopen(a) },
    {
      id: 'clear-recent',
      title: 'Forget stored files (except ones open now)',
      run: async () => {
        await api.clearRecent();
        return 'Recent files cleared';
      },
    },
    { id: 'popout', title: 'Move the active pane into a new window', gesture: true, enabled: hasPane, run: (_a, ctx) => api.popout(needPane(ctx)) },
    { id: 'close', title: 'Close the active pane', enabled: hasPane, run: (_a, ctx) => api.closePane(needPane(ctx)) },
    { id: 'close-all', title: 'Close all panes', enabled: () => api.paneCount() > 0, run: () => api.closeAll() },
    {
      id: 'zoom',
      title: 'Zoom the active pane',
      args: '<in | out | fit | 150%>',
      enabled: hasPane,
      run: (a, ctx) => {
        const z = parseZoom(a);
        const pane = needPane(ctx);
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
      run: (a, ctx) => {
        const n = Number(a);
        if (!Number.isInteger(n) || !needPane(ctx).scrollToPage(n)) throw new Error(`Page ${a} isn't in this pane — try: pop ${a}`);
        if (api.mode() === 'skim') api.setMode('overlay'); // from the outline to the page, notes still beside it
        api.revealThumb(n);
      },
    },
    {
      id: 'next',
      title: 'Next row of pages in the active pane',
      enabled: hasPane,
      run: (_a, ctx) => {
        if (!needPane(ctx).step(1)) throw new Error('Already at the last page');
      },
    },
    {
      id: 'prev',
      title: 'Previous row of pages in the active pane',
      aliases: ['previous'],
      enabled: hasPane,
      run: (_a, ctx) => {
        if (!needPane(ctx).step(-1)) throw new Error('Already at the first page');
      },
    },
    {
      id: 'focus',
      title: 'Make another pane active',
      aliases: ['pane'],
      args: '<n | next | prev>',
      enabled: () => api.paneCount() > 0,
      run: (a) => {
        const count = api.paneCount();
        const cur = api.activePaneNumber() || 1;
        const n = a === 'next' ? (cur % count) + 1 : a === 'prev' ? ((cur + count - 2) % count) + 1 : Number(a);
        const pane = Number.isInteger(n) ? api.pane(n) : null;
        if (!pane) throw new Error(`Panes are 1–${count}, next or prev`);
        api.focusPane(pane);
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
        if (a === 'none') return void api.setSelection([]);
        const pages = a === 'all' ? Array.from({ length: doc.numPages }, (_, i) => i + 1) : parsePageRanges(a, doc.numPages);
        api.setSelection(pages);
        return `Selected ${describePages(pages, doc.numPages).toLowerCase()}`;
      },
    },
    {
      id: 'doc',
      title: 'Switch to a document (reopens it from Recent if it isn’t open)',
      args: '<name>',
      run: async (a) => {
        if (!api.switchDoc(a)) await api.reopen(a);
      },
    },
    {
      id: 'web',
      title: 'Open a web page, or an app from Apps, beside your PDFs (web close to hide it)',
      args: '<address | app | close>',
      run: (a) => {
        if (a.trim().toLowerCase() !== 'close') return api.openWeb(a);
        if (!api.closeWeb()) throw new Error('No web page is open');
      },
    },
    { id: 'notes', title: 'Open the Notes app beside this window', gesture: true, run: () => api.openNotes(false) },
    {
      id: 'annotate',
      title: 'Take notes on this PDF: each paragraph is tied to the page you’re on',
      gesture: true,
      enabled: hasDoc,
      run: () => api.openNotes(true),
    },
    {
      id: 'mode',
      title: 'Switch view: Pages, Overlay (notes beside each page) or Skim (just the notes, by chapter)',
      args: '[pages | overlay | skim]',
      argsOptional: true,
      run: (a) => {
        const want = a.trim().toLowerCase();
        if (want && !VIEW_MODES.includes(want as ViewMode)) throw new Error('Modes are pages, overlay or skim');
        const next = (want as ViewMode) || VIEW_MODES[(VIEW_MODES.indexOf(api.mode()) + 1) % VIEW_MODES.length]!;
        api.setMode(next);
        return { pages: 'Pages: just the PDF', overlay: 'Overlay: notes beside each page · m for Skim', skim: 'Skim: the notes, pages collapsed · m for Pages' }[next];
      },
    },
    {
      id: 'note',
      title: 'Add a note on a page, or a chapter over pages (goes in this PDF’s notes, in page order)',
      args: '[p.N | pp.A-B] [text]',
      argsOptional: true,
      enabled: hasPane,
      run: async (a, ctx) => {
        const pane = needPane(ctx);
        const { page = pane.page, to, text } = parseNoteArgs(a);
        for (const p of [page, to ?? page]) if (!pane.pages.includes(p)) throw new Error(`Page ${p} isn't in this pane`);
        if (text) return api.addNote(pane, page, text, to);
        if (to) throw new Error(`Give pp. ${page}–${to} a title, e.g. note pp.${page}-${to} Chapter 2: Methods`);
        api.draftNote(pane, page);
      },
    },
  ];
}
