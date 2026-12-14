/**
 * Named views and session history. A view is just a session with a name: the panes, their
 * pages, zoom, pages per row and position. Views are kept until deleted; unnamed sessions
 * you leave (new-session, open-view) go to a short history. Pure: storage lives in store.ts.
 */
import { describePages } from './pages.ts';
import { sanitizeSession, type Session } from './session.ts';

export const HISTORY_LIMIT = 5;
export const NAME_MAX = 60;

export interface NamedSession extends Session {
  name: string;
}

/** Trims and validates a view name typed by the user. */
export function cleanName(input: string): string {
  const name = input.trim().replace(/\s+/g, ' ');
  if (!name) throw new Error('Give the view a name, e.g. save-view chapter 3');
  if (name.length > NAME_MAX) throw new Error(`View names are up to ${NAME_MAX} characters`);
  return name;
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Adds or replaces (same name, any case) a view. Newest first. */
export function putView(views: readonly NamedSession[], session: Session, name: string, now = Date.now()): NamedSession[] {
  const view: NamedSession = { ...session, name, savedAt: now };
  return [view, ...views.filter((v) => !same(v.name, name))];
}

export function removeView(views: readonly NamedSession[], name: string): NamedSession[] {
  return views.filter((v) => !same(v.name, name));
}

/** Exact name (any case) beats a prefix, which beats a substring. Throws with suggestions. */
export function findView(views: readonly NamedSession[], query: string): NamedSession {
  const q = query.trim().toLowerCase();
  if (!views.length) throw new Error('No saved views yet — try: save-view <name>');
  if (!q) throw new Error(`Which view? ${listNames(views)}`);
  const hit =
    views.find((v) => v.name.toLowerCase() === q) ??
    views.find((v) => v.name.toLowerCase().startsWith(q)) ??
    views.find((v) => v.name.toLowerCase().includes(q));
  if (!hit) throw new Error(`No view matches "${query}". ${listNames(views)}`);
  return hit;
}

export function listNames(views: readonly NamedSession[]): string {
  return views.length ? `Views: ${views.map((v) => v.name).join(', ')}` : 'No saved views yet';
}

/** Same panes showing the same pages (ignores zoom and position). */
function sameLayout(a: Session, b: Session): boolean {
  return a.panes.length === b.panes.length && a.panes.every((p, i) => p.hash === b.panes[i]!.hash && p.pages.join() === b.panes[i]!.pages.join());
}

/**
 * Remembers a session you're leaving. Empty sessions are skipped, and a session with the
 * same layout as the latest entry replaces it rather than stacking duplicates.
 */
export function pushHistory(history: readonly Session[], left: Session, limit = HISTORY_LIMIT): Session[] {
  if (!left.panes.length) return [...history];
  const rest = history.filter((h, i) => !(i === 0 && sameLayout(h, left)));
  const { name: _name, ...unnamed } = left as Partial<NamedSession> & Session;
  return [unnamed, ...rest].slice(0, limit);
}

/**
 * A short title for a session: "report.pdf · p. 5" for one pane, "report.pdf, notes.pdf ·
 * 3 panes" for several. `names` maps file hash → file name; `pageCount` gives page totals.
 */
export function describeSession(s: Session, names: ReadonlyMap<string, { name: string; numPages: number }>): string {
  if (!s.panes.length) return 'Empty';
  const files = [...new Set(s.panes.map((p) => names.get(p.hash)?.name ?? 'missing file'))];
  if (s.panes.length === 1) {
    const p = s.panes[0]!;
    const total = names.get(p.hash)?.numPages ?? Math.max(...p.pages);
    const range = p.pages.length === total ? '' : ` (${describePages(p.pages, total)})`;
    return `${files[0]}${range} · p. ${p.page}`;
  }
  const shown = files.length > 2 ? `${files.slice(0, 2).join(', ')} +${files.length - 2}` : files.join(', ');
  return `${shown} · ${s.panes.length} panes`;
}

/** Validates a stored list of views (drops bad entries). */
export function sanitizeViews(raw: unknown): NamedSession[] {
  if (!Array.isArray(raw)) return [];
  const out: NamedSession[] = [];
  for (const r of raw) {
    const s = sanitizeSession(r);
    const name = (r as { name?: unknown } | null)?.name;
    if (s && typeof name === 'string' && name.trim() && !out.some((v) => same(v.name, name))) out.push({ ...s, name: name.trim().slice(0, NAME_MAX) });
  }
  return out;
}

/** Validates stored history (drops bad or empty entries). */
export function sanitizeHistory(raw: unknown): Session[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((r) => sanitizeSession(r))
    .filter((s): s is Session => !!s && s.panes.length > 0)
    .slice(0, HISTORY_LIMIT);
}
