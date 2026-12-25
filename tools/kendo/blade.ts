/**
 * What a sword is doing, from where its tip points. The tip is all that matters: a bamboo
 * sword is round, so rolling it changes nothing. Directions are the holder's own: x right,
 * y towards the opponent, z up.
 */
import { PeakFinder, type Burst, type MotionSample } from '../../src/motion/peak.ts';
import { headDirection, type V3 } from '../../src/motion/quat.ts';
import { swingFromSwipe, type SwipePoint } from '../../src/motion/swing.ts';

/** The way the blade travels, as the one cutting sees it. */
export type Cut = 'down' | 'left' | 'right';
/** What the blade covers, as the one holding it sees it. */
export type Guard = 'head' | 'left' | 'right';

export const CUTS: readonly Cut[] = ['down', 'left', 'right'];
export const GUARDS: readonly Guard[] = ['head', 'left', 'right'];

/** Two people facing each other: a blade travelling to my left comes at your left. */
export const blocks = (guard: Guard | null, cut: Cut): boolean => guard === (cut === 'down' ? 'head' : cut);
export const guardAgainst = (cut: Cut): Guard => (cut === 'down' ? 'head' : cut);

// ---------- Cuts ----------

export interface CutMade {
  /** Time of peak speed (ms). */
  t: number;
  cut: Cut;
  /** 0 to 1. */
  power: number;
}

/** Degrees per second. Moving between guards should stay under PEAK. Estimates, like the racket's. */
const START = 260;
const PEAK = 520;
const FULL = 1800;
/** Ignore the follow-through and the way back. */
const REST_MS = 350;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** A cut starts wound up on one side and ends towards the opponent. Raising the sword or changing guard doesn't. */
export function cutFrom(burst: Pick<Burst, 'path'>): Cut | null {
  const tips = burst.path.map(headDirection);
  const [x, y, z] = tips.at(-1)!;
  if (y < 0.35) return null;
  const top = Math.max(...tips.map((t) => t[2]));
  const rightmost = Math.max(...tips.map((t) => t[0]));
  const leftmost = Math.min(...tips.map((t) => t[0]));
  const best = [
    { cut: 'down' as const, travel: top - z, wound: top },
    { cut: 'left' as const, travel: rightmost - x, wound: rightmost },
    { cut: 'right' as const, travel: x - leftmost, wound: -leftmost },
  ].reduce((a, b) => (b.travel > a.travel ? b : a));
  return best.travel > 0.25 && best.wound > 0.3 ? best.cut : null;
}

export class CutDetector {
  private readonly bursts = new PeakFinder(START, PEAK);

  feed(s: MotionSample): CutMade | null {
    const burst = this.bursts.feed(s);
    const cut = burst && cutFrom(burst);
    if (!cut) return null;
    this.bursts.rest(burst.t + REST_MS);
    return { t: burst.t, cut, power: clamp((burst.rate - PEAK) / (FULL - PEAK), 0, 1) };
  }
}

/** A flick on the glass travels the way the blade does. Upward flicks are nothing. */
export function cutFromSwipe(points: readonly SwipePoint[], size: number): CutMade | null {
  const swing = swingFromSwipe(points, size);
  if (!swing) return null;
  const dx = points.at(-1)!.x - points[0]!.x;
  const dy = points.at(-1)!.y - points[0]!.y;
  if (Math.abs(dx) <= Math.abs(dy) && dy < 0) return null;
  return { t: swing.t, power: swing.power, cut: Math.abs(dy) > Math.abs(dx) ? 'down' : dx < 0 ? 'left' : 'right' };
}

// ---------- Guards ----------

/** Degrees the sword must lean from upright before it covers a side. */
const LEAN = 10;
/** Above this it stands beside you; below, it lies across, over your head. */
const LEVEL = 0.45;

/**
 * Sword level across you covers the head; upright and leaning covers the side it leans to.
 * Pointing at the opponent, or back over your shoulder, covers nothing. `held` is the guard
 * already up, which takes a little more to lose than it took to find.
 */
export function guardOf([x, y, z]: V3, held: Guard | null = null): Guard | null {
  const slack = held ? 1 : 0;
  if (y > 0.62 + slack * 0.12 || y < -0.45 - slack * 0.1) return null;
  const level = LEVEL + (held === 'head' ? 0.08 : held ? -0.08 : 0);
  if (Math.abs(z) < level) return Math.abs(x) > 0.55 - slack * 0.1 ? 'head' : null;
  if (z < 0) return null;
  const lean = (Math.atan2(x, z) * 180) / Math.PI;
  const enough = (side: Guard) => LEAN - (held === side ? 4 : 0);
  return lean > enough('right') ? 'right' : lean < -enough('left') ? 'left' : null;
}

/** A guard must be held this long to count, so a cut passing through one doesn't. */
const HOLD_MS = 50;

export class GuardWatch {
  guard: Guard | null = null;
  private candidate: Guard | null = null;
  private since = 0;

  /** Returns the time the new guard was taken up, once it has been held; null when nothing changed. */
  update(tip: V3, now: number): number | null {
    const seen = guardOf(tip, this.guard);
    if (seen !== this.candidate) {
      this.candidate = seen;
      this.since = now;
    }
    if (seen === this.guard || now - this.since < HOLD_MS) return null;
    this.guard = seen;
    return this.since;
  }
}

// ---------- What the phone says ----------

export type Move = { k: 'cut'; cut: Cut } | { k: 'guard'; guard: Guard | null };

export const cutName = (cut: Cut) => `cut-${cut}`;
export const guardName = (guard: Guard | null) => `guard-${guard ?? 'none'}`;

export function readMove(name: string): Move | null {
  const cut = CUTS.find((c) => cutName(c) === name);
  if (cut) return { k: 'cut', cut };
  const guard = GUARDS.find((g) => guardName(g) === name);
  return guard || name === guardName(null) ? { k: 'guard', guard: guard ?? null } : null;
}
