/** Session model for "pick up where you left off". Pure: storage lives in store.ts. */

import { MAX_COLS } from './layout.ts';

export interface PaneSnapshot {
  hash: string;
  pages: number[];
  zoom: number;
  pageCols: number;
  /** Anchor: first page of the row at the top of the pane when saved… */
  page: number;
  /** …and how far (0–1) into that row the view starts. See viewport.ts. */
  offset: number;
}

export interface Session {
  version: 1;
  panes: PaneSnapshot[];
  activePane: number;
  gridCols: number;
  savedAt: number;
  /** Set when this session is (or was opened from) a named view. See views.ts. */
  name?: string;
}

export interface RecentFile {
  hash: string;
  name: string;
  numPages: number;
  size: number;
  lastOpened: number;
}

const isInt = (n: unknown, min: number, max = Infinity): n is number => Number.isInteger(n) && (n as number) >= min && (n as number) <= max;

/** Validates untrusted stored data; drops bad panes rather than failing the whole session. */
export function sanitizeSession(raw: unknown): Session | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.version !== 1 || !Array.isArray(r.panes)) return null;
  const panes: PaneSnapshot[] = [];
  for (const p of r.panes as Record<string, unknown>[]) {
    if (!p || typeof p.hash !== 'string' || !/^[0-9a-f]{64}$/.test(p.hash)) continue;
    if (!Array.isArray(p.pages) || !p.pages.length || !p.pages.every((n) => isInt(n, 1))) continue;
    panes.push({
      hash: p.hash,
      pages: p.pages as number[],
      zoom: typeof p.zoom === 'number' && p.zoom >= 0.25 && p.zoom <= 4 ? p.zoom : 1,
      pageCols: isInt(p.pageCols, 1, MAX_COLS) ? p.pageCols : 1,
      page: isInt(p.page, 1) && (p.pages as number[]).includes(p.page) ? p.page : (p.pages[0] as number),
      offset: typeof p.offset === 'number' && p.offset >= 0 && p.offset <= 1 ? p.offset : 0,
    });
  }
  return {
    version: 1,
    panes,
    activePane: isInt(r.activePane, 0, Math.max(0, panes.length - 1)) ? r.activePane : 0,
    gridCols: isInt(r.gridCols, 0, MAX_COLS) ? r.gridCols : 0,
    savedAt: typeof r.savedAt === 'number' ? r.savedAt : 0,
    ...(typeof r.name === 'string' && r.name.trim() ? { name: r.name.trim().slice(0, 60) } : {}),
  };
}

/**
 * Which stored files to keep: everything the given sessions reference (the current one and
 * saved views), plus the most recently opened up to `limit` in total.
 */
export function filesToKeep(recent: readonly RecentFile[], sessions: readonly (Session | null)[], limit: number): Set<string> {
  const keep = new Set(sessions.flatMap((s) => s?.panes.map((p) => p.hash) ?? []));
  for (const f of [...recent].sort((a, b) => b.lastOpened - a.lastOpened)) {
    if (keep.size >= limit) break;
    keep.add(f.hash);
  }
  return keep;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 ** 2).toFixed(1)} MB`;
}

/** "just now", "5 min ago", "3 h ago", "2 d ago". */
export function timeAgo(then: number, now = Date.now()): string {
  const s = Math.max(0, (now - then) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
