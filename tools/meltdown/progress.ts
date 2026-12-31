/** What is kept between visits: where he is on the mountain, the best climb, and how you like to swing. Pure. */
import { newClimb, type Climb } from './climb.ts';
import type { Stuff } from './ground.ts';

export type Controls = 'drag' | 'tilt';
export interface Kept {
  climb: Climb;
  /** The quickest way to the top, in ticks, and how many falls it took. */
  record: { ticks: number; falls: number } | null;
  controls: Controls;
  sensitivity: number;
}

export const LEAST = 0.5;
export const MOST = 2;
export const fresh = (): Kept => ({ climb: newClimb(), record: null, controls: 'drag', sensitivity: 1 });

const number = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const count = (v: unknown): v is number => number(v) && Number.isInteger(v) && v >= 0;
const STUFF: readonly unknown[] = ['turf', 'rock', 'wood', 'snow', 'ice', null] satisfies (Stuff | null)[];
const PLACES = ['x', 'y', 'vx', 'vy', 'hx', 'hy', 'hvx', 'hvy'] as const;

/** Exactly as he was, even in the middle of a fall: closing the page saves nobody. */
function readClimb(old: unknown): Climb | null {
  const c = old as Climb | null;
  const s = c?.s;
  if (!c || !s || !PLACES.every((k) => number(s[k])) || !STUFF.includes(s.hold) || !STUFF.includes(s.stand)) return null;
  if (!Array.isArray(s.pushes) || s.pushes.length % 3 !== 2 || !s.pushes.every(number)) return null;
  if (!count(c.ticks) || !count(c.falls) || !number(c.rest) || !number(c.best) || typeof c.top !== 'boolean') return null;
  return { ...c, fell: 0, s: { ...s, clang: 0, thud: 0 } };
}

/** Whatever was stored, made to fit. Anything odd in it is as if it were never there. */
export function read(text: string | null): Kept {
  const kept = fresh();
  try {
    const old = JSON.parse(text ?? 'null') as Partial<Kept> | null;
    if (!old || typeof old !== 'object') return kept;
    kept.climb = readClimb(old.climb) ?? kept.climb;
    if (old.record && count(old.record.ticks) && count(old.record.falls)) kept.record = { ticks: old.record.ticks, falls: old.record.falls };
    if (old.controls === 'tilt') kept.controls = 'tilt';
    if (number(old.sensitivity)) kept.sensitivity = Math.min(MOST, Math.max(LEAST, old.sensitivity));
  } catch {
    // Not ours.
  }
  return kept;
}

export function arrived(k: Kept, { ticks, falls }: Climb): Kept {
  return !k.record || ticks < k.record.ticks ? { ...k, record: { ticks, falls } } : k;
}
