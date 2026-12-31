/** What is kept between visits: who climbs, how far up, how fast, and how few accidents it took. Pure. */
import { FIGHTERS, isFighter, type FighterKind } from '../topping-out/rules.ts';

/** What one of them has done. They move too differently to share a clock. */
export interface Run {
  /** The quickest try up each floor, in ticks. */
  best: (number | null)[];
  /** The whole tower in one go: accidents, and ticks. */
  tower: { falls: number; ticks: number } | null;
}
export interface Progress {
  /** How many floors are open, from the first. For everybody. */
  open: number;
  who: FighterKind;
  runs: Record<FighterKind, Run>;
}
const nothing = (floors: number): Run => ({ best: Array.from({ length: floors }, () => null), tower: null });
export const fresh = (floors: number): Progress => ({ open: 1, who: 'rigger', runs: { rigger: nothing(floors), glazier: nothing(floors) } });

const count = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
/** While there was only the Rigger, there was no floor at this place, and twelve in all. */
const NEW_FLOOR = 11;

function readRun(old: Partial<Run> | null | undefined, floors: number): Run {
  const run = nothing(floors);
  if (!old || typeof old !== 'object') return run;
  if (Array.isArray(old.best)) run.best = run.best.map((_, i) => (count(old.best![i]) ? old.best![i]! : null));
  if (old.tower && count(old.tower.falls) && count(old.tower.ticks)) run.tower = { falls: old.tower.falls, ticks: old.tower.ticks };
  return run;
}

/** Whatever was stored, made to fit. Anything odd in it is as if it were never there. */
export function read(text: string | null, floors: number): Progress {
  const p = fresh(floors);
  try {
    const old = JSON.parse(text ?? 'null') as (Partial<Progress> & Partial<Run>) | null;
    if (!old || typeof old !== 'object') return p;
    if (count(old.open)) p.open = Math.min(floors, Math.max(1, old.open));
    if (isFighter(old.who)) p.who = old.who;
    if (old.runs) for (const who of FIGHTERS) p.runs[who] = readRun(old.runs[who], floors);
    else {
      const best = Array.isArray(old.best) ? [...old.best.slice(0, NEW_FLOOR), null, ...old.best.slice(NEW_FLOOR)] : [];
      p.runs.rigger = readRun({ best, tower: old.tower ?? null }, floors);
      // Nobody loses a floor they had already got to.
      if (p.open > NEW_FLOOR) p.open = Math.min(floors, p.open + 1);
    }
  } catch {
    // Not ours, or half of it.
  }
  return p;
}

const withRun = (p: Progress, who: FighterKind, run: Partial<Run>): Progress => ({ ...p, runs: { ...p.runs, [who]: { ...p.runs[who], ...run } } });

/** `ticks` is the try that made it. */
export function climbed(p: Progress, who: FighterKind, floor: number, ticks: number): Progress {
  const best = p.runs[who].best.map((b, i) => (i === floor && (b === null || ticks < b) ? ticks : b));
  return { ...withRun(p, who, { best }), open: Math.min(best.length, Math.max(p.open, floor + 2)) };
}
/** Fewer accidents is better, and then quicker is. */
export function toppedOut(p: Progress, who: FighterKind, falls: number, ticks: number): Progress {
  const { tower } = p.runs[who];
  const better = !tower || falls < tower.falls || (falls === tower.falls && ticks < tower.ticks);
  return better ? withRun(p, who, { tower: { falls, ticks } }) : p;
}
