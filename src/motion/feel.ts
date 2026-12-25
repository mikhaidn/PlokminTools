/**
 * What a game knows about how one person moves: plain numbers, kept in this browser by kind of
 * movement ("racket", "ball"), so they carry over from the lobby to a game's own page and back.
 */
const KEY = 'plokmin:feel';

function all(): Record<string, unknown> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return typeof stored === 'object' && stored !== null ? { ...stored } : {};
  } catch {
    return {}; // damaged, so everybody swings like the standard player again
  }
}

/** `standard` says which numbers there have to be. Null when this person hasn't been measured, or was by an older version. */
export function readFeel<F extends object>(kind: string, standard: F): F | null {
  const found = all()[kind] as Record<string, unknown> | null | undefined;
  const keys = Object.keys(standard);
  if (!found || !keys.every((k) => Number.isFinite(found[k]))) return null;
  return Object.fromEntries(keys.map((k) => [k, found[k]])) as F;
}

/** Null goes back to the standard. */
export function saveFeel(kind: string, feel: object | null): void {
  const { [kind]: _, ...rest } = all();
  localStorage.setItem(KEY, JSON.stringify(feel ? { ...rest, [kind]: feel } : rest));
}
