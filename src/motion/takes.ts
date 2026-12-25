/** Cuts a stream of motion into separate movements, each from just before it began until the hand was quiet again. */
import type { MotionSample } from './peak.ts';

export type Take = readonly MotionSample[];

/** Degrees per second. Anything quicker is a movement; it has ended once it stays below the second for a while. A game with gentler movements has its own. */
const MOVING = 150;
const QUIET = 80;
const QUIET_MS = 600;
/** How much of the stillness before it to keep: enough to see where the hand was pointing. */
const BEFORE_MS = 700;
const LONGEST_MS = 6000;

export class TakeFinder {
  private samples: MotionSample[] = [];
  private movedAt: number | null = null;
  private readonly moving: number;
  private readonly quiet: number;

  constructor(moving = MOVING, quiet = QUIET) {
    this.moving = moving;
    this.quiet = quiet;
  }

  /** Feed every reading in time order; returns a movement once it is over. */
  feed(s: MotionSample): Take | null {
    this.samples.push(s);
    if (this.movedAt === null) {
      while (this.samples[0]!.t < s.t - BEFORE_MS) this.samples.shift();
      if (s.rate >= this.moving) this.movedAt = s.t;
      return null;
    }
    if (s.rate >= this.quiet) this.movedAt = s.t;
    if (s.t - this.movedAt < QUIET_MS && s.t - this.samples[0]!.t < LONGEST_MS) return null;
    const take = this.samples;
    this.samples = take.filter((p) => p.t >= s.t - BEFORE_MS);
    this.movedAt = null;
    return take;
  }
}

/** The fastest a movement got, in degrees per second. */
export const topRate = (take: Take): number => take.reduce((top, s) => Math.max(top, s.rate), 0);

/** The fastest it went before that and then slowed down again, such as a racket being taken back. 0 if it didn't. */
export function rateBefore(take: Take): number {
  const top = take.findIndex((s) => s.rate === topRate(take));
  let slowest = Infinity;
  let before = 0;
  for (let i = top; i >= 0; i--) {
    const { rate } = take[i]!;
    slowest = Math.min(slowest, rate);
    if (slowest < rate * 0.6) before = Math.max(before, rate);
  }
  return before;
}

export function middle(values: readonly number[]): number {
  const v = [...values].sort((a, b) => a - b);
  const half = v.length >> 1;
  return v.length % 2 ? v[half]! : ((v[half - 1] ?? 0) + (v[half] ?? 0)) / 2;
}

/** Movements much gentler than the rest were something else, such as getting into position. */
export function alike<T>(takes: readonly T[], speed: (take: T) => number): T[] {
  const top = Math.max(0, ...takes.map(speed));
  return takes.filter((t) => speed(t) >= top * 0.55);
}
