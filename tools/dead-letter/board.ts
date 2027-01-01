/**
 * The spirit board and what slides over it. Every finger pulls the planchette towards itself, and it
 * goes where the sum of them sends it. Pure. The board is a circle of letters with a radius of 1
 * around 0, 0, the same on the big screen and on every phone, with y down.
 */
export interface Spot {
  x: number;
  y: number;
}
/** Where a finger is on the board, or null while it is off the planchette. */
export type Finger = Spot | null;

export interface Glide {
  at: Spot;
  v: Spot;
  /** The letter it is resting on, by its place on the board, and for how long. */
  over: number | null;
  rest: number;
}

/** Everything that decides how it feels, for the sliders. Lengths are in board radiuses, times in seconds. */
export const FEEL = {
  /** A finger this close to the middle of the planchette only rides along. */
  ride: 0.1,
  /** From here on, pulling further pulls no harder. */
  reach: 0.55,
  /** How fast it goes when everybody pulls the same way. */
  speed: 1.15,
  /** How long it takes to get going, and to stop. */
  weight: 0.28,
  /** How close it has to be to a letter to rest on it. */
  grab: 0.24,
  /** How long it has to rest there. */
  rest: 1,
  /** How much harder a fake pulls than everybody else. At 1 they have to be clever instead. */
  grip: 1,
};
export type Feel = typeof FEEL;

export const START: Glide = { at: { x: 0, y: 0 }, v: { x: 0, y: 0 }, over: null, rest: 0 };
/** It can slide a little past the letters, and no further. */
const EDGE = 1.08;

export const length = (a: Spot): number => Math.hypot(a.x, a.y);
export const between = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Where letter `i` of `count` is. The first is at the top, and they go round like a clock. */
export function letterSpot(i: number, count: number): Spot {
  const turn = (i / count) * Math.PI * 2;
  return { x: Math.sin(turn), y: -Math.cos(turn) };
}

/** What one finger does to a planchette at `at`: which way, and how hard from 0 to 1. */
export function pull(finger: Finger, at: Spot, feel: Feel = FEEL): Spot {
  if (!finger) return { x: 0, y: 0 };
  const far = between(finger, at);
  if (far <= feel.ride) return { x: 0, y: 0 };
  const hard = Math.min(1, (far - feel.ride) / (feel.reach - feel.ride));
  return { x: ((finger.x - at.x) / far) * hard, y: ((finger.y - at.y) / far) * hard };
}

/** How hard the fingers are working against each other, from 0 to 1. It shows on the big screen, but not who it is. */
export function strain(fingers: readonly Finger[], at: Spot, feel: Feel = FEEL): number {
  const pulls = fingers.map((f) => pull(f, at, feel));
  const all = pulls.reduce((sum, p) => sum + length(p), 0);
  return all ? (all - length({ x: pulls.reduce((s, p) => s + p.x, 0), y: pulls.reduce((s, p) => s + p.y, 0) })) / fingers.length : 0;
}

/** The letter nearest to it, by direction. */
export function nearest(at: Spot, count: number): number {
  const turn = Math.atan2(at.x, -at.y) / (Math.PI * 2);
  return ((Math.round(turn * count) % count) + count) % count;
}

/**
 * One step of `dt` seconds. `fingers` has one for everybody in the circle: whoever lets go makes it
 * colder for all, so the others can't simply do without them. `grips` says who is stronger than
 * they look: 1 for everybody it leaves out.
 */
export function glide(g: Glide, fingers: readonly Finger[], count: number, dt: number, feel: Feel = FEEL, grips: readonly number[] = []): Glide {
  const on = fingers.filter((f) => f).length / fingers.length;
  const pulls = fingers.map((f, i) => {
    const p = pull(f, g.at, feel);
    return { x: p.x * (grips[i] ?? 1), y: p.y * (grips[i] ?? 1) };
  });
  const scale = (feel.speed * on) / fingers.length;
  const want = { x: pulls.reduce((s, p) => s + p.x, 0) * scale, y: pulls.reduce((s, p) => s + p.y, 0) * scale };
  const ease = 1 - Math.exp(-dt / feel.weight);
  const v = { x: g.v.x + (want.x - g.v.x) * ease, y: g.v.y + (want.y - g.v.y) * ease };
  let at = { x: g.at.x + v.x * dt, y: g.at.y + v.y * dt };
  const out = length(at);
  if (out > EDGE) at = { x: (at.x / out) * EDGE, y: (at.y / out) * EDGE };
  const near = nearest(at, count);
  const over = between(at, letterSpot(near, count)) < feel.grab ? near : null;
  return { at, v, over, rest: over === null ? 0 : over === g.over ? g.rest + dt : dt };
}
