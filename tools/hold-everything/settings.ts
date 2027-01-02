/** What this browser remembers: how it feels, and what was chosen last. */
import { feelText, readFeel, type Feel } from './feel.ts';
import { JOBS, type JobId } from './jobs.ts';
import { CARTON, JOBS_A_DAY } from './shift.ts';

const KEY = 'plokmin:hold-everything';
export const MOST_PEOPLE = 4;
export const LEVELS = [1, 2, 3, 4, 5, 6] as const;

export interface Kept {
  feel: string;
  people: number;
  job: JobId;
  level: number;
  /** The most jobs anybody got done here, and with how many eggs left. */
  best: { jobs: number; eggs: number } | null;
  /** The jobs they had lately, the last one last. */
  seen: JobId[];
}

/** Takes whatever was kept, in whatever state. */
export function readKept(text: string | null): Kept {
  let k: Partial<Kept> = {};
  try {
    k = (JSON.parse(text ?? '{}') ?? {}) as Partial<Kept>;
  } catch {
    // Somebody else's, or half of it.
  }
  const count = (v: unknown, least: number, most: number, usual: number) => (Number.isInteger(v) && (v as number) >= least && (v as number) <= most ? (v as number) : usual);
  const best = k.best ? { jobs: count(k.best.jobs, 0, JOBS_A_DAY, -1), eggs: count(k.best.eggs, 0, CARTON, -1) } : null;
  return {
    feel: typeof k.feel === 'string' ? k.feel : '',
    people: count(k.people, 1, MOST_PEOPLE, 1),
    job: JOBS.find((j) => j === k.job) ?? 'bridge',
    level: count(k.level, 1, 6, 2),
    best: best && best.jobs >= 0 && best.eggs >= 0 ? best : null,
    seen: Array.isArray(k.seen) ? JOBS.filter((j) => k.seen!.includes(j)).sort((a, b) => k.seen!.lastIndexOf(a) - k.seen!.lastIndexOf(b)) : [],
  };
}
/** A page in a frame may not be allowed to keep anything. Then it forgets. */
export function load(): Kept {
  try {
    return readKept(localStorage.getItem(KEY));
  } catch {
    return readKept(null);
  }
}
export function keep(kept: Kept): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // It still goes for as long as the page is open.
  }
}
export const withSeen = (kept: Kept, job: JobId): Kept => ({ ...kept, seen: [...kept.seen.filter((j) => j !== job), job] });
export const feelOf = (kept: Kept): Feel => readFeel(kept.feel);
export const withFeel = (kept: Kept, feel: Feel): Kept => ({ ...kept, feel: feelText(feel) });
