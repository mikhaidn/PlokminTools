/** Hears nothing, but sees when two hands meet, and from claps to a beat works out how late everything is. Pure. */
import { apart, SEEN, sizeOf, type Body } from './body.ts';
import { MOST_LAG } from './lag.ts';

/** How often the beat comes, and how many times. The first ones only find the rhythm. */
export const BEAT_MS = 700;
export const BEATS = 10;
const WARM_UP = 2;
/** Fewer claps than this say too little. */
const ENOUGH = 5;
/** Half the claps have to be this close to the middle one. */
const STEADY_MS = 45;
/** Somebody can be a little early, but not this much. */
const EARLY_MS = 180;

/** In upper bodies: hands this close may be clapping, and had to be this much further apart just before. */
const TOGETHER = 0.75;
const OPENED = 0.35;
/** They count as meeting this far above their closest: the end of the movement is slow and hard to time. */
const MEET = 0.12;
/** Nobody claps twice this fast. Hands that cross would look like it. */
const APART_MS = 280;

/** One person's hands. */
export class Claps {
  private readonly past: { at: number; gap: number }[] = [];
  /** The widest since the last clap. */
  private widest = 0;
  private last = -Infinity;

  /** Gives the time of a clap once it is over, which is when the hands move apart again. */
  see(body: Body | null, at: number): number | null {
    if (!body || body.wrists.some((w) => w.seen < SEEN)) return null;
    const gap = apart(...body.wrists) / sizeOf(body);
    this.past.push({ at, gap });
    while (this.past[0]!.at < at - 1000) this.past.shift();
    this.widest = Math.max(this.widest, gap);
    const closest = this.past.reduce((a, b) => (b.gap < a.gap ? b : a));
    if (closest.gap > TOGETHER || this.widest - closest.gap < OPENED || gap - closest.gap < OPENED / 2) return null;

    const met = this.past.indexOf(closest);
    let i = met;
    while (i > 0 && this.past[i - 1]!.gap < closest.gap + MEET) i--;
    const [before, after] = [this.past[i - 1], this.past[i]!];
    this.past.splice(0, met + 1);
    this.widest = gap;
    if (!before) return null; // they were together all along
    const part = (before.gap - closest.gap - MEET) / (before.gap - after.gap);
    const clap = before.at + part * (after.at - before.at);
    if (clap - this.last < APART_MS) return null;
    return (this.last = clap);
  }
}

export interface Lateness {
  /** Claps that count so far. */
  count: number;
  /** Null until there are enough of them, close enough together. */
  lag: number | null;
}

const middle = (values: readonly number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** `beats` are when each was sounded and shown, and `claps` when somebody was seen to clap. */
export function lateness(claps: readonly number[], beats: readonly number[]): Lateness {
  const late = claps.flatMap((clap) => {
    const beat = beats.findLast((b) => b <= clap + EARLY_MS);
    if (beat === undefined || beats.indexOf(beat) < WARM_UP || clap - beat > MOST_LAG) return [];
    return [clap - beat];
  });
  if (late.length < ENOUGH) return { count: late.length, lag: null };
  const typical = middle(late);
  const steady = middle(late.map((l) => Math.abs(l - typical))) <= STEADY_MS;
  return { count: late.length, lag: steady ? Math.max(0, Math.round(typical)) : null };
}
