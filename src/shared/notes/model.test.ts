import { describe, expect, it } from 'vitest';
import { asWritten, blockStartLines, byLocation, cardText, cleanBufferName, insertBlock, insertionIndex, notesByPage, pinTo, skimOutline, describePlace, locate, replaceBlock, sanitizeBuffer, splitBlocks, syncBlocks, type Note, type Stamp } from './model.ts';

const F = (c: string) => c.repeat(64);

describe('splitBlocks', () => {
  it('splits on blank lines and keeps command and result lines with their paragraph', () => {
    expect(splitBlocks('one\nstill one\n\n\ntwo\n:goto 3\n  → ok\n  \n\nthree  \n')).toEqual(['one\nstill one', 'two\n:goto 3\n  → ok', 'three']);
    expect(splitBlocks('\n\n  \n')).toEqual([]);
  });
});

describe('blockStartLines', () => {
  it('finds the first line of every block splitBlocks returns', () => {
    const text = '\none\nstill one\n\n  \ntwo\n:goto 3\n\nthree';
    expect(blockStartLines(text)).toEqual([1, 5, 8]);
    expect(blockStartLines(text)).toHaveLength(splitBlocks(text).length);
  });
});

describe('pinTo', () => {
  it('ties a note to a page, keeping when it was first written', () => {
    const n: Note = { v: 1, id: 'n', body: 'x', createdAt: 1, updatedAt: 1, stamp: { file: F('a'), name: 'a.pdf', page: 2, at: 1 } };
    expect(pinTo(n, { file: F('b'), name: 'b.pdf', page: 9 }, 50)).toMatchObject({ anchor: { level: 'page', file: F('b'), page: 9 }, stamp: { page: 9, at: 1, name: 'b.pdf' }, updatedAt: 50 });
  });
});

describe('syncBlocks', () => {
  let n = 0;
  const opts = (stamp?: Stamp) => ({ bufferId: 'b', now: 50, newId: () => `id${++n}`, stamp: () => stamp });
  const first = () => {
    n = 0;
    return syncBlocks([], ['alpha', 'beta', 'gamma'], { ...opts(), now: 10 }).notes;
  };

  it('creates notes for new blocks, stamped with where you were', () => {
    n = 0;
    const stamp: Stamp = { file: F('a'), name: 'a.pdf', page: 4, at: 10 };
    const r = syncBlocks([], ['alpha', 'beta'], { ...opts(stamp), anchor: (s) => (s ? { level: 'page', file: s.file, page: s.page } : undefined) });
    expect(r.notes.map((x) => [x.id, x.body, x.buffer?.order, x.stamp?.page, x.anchor?.level])).toEqual([
      ['id1', 'alpha', 0, 4, 'page'],
      ['id2', 'beta', 1, 4, 'page'],
    ]);
    expect(r.dirty).toHaveLength(2);
    expect(r.removed).toEqual([]);
  });

  it('keeps ids through edits, inserts and deletes', () => {
    const notes = first();
    const r = syncBlocks(notes, ['alpha', 'something new', 'beta edited', 'gamma'], opts());
    expect(r.notes.map((x) => x.id)).toEqual(['id1', 'id4', 'id2', 'id3']);
    expect(r.notes[2]).toMatchObject({ body: 'beta edited', createdAt: 10, updatedAt: 50 });
    expect(r.dirty.map((x) => x.id).sort()).toEqual(['id2', 'id3', 'id4']); // gamma only moved
    const r2 = syncBlocks(r.notes, ['alpha', 'gamma'], opts());
    expect(r2.notes.map((x) => x.id)).toEqual(['id1', 'id3']);
    expect(r2.removed.sort()).toEqual(['id2', 'id4']);
  });

  it('a rewrite in place keeps its note (and page); one next to a new paragraph is new', () => {
    const notes = first();
    const r = syncBlocks(notes, ['alpha', 'completely different', 'gamma'], opts());
    expect(r.notes.map((x) => x.id)).toEqual(['id1', 'id2', 'id3']);
    expect(r.removed).toEqual([]);
    const grown = syncBlocks(notes, ['alpha', 'new one', 'another', 'gamma'], opts());
    expect(grown.removed).toEqual(['id2']);
  });

  it('writes nothing when nothing changed', () => {
    const notes = first();
    expect(syncBlocks(notes, ['alpha', 'beta', 'gamma'], opts()).dirty).toEqual([]);
  });

  it('follows a moved paragraph', () => {
    const notes = first();
    const r = syncBlocks(notes, ['gamma', 'alpha', 'beta'], opts());
    expect(r.notes.map((x) => x.id)).toEqual(['id3', 'id1', 'id2']);
  });
});

describe('orders', () => {
  const note = (id: string, createdAt: number, place?: { file: string; page: number; level?: 'span' | 'spot' }, order?: number): Note => ({
    v: 1,
    id,
    body: id,
    createdAt,
    updatedAt: createdAt,
    ...(place
      ? place.level === 'span'
        ? { anchor: { level: 'span', file: place.file, from: place.page, to: place.page + 2 } }
        : place.level === 'spot'
          ? { anchor: { level: 'spot', file: place.file, page: place.page, quads: [] } }
          : { stamp: { file: place.file, name: '', page: place.page, at: createdAt } }
      : {}),
    ...(order !== undefined ? { buffer: { id: 'b', order } } : {}),
  });
  const notes = [note('c', 3, { file: F('a'), page: 9 }, 0), note('a', 1, { file: F('a'), page: 2 }, 2), note('x', 5), note('b', 2, { file: F('a'), page: 2, level: 'span' }, 1), note('s', 4, { file: F('a'), page: 2, level: 'spot' })];

  it('as written follows buffer order, else time', () => {
    expect(asWritten(notes.filter((n) => n.buffer)).map((n) => n.id)).toEqual(['c', 'b', 'a']);
    expect(asWritten([notes[2]!, notes[4]!]).map((n) => n.id)).toEqual(['s', 'x']);
  });

  it('by location sorts by file, page, then Span, Page, Spot; unplaced last', () => {
    expect(byLocation(notes).map((n) => n.id)).toEqual(['b', 'a', 's', 'c', 'x']);
  });

  it('describes where a note is', () => {
    expect(notes.map(describePlace)).toEqual(['p. 9', 'p. 2', '', 'pp. 2–4', 'p. 2']);
    expect(locate(notes[2]!)).toBeNull();
  });
});

describe('validation', () => {
  it('checks buffer names and stored buffers', () => {
    expect(cleanBufferName('  Reading   notes ')).toBe('Reading notes');
    expect(() => cleanBufferName('scratch')).toThrow(/unnamed/);
    expect(() => cleanBufferName(' ')).toThrow(/name/);
    expect(sanitizeBuffer({ v: 1, id: 'x', name: null, text: '', createdAt: 0, updatedAt: 0 })).not.toBeNull();
    expect(sanitizeBuffer({ v: 2, id: 'x', name: null, text: '' })).toBeNull();
  });
});

describe('replaceBlock / insertBlock', () => {
  const text = 'intro\n\none\nstill one\n\n\ntwo\n';
  it('replaces one paragraph and leaves the spacing around it alone', () => {
    expect(replaceBlock(text, 1, 'ONE')).toBe('intro\n\nONE\n\n\ntwo\n');
    expect(splitBlocks(replaceBlock(text, 2, 'b\nc'))).toEqual(['intro', 'one\nstill one', 'b\nc']);
  });
  it('deletes a paragraph with the blank lines after it (or before it, when last)', () => {
    expect(replaceBlock(text, 0, '')).toBe('one\nstill one\n\n\ntwo\n');
    expect(replaceBlock(text, 2, '')).toBe('intro\n\none\nstill one\n');
    expect(replaceBlock('solo', 0, '')).toBe('');
    expect(() => replaceBlock(text, 3, 'x')).toThrow();
  });
  it('inserts before a paragraph, or at the end', () => {
    expect(splitBlocks(insertBlock(text, 1, 'new'))).toEqual(['intro', 'new', 'one\nstill one', 'two']);
    expect(insertBlock(text, 3, 'last')).toBe('intro\n\none\nstill one\n\n\ntwo\n\nlast\n');
    expect(insertBlock('', 0, 'first')).toBe('first\n');
  });
  it('keeps a card to one paragraph', () => {
    expect(cardText('\n a\n\n  \nb  \n\n')).toBe(' a\nb');
  });
});

describe('insertionIndex / notesByPage', () => {
  const note = (id: string, page: number | null, file = F('a'), order = 0): Note => ({
    v: 1, id, body: id, createdAt: order, updatedAt: order, buffer: { id: 'b', order },
    ...(page === null ? {} : { anchor: { level: 'page' as const, file, page } }),
  });
  const ordered = [note('intro', null, F('a'), 0), note('p2', 2, F('a'), 1), note('p5', 5, F('a'), 2), note('other', 1, F('b'), 3), note('p9', 9, F('a'), 4)];
  it('puts a new note after the last one for that page or an earlier page', () => {
    expect(insertionIndex(ordered, F('a'), 5)).toBe(3);
    expect(insertionIndex(ordered, F('a'), 7)).toBe(3);
    expect(insertionIndex(ordered, F('a'), 12)).toBe(5);
  });
  it('before the first later page when nothing comes earlier; at the end in a fresh buffer', () => {
    expect(insertionIndex(ordered, F('a'), 1)).toBe(1);
    expect(insertionIndex([note('x', null)], F('a'), 3)).toBe(1);
    expect(insertionIndex([], F('a'), 3)).toBe(0);
  });
  it('groups a file’s notes by page, Span before Page', () => {
    const span: Note = { ...note('span', null, F('a'), 5), anchor: { level: 'span', file: F('a'), from: 5, to: 8 } };
    const byPage = notesByPage([...ordered, span], F('a'));
    expect([...byPage.keys()].sort((a, b) => a - b)).toEqual([2, 5, 9]);
    expect(byPage.get(5)!.map((n) => n.id)).toEqual(['span', 'p5']);
  });
});


describe('skimOutline', () => {
  const at = (id: string, anchor: Note['anchor']): Note => ({ v: 1, id, body: id, createdAt: 0, updatedAt: 0, anchor });
  it('chapters from Span notes, rows for pages with notes, gaps for the rest', () => {
    const f = F('a');
    const ch = at('Methods', { level: 'span', file: f, from: 3, to: 6 });
    const p3 = at('p3', { level: 'page', file: f, page: 3 });
    const p5 = at('p5', { level: 'page', file: f, page: 5 });
    const byPage = notesByPage([ch, p3, p5], f);
    expect(skimOutline(byPage, [1, 2, 3, 4, 5, 6, 7])).toEqual([
      { kind: 'gap', from: 1, to: 2 },
      { kind: 'chapter', note: ch, from: 3, to: 6 },
      { kind: 'page', page: 3, notes: [p3] },
      { kind: 'gap', from: 4, to: 4 },
      { kind: 'page', page: 5, notes: [p5] },
      { kind: 'gap', from: 6, to: 7 },
    ]);
    expect(skimOutline(new Map(), [1, 2])).toEqual([{ kind: 'gap', from: 1, to: 2 }]);
  });
});
