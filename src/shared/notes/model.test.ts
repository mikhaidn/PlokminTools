import { describe, expect, it } from 'vitest';
import { asWritten, blockStartLines, byLocation, cleanBufferName, pinTo, describePlace, locate, sanitizeBuffer, splitBlocks, syncBlocks, type Note, type Stamp } from './model.ts';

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

  it('treats a rewrite as a new note', () => {
    const notes = first();
    const r = syncBlocks(notes, ['alpha', 'completely different', 'gamma'], opts());
    expect(r.notes.map((x) => x.id)).toEqual(['id1', 'id4', 'id3']);
    expect(r.removed).toEqual(['id2']);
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
