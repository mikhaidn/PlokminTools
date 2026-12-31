/** What is kept between visits: how far up, how fast, and how few accidents it took. Pure. */
export interface Progress {
  /** How many floors are open, from the first. */
  open: number;
  /** The quickest try up each floor, in ticks. */
  best: (number | null)[];
  /** The whole tower in one go: accidents, and ticks. */
  tower: { falls: number; ticks: number } | null;
}
export const fresh = (floors: number): Progress => ({ open: 1, best: Array.from({ length: floors }, () => null), tower: null });

const count = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/** Whatever was stored, made to fit. Anything odd in it is as if it were never there. */
export function read(text: string | null, floors: number): Progress {
  const p = fresh(floors);
  try {
    const old = JSON.parse(text ?? 'null') as Partial<Progress> | null;
    if (!old || typeof old !== 'object') return p;
    if (count(old.open)) p.open = Math.min(floors, Math.max(1, old.open));
    if (Array.isArray(old.best)) p.best = p.best.map((_, i) => (count(old.best![i]) ? old.best![i]! : null));
    if (old.tower && count(old.tower.falls) && count(old.tower.ticks)) p.tower = { falls: old.tower.falls, ticks: old.tower.ticks };
  } catch {
    // Not ours, or half of it.
  }
  return p;
}

/** `ticks` is the try that made it. */
export function climbed(p: Progress, floor: number, ticks: number): Progress {
  const best = p.best.map((b, i) => (i === floor && (b === null || ticks < b) ? ticks : b));
  return { ...p, best, open: Math.min(p.best.length, Math.max(p.open, floor + 2)) };
}
/** Fewer accidents is better, and then quicker is. */
export function toppedOut(p: Progress, falls: number, ticks: number): Progress {
  const better = !p.tower || falls < p.tower.falls || (falls === p.tower.falls && ticks < p.tower.ticks);
  return better ? { ...p, tower: { falls, ticks } } : p;
}
