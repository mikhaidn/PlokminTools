/** What is kept between visits: where he is on each mountain, the best climbs, and how you like to swing. Pure. */
import { newClimb, type Climb } from './climb.ts';
import type { Stuff } from './ground.ts';
import { isMountain, mountainBy, MOUNTAINS } from './mountains.ts';

export const KEPT_KEY = 'plokmin:meltdown';
/** The hammer points at your finger, or goes as far as your finger goes, or rolls as the phone is held. */
export const CONTROLS = ['point', 'drag', 'tilt'] as const;
export type Controls = (typeof CONTROLS)[number];
export const isControls = (v: unknown): v is Controls => CONTROLS.some((c) => c === v);
export interface Best {
  ticks: number;
  falls: number;
}
export interface Kept {
  /** The one he is on now. */
  mountain: string;
  /** By mountain. None is the same as one in the meadow. */
  climbs: Readonly<{ [mountain: string]: Climb }>;
  /** The quickest way to each top, and how many falls it took. */
  records: Readonly<{ [mountain: string]: Best }>;
  controls: Controls;
  sensitivity: number;
}

export const LEAST = 0.5;
export const MOST = 2;
export const fresh = (): Kept => ({ mountain: MOUNTAINS[0]!.id, climbs: {}, records: {}, controls: 'drag', sensitivity: 1 });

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
function readRecord(old: unknown): Best | null {
  const r = old as Partial<Best> | null;
  return count(r?.ticks) && count(r.falls) ? { ticks: r.ticks, falls: r.falls } : null;
}
function readAll<T>(old: unknown, one: (old: unknown) => T | null): { [mountain: string]: T } {
  const all = Object.entries((old ?? {}) as object).map(([id, v]) => [id, one(v)] as const);
  return Object.fromEntries(all.filter((e): e is [string, T] => isMountain(e[0]) && e[1] !== null));
}

/** When there was only one mountain, this is the one it was. */
const FIRST = 'peak';

/** Whatever was stored, made to fit. Anything odd in it is as if it were never there. */
export function read(text: string | null): Kept {
  const kept = fresh();
  try {
    const old = JSON.parse(text ?? 'null') as (Partial<Kept> & { climb?: unknown; record?: unknown }) | null;
    if (!old || typeof old !== 'object') return kept;
    const climbs = readAll(old.climbs, readClimb);
    const records = readAll(old.records, readRecord);
    const [climb, record] = [readClimb(old.climb), readRecord(old.record)];
    if (climb && (climb.best >= 1 || record)) {
      climbs[FIRST] ??= climb;
      kept.mountain = FIRST;
    }
    if (record) records[FIRST] ??= record;
    Object.assign(kept, { climbs, records });
    if (isMountain(old.mountain)) kept.mountain = old.mountain;
    if (isControls(old.controls)) kept.controls = old.controls;
    if (number(old.sensitivity)) kept.sensitivity = Math.min(MOST, Math.max(LEAST, old.sensitivity));
  } catch {
    // Not ours.
  }
  return kept;
}

/** Where he is on the mountain that he is on. */
export const climbOf = (k: Kept): Climb => k.climbs[k.mountain] ?? newClimb(mountainBy(k.mountain));
export const withClimb = (k: Kept, climb: Climb): Kept => ({ ...k, climbs: { ...k.climbs, [k.mountain]: climb } });

export function arrived(k: Kept, { ticks, falls }: Climb): Kept {
  const best = k.records[k.mountain];
  return !best || ticks < best.ticks ? { ...k, records: { ...k.records, [k.mountain]: { ticks, falls } } } : k;
}
