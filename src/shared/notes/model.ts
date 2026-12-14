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

const isBlank = (line: string) => /^\s*$/.test(line);

/** Line ranges [start, end) of each paragraph: runs of non-blank lines. */
export function blockRanges(text: string): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  text.split('\n').forEach((line, i) => {
    const last = out.at(-1);
    if (isBlank(line)) return;
    if (last && last.end === i) last.end = i + 1;
    else out.push({ start: i, end: i + 1 });
  });
  return out;
}

/** Paragraphs: runs of non-blank lines. Command (:) and result (→) lines belong to their paragraph. */
export function splitBlocks(text: string): string[] {
  const lines = text.split('\n');
  return blockRanges(text).map((r) => lines.slice(r.start, r.end).join('\n').replace(/\s+$/, ''));
}

/** Replaces paragraph `i` with `body`; an empty body deletes it (and the blank lines after it). */
export function replaceBlock(text: string, i: number, body: string): string {
  const r = blockRanges(text)[i];
  if (!r) throw new RangeError(`No paragraph ${i + 1}`);
  const lines = text.split('\n');
  if (body) {
    lines.splice(r.start, r.end - r.start, ...body.split('\n'));
    return lines.join('\n');
  }
  let [start, end] = [r.start, r.end];
  while (end < lines.length && isBlank(lines[end]!)) end++;
  if (end === lines.length) while (start > 0 && isBlank(lines[start - 1]!)) start--;
  lines.splice(start, end - start);
  const out = lines.join('\n');
  return out && text.endsWith('\n') && !out.endsWith('\n') ? `${out}\n` : out;
}

/** Inserts `body` as a new paragraph before paragraph `i` (or at the end when there is none). */
export function insertBlock(text: string, i: number, body: string): string {
  const r = blockRanges(text)[i];
  if (r) {
    const lines = text.split('\n');
    lines.splice(r.start, 0, ...body.split('\n'), '');
    return lines.join('\n');
  }
  const head = text.replace(/\s+$/, '');
  return head ? `${head}\n\n${body}\n` : `${body}\n`;
}

/** A margin card is one paragraph: blank lines inside it are dropped, trailing space trimmed. */
export function cardText(input: string): string {
  return input.replace(/\n\s*\n/g, '\n').replace(/^\s*\n/, '').replace(/\s+$/, '');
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
  return blockRanges(text).map((r) => r.start);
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

  // 3. Rewritten in place: between two matched paragraphs, as many new blocks as leftover notes
  //    pair up in order (so a short note you reword keeps its page).
  for (let i = 0; i < blocks.length; ) {
    if (match[i] !== undefined) {
      i++;
      continue;
    }
    let end = i;
    while (end < blocks.length && match[end] === undefined) end++;
    const lo = i > 0 ? match[i - 1]! : -1;
    const hi = end < blocks.length ? match[end]! : prev.length;
    const free = prev.map((_, k) => k).filter((k) => k > lo && k < hi && !used.has(k));
    if (free.length === end - i) free.forEach((k, j) => ((match[i + j] = k), used.add(k)));
    i = end;
  }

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

/**
 * Where a new note for `page` of `file` goes in a buffer's paragraphs (given in buffer order):
 * after the last note for that page or an earlier one; else before the first note for a later
 * page; else at the end.
 */
export function insertionIndex(ordered: readonly Note[], file: string, page: number): number {
  let after = -1;
  let before = -1;
  ordered.forEach((n, i) => {
    const at = locate(n);
    if (!at || at.file !== file) return;
    if (at.page <= page) after = i;
    else if (before < 0) before = i;
  });
  return after >= 0 ? after + 1 : before >= 0 ? before : ordered.length;
}

/** A file's notes grouped by the page they're about: Span first, then Page, then Spot, in writing order. */
export function notesByPage(notes: readonly Note[], file: string): Map<number, Note[]> {
  const out = new Map<number, Note[]>();
  for (const n of asWritten(notes)) {
    const at = locate(n);
    if (!at || at.file !== file) continue;
    out.set(at.page, [...(out.get(at.page) ?? []), n]);
  }
  for (const list of out.values()) list.sort((a, b) => locate(a)!.level - locate(b)!.level);
  return out;
}

export type SkimItem =
  | { kind: 'chapter'; note: Note; from: number; to: number }
  | { kind: 'page'; page: number; notes: Note[] }
  | { kind: 'gap'; from: number; to: number };

/**
 * Skim mode's outline of a pane: Span notes become chapter headings at their first page, pages
 * with notes become rows, and runs of pages without notes collapse into gaps.
 */
export function skimOutline(byPage: ReadonlyMap<number, readonly Note[]>, pages: readonly number[]): SkimItem[] {
  const out: SkimItem[] = [];
  for (const p of pages) {
    const list = byPage.get(p) ?? [];
    const spans = list.filter((n) => n.anchor?.level === 'span');
    const rest = list.filter((n) => n.anchor?.level !== 'span');
    if (!list.length) {
      const last = out.at(-1);
      if (last?.kind === 'gap') last.to = p;
      else out.push({ kind: 'gap', from: p, to: p });
      continue;
    }
    for (const n of spans) if (n.anchor?.level === 'span') out.push({ kind: 'chapter', note: n, from: n.anchor.from, to: n.anchor.to });
    if (rest.length) out.push({ kind: 'page', page: p, notes: rest });
  }
  return out;
}
