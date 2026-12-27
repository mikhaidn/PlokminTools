/** Somebody in front of the camera, as in a mirror: left is their left hand, and the left of the screen. Pure. */
import type { Mark } from './tracker.ts';

export interface Point {
  /** In heights of the picture, so across and down are the same length. Down is up from 0 to 1. */
  x: number;
  y: number;
  /** 0 to 1. A point that can't be seen is only a guess at where it would be. */
  seen: number;
}
export type Pair = readonly [left: Point, right: Point];

export interface Body {
  head: Point;
  shoulders: Pair;
  elbows: Pair;
  wrists: Pair;
  /** The middle of the hand, a little further than the wrist. */
  hands: Pair;
  hips: Pair;
  knees: Pair;
  ankles: Pair;
}

/** What the source of the pictures says after each of them. */
export interface Sight {
  /** When the picture was taken, on the page's clock. */
  at: number;
  people: readonly Body[];
  /** How bright it is, 0 to 1. */
  light: number;
}

/** Below this a point is as good as hidden. */
export const SEEN = 0.4;
/** How far past the wrist the middle of the hand is, in forearms. */
const HAND = 0.3;

/** The tracker's numbers for the points that come in pairs, left first. */
const PAIRS = { shoulders: [11, 12], elbows: [13, 14], wrists: [15, 16], hips: [23, 24], knees: [25, 26], ankles: [27, 28] } as const;

export function bodyOf(marks: readonly Mark[], aspect: number): Body | null {
  if (marks.length < 29) return null;
  const point = (n: number): Point => ({ x: (1 - marks[n]!.x) * aspect, y: marks[n]!.y, seen: marks[n]!.visibility });
  const pair = ([l, r]: readonly [number, number]): Pair => [point(l), point(r)];
  const [elbows, wrists] = [pair(PAIRS.elbows), pair(PAIRS.wrists)];
  const hand = (side: 0 | 1): Point => {
    const [e, w] = [elbows[side], wrists[side]];
    return { x: w.x + HAND * (w.x - e.x), y: w.y + HAND * (w.y - e.y), seen: w.seen };
  };
  return { head: point(0), shoulders: pair(PAIRS.shoulders), elbows, wrists, hands: [hand(0), hand(1)], hips: pair(PAIRS.hips), knees: pair(PAIRS.knees), ankles: pair(PAIRS.ankles) };
}

export const between = (a: Pair): { x: number; y: number } => ({ x: (a[0].x + a[1].x) / 2, y: (a[0].y + a[1].y) / 2 });
export const apart = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.hypot(a.x - b.x, a.y - b.y);

/** From the shoulders to the hips: the measure for everything about this body. Shoulders are wider than they look when somebody bends, and the other way around when they turn. */
export const sizeOf = (b: Body): number => Math.max(apart(between(b.shoulders), between(b.hips)), 1.3 * apart(...b.shoulders), 0.02);
