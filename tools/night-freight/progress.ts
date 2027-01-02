/** What is kept between visits. Pure. */
import { isLevel, LEVEL_IDS, type LevelId } from './rules.ts';
import { STAGES } from './stages.ts';

export interface Kept {
  level: LevelId;
  /** How many stages can be started from, and the best score from the first one, on each timetable. */
  open: Record<LevelId, number>;
  best: Record<LevelId, number>;
  /** How far the engine goes for how far the finger goes. 1 is the same. */
  reach: number;
}
export const KEPT_KEY = 'plokmin:night-freight';
export const [LEAST, MOST] = [0.6, 2.4];

const each = <T>(value: T) => Object.fromEntries(LEVEL_IDS.map((id) => [id, value])) as Record<LevelId, T>;
export const fresh = (): Kept => ({ level: 'mail', open: each(1), best: each(0), reach: 1 });

const whole = (v: unknown, most: number): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? Math.min(most, v) : null);

/** Whatever was stored, made to fit. */
export function read(text: string | null): Kept {
  const kept = fresh();
  try {
    const old = JSON.parse(text ?? 'null') as Partial<Kept> | null;
    if (!old || typeof old !== 'object') return kept;
    if (isLevel(old.level)) kept.level = old.level;
    if (typeof old.reach === 'number' && old.reach >= LEAST && old.reach <= MOST) kept.reach = old.reach;
    for (const id of LEVEL_IDS) {
      kept.open[id] = Math.max(1, whole(old.open?.[id], STAGES.length) ?? 1);
      kept.best[id] = whole(old.best?.[id], 1e9) ?? 0;
    }
  } catch {
    // Not ours, or half of it.
  }
  return kept;
}

export const reached = (kept: Kept, level: LevelId, stage: number): Kept => ({ ...kept, open: { ...kept.open, [level]: Math.min(STAGES.length, Math.max(kept.open[level], stage + 1)) } });
export const scored = (kept: Kept, level: LevelId, score: number): Kept => ({ ...kept, best: { ...kept.best, [level]: Math.max(kept.best[level], score) } });
