/** Shell-style history of command lines for the palette. Pure; palette.ts stores it. */

export const HISTORY_CAP = 50;

/** Adds `line` as the newest entry (moving it up if it was already there). Newest first. */
export function remember(history: readonly string[], line: string, cap = HISTORY_CAP): string[] {
  const l = line.trim();
  if (!l) return [...history];
  return [l, ...history.filter((h) => h !== l)].slice(0, cap);
}

/**
 * Steps through history like a shell: from `index` (-1 = not browsing) go older (+1) or
 * newer (-1). Returns the new index and the line to show ('' when back past the newest).
 */
export function step(history: readonly string[], index: number, dir: 1 | -1): { index: number; line: string } {
  const next = Math.max(-1, Math.min(history.length - 1, index + dir));
  return { index: next, line: next < 0 ? '' : history[next]! };
}

/** Parses stored history, dropping anything that isn't a string. */
export function parseHistory(raw: string | null): string[] {
  try {
    const v: unknown = JSON.parse(raw ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, HISTORY_CAP) : [];
  } catch {
    return [];
  }
}
