/**
 * The stage: painted sets side by side, each exactly as wide as the picture. Set 0 is the middle
 * one, player 1's exit is past the last on the right, and player 2's past the last on the left.
 */
import { wayOf, type Player } from './rules.ts';

export const WIDE = 300;
export const HALF = WIDE / 2;
/** Boards to stand on, in units from the middle of the set. Where there are none, there is a gap. */
export interface Boards {
  from: number;
  to: number;
  y: number;
}

/** Every step away from the middle. Those on the left are the same, mirrored, so it is as far for both. */
const PLANS: readonly (readonly Boards[])[] = [
  [{ from: -HALF, to: HALF, y: 0 }],
  [{ from: -HALF, to: -32, y: 0 }, { from: 16, to: 62, y: 0 }, { from: 62, to: 98, y: 14 }, { from: 98, to: HALF, y: 0 }],
  [{ from: -HALF, to: -98, y: 0 }, { from: -98, to: -56, y: 14 }, { from: -56, to: -10, y: 0 }, { from: 38, to: HALF, y: 0 }],
  [{ from: -HALF, to: -62, y: 0 }, { from: -20, to: 28, y: 0 }, { from: 68, to: HALF, y: 0 }],
];

/** In units from the middle of the set. */
export function boardsOf(set: number): readonly Boards[] {
  const plan = PLANS[Math.min(PLANS.length - 1, Math.abs(set))]!;
  return set < 0 ? plan.map(({ from, to, y }) => ({ from: -to, to: -from, y })).reverse() : plan;
}

/** Feet need this much to stand on, on either side of the middle. */
const FOOT = 3;
/** Which set a place is in. */
export const setAt = (x: number): number => Math.round(x / WIDE);

/** The height of the highest boards here that aren't above `most`, or null over a gap. */
export function floorAt(x: number, foot = FOOT, most = Infinity): number | null {
  let best: number | null = null;
  for (let set = setAt(x - foot); set <= setAt(x + foot); set++) {
    const local = x - set * WIDE;
    for (const b of boardsOf(set)) if (local > b.from - foot && local < b.to + foot && b.y <= most && (best === null || b.y > best)) best = b.y;
  }
  return best;
}

/** How far from the middle of the last set its door is. */
const DOOR = 108;
/** Getting here is winning. */
export const doorOf = (p: Player, last: number): number => wayOf(p) * (last * WIDE + DOOR);

/** Under the stage lie mattresses. */
export const CELLAR = -34;
