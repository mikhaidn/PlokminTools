import { describe, expect, it } from 'vitest';
import { CommandRegistry, type CommandContext } from '../../src/shared/commands.ts';
import { parseInvocation } from '../../src/shared/commands.ts';
import { parseNoteArgs, viewerCommands, viewerKeymap, type PaneApi, type ViewerApi, type ViewMode } from './viewer-commands.ts';

class FakePane implements PaneApi {
  zoom = 1;
  cols = 1;
  page: number;
  get pageCols() {
    return this.cols;
  }
  constructor(readonly pages: number[]) {
    this.page = pages[0]!;
  }
  setZoom(z: number) {
    this.zoom = z;
  }
  stepZoom(dir: 1 | -1) {
    this.zoom += dir * 0.25;
  }
  setPageCols(n: number) {
    this.cols = n;
  }
  step(dir: 1 | -1) {
    const i = this.pages.indexOf(this.page) + dir;
    if (i < 0 || i >= this.pages.length) return false;
    this.page = this.pages[i]!;
    return true;
  }
  scrollToPage(p: number) {
    if (!this.pages.includes(p)) return false;
    this.page = p;
    return true;
  }
}

function fake(opts: { doc?: { name: string; numPages: number } | null; panes?: number[][] } = {}) {
  const log: string[] = [];
  const panes = (opts.panes ?? [[1, 2, 3, 4, 5]]).map((p) => new FakePane(p));
  let active: FakePane | null = panes.at(-1) ?? null;
  let selection: number[] = [];
  let view: string | undefined;
  let mode: ViewMode = 'pages';
  const doc = opts.doc === undefined ? { name: 'book.pdf', numPages: 10 } : opts.doc;
  const api: ViewerApi = {
    pickFiles: () => void log.push('pick'),
    activeDoc: () => doc,
    switchDoc: (q) => q === 'book',
    openDocCount: () => 2,
    selection: () => selection,
    setSelection: (p) => void (selection = p),
    revealThumb: (p) => void log.push(`thumb ${p}`),
    paneCount: () => panes.length,
    pane: (ref) => (ref === undefined ? active : (panes[ref - 1] ?? null)),
    activePaneNumber: () => (active ? panes.indexOf(active) + 1 : 0),
    focusPane: (p) => void (active = p as FakePane),
    openPane: (p) => void log.push(`open ${p.join(',')}`),
    closePane: (p) => {
      panes.splice(panes.indexOf(p as FakePane), 1);
      if (active === p) active = panes.at(-1) ?? null;
    },
    closeAll: () => void panes.splice(0),
    popout: () => void log.push('popout'),
    setGridCols: (n) => void log.push(`grid ${n}`),
    newSession: async () => void log.push('new'),
    viewName: () => view,
    saveView: async (name) => {
      const existed = view?.toLowerCase() === name.toLowerCase();
      view = name;
      return existed;
    },
    updateView: async () => void log.push(`update ${view}`),
    openView: async (q) => `Opened ${q}`,
    listViews: async () => 'Views: A',
    deleteView: async (q) => `Deleted ${q}`,
    back: async (n) => `Back ${n}`,
    reopen: async (q) => {
      if (q !== 'book') throw new Error(`No recent file matches "${q}"`);
    },
    clearRecent: async () => void log.push('clear'),
    openNotes: (annotate) => void log.push(annotate ? 'annotate' : 'notes'),
    mode: () => mode,
    setMode: (m) => void (mode = m),
    addNote: async (p, page, text, to) => (log.push(`note ${panes.indexOf(p as FakePane) + 1} ${page}${to ? `-${to}` : ''} ${text}`), `Added a note on p. ${page}`),
    openWeb: (a) => (log.push(`web ${a}`), `Opened ${a}`),
    closeWeb: () => (log.push('web close'), log.length > 1),
    draftNote: (p, page) => void log.push(`draft ${panes.indexOf(p as FakePane) + 1} ${page}`),
  };
  const registry = new CommandRegistry().register(...viewerCommands(api));
  const run = (line: string, ctx: CommandContext = { source: 'test' }) => registry.run(line, ctx);
  return { run, log, panes, registry, getSelection: () => selection, active: () => active };
}

describe('pane commands', () => {
  it('zoom, page-cols and goto act on the active pane by default', async () => {
    const { run, panes, log } = fake({ panes: [[1, 2], [3, 4, 5]] });
    expect(await run('zoom 150%')).toEqual({ ok: true });
    expect(await run('zoom in')).toEqual({ ok: true });
    expect(await run('page-cols 3')).toEqual({ ok: true });
    expect(await run('goto 4')).toEqual({ ok: true });
    expect(panes[1]).toMatchObject({ zoom: 1.75, cols: 3, page: 4 });
    expect(panes[0]).toMatchObject({ zoom: 1, cols: 1, page: 1 });
    expect(log).toEqual(['thumb 4']);
  });

  it('target another pane through the context', async () => {
    const { run, panes } = fake({ panes: [[1, 2], [3, 4, 5]] });
    await run('zoom fit', { source: 'test', pane: 1 });
    await run('zoom 50%', { source: 'test', pane: 1 });
    expect(panes.map((p) => p.zoom)).toEqual([0.5, 1]);
    expect(await run('zoom in', { source: 'test', pane: 3 })).toEqual({ ok: false, message: '"zoom" isn\'t available right now' });
  });

  it('explain bad arguments', async () => {
    const { run } = fake();
    expect(await run('zoom huge')).toEqual({ ok: false, message: 'Zoom is in, out, fit, or 25%–400%' });
    expect(await run('page-cols 16')).toEqual({ ok: false, message: 'Pages per row is 1–15, or next' });
    expect(await run('goto 9')).toEqual({ ok: false, message: "Page 9 isn't in this pane — try: pop 9" });
    expect(await run('goto x')).toEqual({ ok: false, message: "Page x isn't in this pane — try: pop x" });
    expect(await run('set-col 99')).toEqual({ ok: false, message: 'Columns are 1–15, auto, or stacked' });
  });

  it('are unavailable with no pane open', async () => {
    const { run, registry } = fake({ panes: [] });
    expect((await run('zoom in')).ok).toBe(false);
    expect(registry.all({ source: 'test' }).map((c) => c.id)).not.toContain('close');
  });

  it('page-cols next cycles 1 to 4', async () => {
    const { run, panes } = fake();
    const seen: number[] = [];
    for (let i = 0; i < 5; i++) {
      await run('page-cols next');
      seen.push(panes[0]!.cols);
    }
    expect(seen).toEqual([2, 3, 4, 1, 2]);
  });

  it('next and prev step through the pane and stop at the ends', async () => {
    const { run, panes } = fake({ panes: [[1, 2, 3]] });
    expect(await run('next')).toEqual({ ok: true });
    expect(await run('next')).toEqual({ ok: true });
    expect(await run('next')).toEqual({ ok: false, message: 'Already at the last page' });
    expect(panes[0]!.page).toBe(3);
    await run('prev');
    expect(panes[0]!.page).toBe(2);
  });

  it('focus picks a pane by number or wraps with next and prev', async () => {
    const { run, panes, active } = fake({ panes: [[1], [2], [3]] });
    await run('focus 1');
    expect(active()).toBe(panes[0]);
    await run('focus prev');
    expect(active()).toBe(panes[2]);
    await run('focus next');
    expect(active()).toBe(panes[0]);
    expect(await run('focus 4')).toEqual({ ok: false, message: 'Panes are 1–3, next or prev' });
  });

  it('@N in a command line targets that pane', async () => {
    const { run, panes } = fake({ panes: [[1, 2], [3, 4]] });
    await run('@1 zoom 200%');
    await run('@1 goto 2');
    expect(panes[0]).toMatchObject({ zoom: 2, page: 2 });
    expect(panes[1]).toMatchObject({ zoom: 1, page: 3 });
  });

  it('close and close-all', async () => {
    const { run, panes } = fake({ panes: [[1], [2], [3]] });
    await run('close', { source: 'test', pane: 1 });
    expect(panes.map((p) => p.pages[0])).toEqual([2, 3]);
    await run('close-all');
    expect(panes).toEqual([]);
  });
});

describe('document commands', () => {
  it('pop opens a range or the selection', async () => {
    const { run, log } = fake();
    expect(await run('pop')).toEqual({ ok: false, message: 'Select pages first, or give a range: pop 1-3' });
    expect(await run('pop 2-4, 9')).toEqual({ ok: true });
    await run('select 5-6');
    await run('pop');
    expect(log).toEqual(['open 2,3,4,9', 'open 5,6']);
  });

  it('select reports what it selected', async () => {
    const { run, getSelection } = fake();
    expect(await run('select 1-3')).toEqual({ ok: true, message: 'Selected pages 1–3' });
    expect(await run('select all')).toEqual({ ok: true, message: 'Selected all 10 pages' });
    expect(getSelection()).toHaveLength(10);
    await run('select none');
    expect(getSelection()).toEqual([]);
  });

  it('need an open document', async () => {
    const { run } = fake({ doc: null, panes: [] });
    expect((await run('pop 1')).ok).toBe(false);
    expect((await run('select all')).ok).toBe(false);
  });

  it('doc and reopen explain misses', async () => {
    const { run } = fake();
    expect(await run('doc book')).toEqual({ ok: true });
    expect(await run('doc zzz')).toEqual({ ok: false, message: 'No recent file matches "zzz"' }); // falls back to Recent
    expect(await run('reopen zzz')).toEqual({ ok: false, message: 'No recent file matches "zzz"' });
  });

  it('set-col reports the layout', async () => {
    const { run, log } = fake();
    expect(await run('set-col stacked')).toEqual({ ok: true, message: 'Columns: 1 · stacked' });
    expect(log).toEqual(['grid 1']);
  });
});

describe('viewerKeymap', () => {
  it('every binding runs a registered command', () => {
    const { registry } = fake();
    for (const b of viewerKeymap) expect(registry.find(parseInvocation(b.run).name), b.key).toBeDefined();
  });
});

describe('gesture-only commands', () => {
  it('open and popout refuse remote and link callers', async () => {
    const { run, log } = fake();
    expect((await run('open', { source: 'remote' })).ok).toBe(false);
    expect((await run('popout', { source: 'link' })).ok).toBe(false);
    await run('open', { source: 'key' });
    await run('popout', { source: 'palette' });
    expect(log).toEqual(['pick', 'popout']);
  });
});

describe('session and view commands', () => {
  it('save-view validates the name and says whether it replaced one', async () => {
    const { run } = fake();
    expect(await run('save-view   ')).toEqual({ ok: false, message: 'Usage: save-view <name>' });
    expect(await run('save-view Chapter  3')).toEqual({ ok: true, message: 'Saved view “Chapter 3”' });
    expect(await run('save-view chapter 3')).toEqual({ ok: true, message: 'Updated view “chapter 3”' });
    expect(await run('update-view')).toEqual({ ok: true, message: 'Updated view “chapter 3”' });
  });

  it('update-view needs a current view', async () => {
    const { run } = fake();
    expect((await run('update-view')).ok).toBe(false);
  });

  it('back takes a count', async () => {
    const { run } = fake();
    expect(await run('back')).toEqual({ ok: true, message: 'Back 1' });
    expect(await run('back 3')).toEqual({ ok: true, message: 'Back 3' });
    expect(await run('back two')).toEqual({ ok: false, message: 'back takes 1–5: how many sessions to go back' });
  });

  it('pass through to the viewer', async () => {
    const { run, log } = fake();
    expect(await run('open-view ch')).toEqual({ ok: true, message: 'Opened ch' });
    expect(await run('views')).toEqual({ ok: true, message: 'Views: A' });
    expect(await run('delete-view ch')).toEqual({ ok: true, message: 'Deleted ch' });
    expect(await run('new-session')).toEqual({ ok: true, message: 'New session · back goes to the one you left' });
    expect(await run('clear-recent')).toEqual({ ok: true, message: 'Recent files cleared' });
    expect(log).toEqual(['new', 'clear']);
  });
});

describe('notes on the PDF', () => {
  it('mode cycles Pages → Overlay → Skim, or sets one', async () => {
    const { run } = fake();
    expect(await run('mode')).toMatchObject({ ok: true, message: expect.stringContaining('Overlay') });
    expect(await run('mode')).toMatchObject({ ok: true, message: expect.stringContaining('Skim') });
    expect(await run('mode')).toMatchObject({ ok: true, message: 'Pages: just the PDF' });
    expect(await run('mode skim')).toMatchObject({ ok: true, message: expect.stringContaining('Skim') });
    expect(await run('mode nope')).toEqual({ ok: false, message: 'Modes are pages, overlay or skim' });
  });

  it('goto from Skim opens the page with its notes beside it', async () => {
    const { run } = fake();
    await run('mode skim');
    await run('goto 3');
    expect(await run('mode')).toMatchObject({ message: expect.stringContaining('Skim') }); // was overlay
  });

  it('note over a range makes a chapter, which needs a title', async () => {
    const { run, log } = fake({ panes: [[1, 2, 3, 4, 5]] });
    expect(await run('note pp.2-4 Methods')).toMatchObject({ ok: true });
    expect(await run('note pp. 2–4')).toEqual({ ok: false, message: 'Give pp. 2–4 a title, e.g. note pp.2-4 Chapter 2: Methods' });
    expect(await run('note pp.4-9 x')).toEqual({ ok: false, message: "Page 9 isn't in this pane" });
    expect(await run('note pp.4-2 x')).toEqual({ ok: false, message: 'pp. 4–2 runs backwards' });
    expect(log).toEqual(['note 1 2-4 Methods']);
  });

  it('note adds text on a page, or opens an empty card on the page you’re on', async () => {
    const { run, log } = fake({ panes: [[1, 2], [3, 4, 5]] });
    expect(await run('note p.4 check the proof')).toEqual({ ok: true, message: 'Added a note on p. 4' });
    expect(await run('note')).toEqual({ ok: true });
    expect(await run('note p.1', { source: 'test', pane: 1 })).toEqual({ ok: true });
    expect(await run('note p.1 nope')).toEqual({ ok: false, message: "Page 1 isn't in this pane" });
    expect(log).toEqual(['note 2 4 check the proof', 'draft 2 3', 'draft 1 1']);
  });

  it('parses an optional page in front of the text', () => {
    expect(parseNoteArgs('p.12 see fig 3')).toEqual({ page: 12, text: 'see fig 3' });
    expect(parseNoteArgs('p 7')).toEqual({ page: 7, text: '' });
    expect(parseNoteArgs('page 2 hi')).toEqual({ page: 2, text: 'hi' });
    expect(parseNoteArgs('3 reasons why')).toEqual({ text: '3 reasons why' });
    expect(parseNoteArgs('pressure is high')).toEqual({ text: 'pressure is high' });
  });
});

describe('web', () => {
  it('opens an address, closes the panel, and says when there is nothing to close', async () => {
    const { run, log } = fake();
    expect(await run('web close')).toEqual({ ok: false, message: 'No web page is open' });
    expect(await run('web example.com')).toEqual({ ok: true, message: 'Opened example.com' });
    expect(await run('web close')).toEqual({ ok: true });
    expect(await run('web')).toEqual({ ok: false, message: 'Usage: web <address | app | close>' });
    expect(log).toEqual(['web close', 'web example.com', 'web close']);
  });
});
