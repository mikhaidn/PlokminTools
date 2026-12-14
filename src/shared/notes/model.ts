/**
 * Notes: one record per block (paragraph) of text, wherever it was written. A block can be
 * about a range of pages (Span), one page (Page) or a phrase on a page (Spot), and remembers
 * where you were reading when you wrote it (its stamp). Pure: storage is in store.ts.
 */

export type Anchor =
  | { level: 'span'; file: string; from: number; to: number }
  | { level: 'page'; file: string; page: number }
  | { level: 'spot'; file: string; page: number; quads: number[][]; quote?: string };

/** Where you were when you wrote it: only set while a notes buffer is paired with a viewer. */
export interface Stamp {
  file: string;
  name: string;
  page: number;
  at: number;
}

export interface Note {
  v: 1;
  id: string;
  body: string;
  createdAt: number;
  updatedAt: number;
  anchor?: Anchor;
  stamp?: Stamp;
  /** Its place in a notes buffer. */
  buffer?: { id: string; order: number };
}

export interface NoteBuffer {
  v: 1;
  id: string;
  /** null = the scratch buffer. */
  name: string | null;
  /** The buffer exactly as typed; notes are derived from it block by block. */
  text: string;
  /** File this buffer annotates, when it was paired with a viewer. */
  pairedFile?: string;
  createdAt: number;
  updatedAt: number;
}

export const SCRATCH_ID = 'scratch';

/** Paragraphs: runs of non-blank lines. Command (:) and result (→) lines belong to their paragraph. */
export function splitBlocks(text: string): string[] {
  return text
    .split(/\n[ \t]*\n/)
    .map((b) => b.replace(/^\n+|\s+$/g, ''))
    .filter((b) => b.trim().length > 0);
}

/** How alike two paragraphs are, 0–1: shared words over all words. */
export function similarity(a: string, b: string): number {
  const words = (t: string) => new Set(t.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []);
  const wa = words(a);
  const wb = words(b);
  if (!wa.size && !wb.size) return 1;
  let shared = 0;
  for (const w of wa) if (wb.has(w)) shared++;
  return shared / (wa.size + wb.size - shared);
}
const SIMILAR = 0.3;

/** Line numbers where each block from splitBlocks starts (for labels beside paragraphs). */
export function blockStartLines(text: string): number[] {
  const out: number[] = [];
  let prevBlank = true;
  text.split('\n').forEach((line, i) => {
    const blank = line.trim() === '';
    if (!blank && prevBlank) out.push(i);
    prevBlank = blank;
  });
  return out;
}

/** Ties a note to a page (re-pinning keeps when it was written, updates where). */
export function pinTo(n: Note, at: { file: string; name: string; page: number }, now: number): Note {
  return { ...n, anchor: { level: 'page', file: at.file, page: at.page }, stamp: { file: at.file, name: at.name, page: at.page, at: n.stamp?.at ?? now }, updatedAt: now };
}

export interface SyncResult {
  /** Every note of the buffer, in order, with new and changed ones updated. */
  notes: Note[];
  /** Notes whose block was deleted. */
  removed: string[];
  /** Notes that are new or changed and need writing. */
  dirty: Note[];
}

/**
 * Matches a buffer's blocks to its existing notes so ids, anchors and stamps survive edits:
 * unchanged blocks keep their note; an edited block takes the leftover note it most resembles;
 * anything left over is new (stamped with `stamp()`) or removed.
 */
export function syncBlocks(
  old: readonly Note[],
  blocks: readonly string[],
  opts: { bufferId: string; now: number; newId: () => string; stamp?: () => Stamp | undefined; anchor?: (stamp: Stamp | undefined) => Anchor | undefined },
): SyncResult {
  const prev = [...old].sort((a, b) => (a.buffer?.order ?? 0) - (b.buffer?.order ?? 0));
  // 1. Unchanged blocks keep their note (even if the paragraph moved).
  const match: (number | undefined)[] = blocks.map(() => undefined);
  const used = new Set<number>();
  blocks.forEach((body, i) => {
    const j = prev.findIndex((n, k) => !used.has(k) && n.body === body);
    if (j >= 0) {
      match[i] = j;
      used.add(j);
    }
  });
  // 2. Edited blocks take the leftover note they most resemble (shared words), if any is close.
  blocks.forEach((body, i) => {
    if (match[i] !== undefined) return;
    let best = -1;
    let score = SIMILAR;
    prev.forEach((n, k) => {
      if (used.has(k)) return;
      const s = similarity(n.body, body) - Math.abs(k - i) * 0.001; // ties: the nearest one
      if (s > score) [best, score] = [k, s];
    });
    if (best >= 0) {
      match[i] = best;
      used.add(best);
    }
  });

  const notes: Note[] = [];
  const dirty: Note[] = [];
  blocks.forEach((body, i) => {
    const order = i;
    const j = match[i];
    if (j !== undefined) {
      const n = prev[j]!;
      const changed = n.body !== body || n.buffer?.order !== order || n.buffer?.id !== opts.bufferId;
      const next: Note = changed ? { ...n, body, updatedAt: n.body !== body ? opts.now : n.updatedAt, buffer: { id: opts.bufferId, order } } : n;
      notes.push(next);
      if (changed) dirty.push(next);
    } else {
      const stamp = opts.stamp?.();
      const anchor = opts.anchor?.(stamp);
      const n: Note = { v: 1, id: opts.newId(), body, createdAt: opts.now, updatedAt: opts.now, buffer: { id: opts.bufferId, order }, ...(stamp ? { stamp } : {}), ...(anchor ? { anchor } : {}) };
      notes.push(n);
      dirty.push(n);
    }
  });
  const removed = prev.filter((_, k) => !used.has(k)).map((n) => n.id);
  return { notes, removed, dirty };
}

/** The file and first page a note is about (its anchor), or where it was written (its stamp). */
export function locate(n: Note): { file: string; page: number; level: number } | null {
  const a = n.anchor;
  if (a) return { file: a.file, page: a.level === 'span' ? a.from : a.page, level: a.level === 'span' ? 0 : a.level === 'page' ? 1 : 2 };
  if (n.stamp) return { file: n.stamp.file, page: n.stamp.page, level: 1 };
  return null;
}

/** Time order: buffer order within a buffer, otherwise when it was written. */
export function asWritten(notes: readonly Note[]): Note[] {
  return [...notes].sort((a, b) => (a.buffer && b.buffer && a.buffer.id === b.buffer.id ? a.buffer.order - b.buffer.order : a.createdAt - b.createdAt));
}

/** Location order: by file name, then page, Span before Page before Spot, then time. Unplaced notes last. */
export function byLocation(notes: readonly Note[], fileName: (hash: string) => string = (h) => h): Note[] {
  return [...notes].sort((a, b) => {
    const la = locate(a);
    const lb = locate(b);
    if (!la || !lb) return la ? -1 : lb ? 1 : a.createdAt - b.createdAt;
    return fileName(la.file).localeCompare(fileName(lb.file)) || la.page - lb.page || la.level - lb.level || a.createdAt - b.createdAt;
  });
}

/** "p. 12" / "pp. 3–5" for a note's anchor or stamp. */
export function describePlace(n: Note): string {
  const a = n.anchor;
  if (a?.level === 'span') return `pp. ${a.from}–${a.to}`;
  if (a) return `p. ${a.page}`;
  return n.stamp ? `p. ${n.stamp.page}` : '';
}

/** Validates a stored note; null if it isn't one we can read. */
export function sanitizeNote(raw: unknown): Note | null {
  const r = raw as Partial<Note> | null;
  if (!r || r.v !== 1 || typeof r.id !== 'string' || typeof r.body !== 'string') return null;
  return r as Note;
}

export function sanitizeBuffer(raw: unknown): NoteBuffer | null {
  const r = raw as Partial<NoteBuffer> | null;
  if (!r || r.v !== 1 || typeof r.id !== 'string' || typeof r.text !== 'string' || (r.name !== null && typeof r.name !== 'string')) return null;
  return r as NoteBuffer;
}

/** Trims and validates a buffer name. */
export function cleanBufferName(input: string): string {
  const name = input.trim().replace(/\s+/g, ' ');
  if (!name) throw new Error('Give it a name, e.g. save-as reading notes');
  if (name.length > 60) throw new Error('Names are up to 60 characters');
  if (name.toLowerCase() === 'scratch') throw new Error('“scratch” is the unnamed buffer — pick another name');
  return name;
}
