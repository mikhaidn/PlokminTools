/**
 * The plokmin-notes database: the only writer of notes. The notes app edits buffers through it;
 * the viewer can read it with the notes app closed. Other windows hear about writes on the bus
 * channel 'plokmin:notes-changed'.
 */
import { kv } from '../idb.ts';
import { cardText, insertBlock, insertionIndex, locate, replaceBlock, sanitizeBuffer, sanitizeNote, SCRATCH_ID, syncBlocks, splitBlocks, type Anchor, type Note, type NoteBuffer, type Stamp } from './model.ts';

const DB = 'plokmin-notes';
const STORES = ['notes', 'buffers'] as const;
const notes = kv<Note>(DB, STORES, 'notes');
const buffers = kv<NoteBuffer>(DB, STORES, 'buffers');

const changes = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('plokmin:notes-changed') : null;
const announce = (bufferId: string) => changes?.postMessage({ bufferId });
/** Calls `fn` when another window writes notes. */
export function onNotesChanged(fn: (bufferId: string) => void): void {
  const ch = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('plokmin:notes-changed') : null;
  if (ch) ch.onmessage = (e) => fn((e.data as { bufferId: string }).bufferId);
}

const newId = () => (crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);

export async function getBuffer(id: string): Promise<NoteBuffer | null> {
  const b = sanitizeBuffer(await buffers.get(id));
  if (b || id !== SCRATCH_ID) return b;
  const now = Date.now();
  return { v: 1, id: SCRATCH_ID, name: null, text: '', createdAt: now, updatedAt: now };
}

/** Named buffers, most recently edited first (scratch is not listed). */
export async function listBuffers(): Promise<NoteBuffer[]> {
  return (await buffers.getAll())
    .map(sanitizeBuffer)
    .filter((b): b is NoteBuffer => !!b && b.name !== null)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function findBuffer(name: string): Promise<NoteBuffer | null> {
  const q = name.trim().toLowerCase();
  const all = await listBuffers();
  return all.find((b) => b.name!.toLowerCase() === q) ?? all.find((b) => b.name!.toLowerCase().startsWith(q)) ?? null;
}

export async function notesOf(bufferId: string): Promise<Note[]> {
  return (await allNotes()).filter((n) => n.buffer?.id === bufferId);
}

export async function allNotes(): Promise<Note[]> {
  return (await notes.getAll()).map(sanitizeNote).filter((n): n is Note => !!n);
}

/**
 * Saves a buffer's text and syncs its notes block by block. New blocks get `stamp` (where the
 * paired viewer is) and an anchor on that page.
 */
export async function saveText(buffer: NoteBuffer, text: string, stamp?: Stamp): Promise<NoteBuffer> {
  const now = Date.now();
  const anchor = (s: Stamp | undefined): Anchor | undefined => (s ? { level: 'page', file: s.file, page: s.page } : undefined);
  const r = syncBlocks(await notesOf(buffer.id), splitBlocks(text), { bufferId: buffer.id, now, newId, stamp: () => stamp, anchor });
  await Promise.all([...r.dirty.map((n) => notes.set(n.id, n)), ...r.removed.map((id) => notes.delete(id))]);
  const next: NoteBuffer = { ...buffer, text, updatedAt: now };
  await buffers.set(buffer.id, next);
  announce(buffer.id);
  return next;
}

/** Copies a buffer's text and notes into a new named buffer (scratch is then emptied). */
export async function saveAs(buffer: NoteBuffer, name: string): Promise<NoteBuffer> {
  if (await findBuffer(name).then((b) => b?.name?.toLowerCase() === name.toLowerCase())) throw new Error(`There is already a buffer called “${name}”`);
  const now = Date.now();
  const named: NoteBuffer = { ...buffer, id: newId(), name, createdAt: now, updatedAt: now };
  await buffers.set(named.id, named);
  // Move the notes (ids, stamps and anchors) to the new buffer.
  for (const n of await notesOf(buffer.id)) await notes.set(n.id, { ...n, buffer: { id: named.id, order: n.buffer!.order } });
  if (buffer.id === SCRATCH_ID) await buffers.set(SCRATCH_ID, { ...buffer, text: '', updatedAt: now });
  else await buffers.delete(buffer.id);
  announce(named.id);
  return named;
}

export async function newBuffer(name: string): Promise<NoteBuffer> {
  if (await findBuffer(name).then((b) => b?.name?.toLowerCase() === name.toLowerCase())) throw new Error(`There is already a buffer called “${name}”`);
  const now = Date.now();
  const b: NoteBuffer = { v: 1, id: newId(), name, text: '', createdAt: now, updatedAt: now };
  await buffers.set(b.id, b);
  return b;
}

/** Deletes a buffer and its notes. */
export async function deleteBuffer(id: string): Promise<void> {
  for (const n of await notesOf(id)) await notes.delete(n.id);
  if (id === SCRATCH_ID) await buffers.set(SCRATCH_ID, { v: 1, id, name: null, text: '', createdAt: Date.now(), updatedAt: Date.now() });
  else await buffers.delete(id);
  announce(id);
}

/** Writes one note (e.g. after re-pinning it to a page). */
export async function putNote(n: Note): Promise<void> {
  await notes.set(n.id, n);
  announce(n.buffer?.id ?? '');
}

export async function renameBuffer(buffer: NoteBuffer, name: string): Promise<NoteBuffer> {
  const next = { ...buffer, name, updatedAt: Date.now() };
  await buffers.set(buffer.id, next);
  announce(buffer.id);
  return next;
}

// ---------- Notes on a PDF (the viewer's margin cards) ----------

/** Every note about a file (any buffer). */
export async function notesForFile(file: string): Promise<Note[]> {
  return (await allNotes()).filter((n) => locate(n)?.file === file);
}

/** The buffer a PDF's notes go in: the one paired with it, else the one named after it (made if missing). */
export async function pdfBuffer(file: string, fileName: string): Promise<NoteBuffer> {
  const paired = (await listBuffers()).find((b) => b.pairedFile === file);
  if (paired) return paired;
  const name = fileName.replace(/\.pdf$/i, '') || 'PDF notes';
  const named = await findBuffer(name).then((b) => (b?.name?.toLowerCase() === name.toLowerCase() ? b : null));
  const b = named ?? (await newBuffer(name));
  const next = { ...b, pairedFile: file };
  await buffers.set(b.id, next);
  return next;
}

/** A buffer's notes in paragraph order, re-synced first if the text and notes disagree. */
async function orderedNotes(buffer: NoteBuffer): Promise<{ buffer: NoteBuffer; notes: Note[] }> {
  const ordered = (await notesOf(buffer.id)).sort((a, b) => a.buffer!.order - b.buffer!.order);
  const blocks = splitBlocks(buffer.text);
  if (ordered.length === blocks.length && ordered.every((n, i) => n.body === blocks[i])) return { buffer, notes: ordered };
  const synced = await saveText(buffer, buffer.text);
  return { buffer: synced, notes: (await notesOf(buffer.id)).sort((a, b) => a.buffer!.order - b.buffer!.order) };
}

/**
 * Adds a note on a page of a PDF to that PDF's buffer, as a paragraph in page order (after the
 * last note for that page or an earlier one).
 */
export async function addNote(at: { file: string; name: string; page: number; to?: number }, input: string): Promise<Note> {
  const body = cardText(input);
  if (!body) throw new Error('Write something first, e.g. note p.3 check this proof');
  const { buffer, notes: ordered } = await orderedNotes(await pdfBuffer(at.file, at.name));
  const i = insertionIndex(ordered, at.file, at.page);
  const now = Date.now();
  const note: Note = {
    v: 1,
    id: newId(),
    body,
    createdAt: now,
    updatedAt: now,
    anchor: at.to && at.to > at.page ? { level: 'span', file: at.file, from: at.page, to: at.to } : { level: 'page', file: at.file, page: at.page },
    stamp: { file: at.file, name: at.name, page: at.page, at: now },
    buffer: { id: buffer.id, order: i },
  };
  const moved = ordered.slice(i).map((n) => ({ ...n, buffer: { id: buffer.id, order: n.buffer!.order + 1 } }));
  await Promise.all([note, ...moved].map((n) => notes.set(n.id, n)));
  await buffers.set(buffer.id, { ...buffer, text: insertBlock(buffer.text, i, body), updatedAt: now });
  announce(buffer.id);
  return note;
}

/** Rewrites one note's paragraph in its buffer (empty = delete it). Null if the note is gone. */
export async function editNote(id: string, input: string): Promise<Note | null> {
  const found = sanitizeNote(await notes.get(id));
  const b = found?.buffer && (await getBuffer(found.buffer.id));
  if (!found || !b) return null;
  const { buffer, notes: ordered } = await orderedNotes(b);
  const i = ordered.findIndex((n) => n.id === id);
  if (i < 0) return null;
  const body = cardText(input);
  const now = Date.now();
  let note: Note | null = null;
  if (body) {
    if (body === ordered[i]!.body) return ordered[i]!;
    note = { ...ordered[i]!, body, updatedAt: now };
    await notes.set(id, note);
  } else {
    await notes.delete(id);
    await Promise.all(ordered.slice(i + 1).map((n) => notes.set(n.id, { ...n, buffer: { id: buffer.id, order: n.buffer!.order - 1 } })));
  }
  await buffers.set(buffer.id, { ...buffer, text: replaceBlock(buffer.text, i, body), updatedAt: now });
  announce(buffer.id);
  return note;
}
