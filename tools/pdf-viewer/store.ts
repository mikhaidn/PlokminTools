import { kv } from '../../src/shared/idb.ts';
import { filesToKeep, sanitizeSession, type RecentFile, type Session } from './session.ts';
import { sanitizeHistory, sanitizeViews, type NamedSession } from './views.ts';

// Declare every store up front; see src/shared/idb.ts. Notes live in their own database
// (shared with the notes app), so clearing files here never deletes what someone wrote.
const DB = 'plokmin-pdf-viewer';
const STORES = ['files', 'recent', 'session'] as const;
const files = kv<ArrayBuffer>(DB, STORES, 'files');
const recent = kv<RecentFile>(DB, STORES, 'recent');
// The "session" store holds three keys: 'current', 'views' (named) and 'history' (recent unnamed).
const session = kv<unknown>(DB, STORES, 'session');

export const RECENT_LIMIT = 8;
let persistRequested = false;

export async function rememberFile(meta: Omit<RecentFile, 'lastOpened'>, bytes: ArrayBuffer): Promise<void> {
  if (!persistRequested) {
    persistRequested = true;
    void navigator.storage?.persist?.(); // ask the browser not to evict our files
  }
  if (!(await files.get(meta.hash))) await files.set(meta.hash, bytes);
  await recent.set(meta.hash, { ...meta, lastOpened: Date.now() });
  await prune();
}

export async function loadFile(hash: string): Promise<{ meta: RecentFile; bytes: ArrayBuffer } | null> {
  const [meta, bytes] = await Promise.all([recent.get(hash), files.get(hash)]);
  return meta && bytes ? { meta, bytes } : null;
}

export async function recentFiles(): Promise<RecentFile[]> {
  const all = await recent.getAll();
  return all.sort((a, b) => b.lastOpened - a.lastOpened);
}

export async function saveSession(s: Session): Promise<void> {
  await session.set('current', s);
}

export async function loadSession(): Promise<Session | null> {
  return sanitizeSession(await session.get('current'));
}

export async function loadViews(): Promise<NamedSession[]> {
  return sanitizeViews(await session.get('views'));
}

export async function saveViews(views: readonly NamedSession[]): Promise<void> {
  await session.set('views', views);
  await prune();
}

export async function loadHistory(): Promise<Session[]> {
  return sanitizeHistory(await session.get('history'));
}

export async function saveHistory(history: readonly Session[]): Promise<void> {
  await session.set('history', history);
}

/** Sessions whose files must stay stored: the current one and every saved view. */
async function pinned(): Promise<Session[]> {
  const [current, views] = await Promise.all([loadSession(), loadViews()]);
  return current ? [current, ...views] : views;
}

export async function clearRecent(): Promise<void> {
  const keep = filesToKeep([], await pinned(), 0); // only what open panes and saved views need
  for (const h of await recent.keys()) if (!keep.has(h)) await Promise.all([recent.delete(h), files.delete(h)]);
}

/** Drops stored files that are neither in the session nor among the most recent. */
async function prune(): Promise<void> {
  const keep = filesToKeep(await recent.getAll(), await pinned(), RECENT_LIMIT);
  for (const h of await files.keys()) if (!keep.has(h)) await files.delete(h);
  for (const h of await recent.keys()) if (!keep.has(h)) await recent.delete(h);
}
