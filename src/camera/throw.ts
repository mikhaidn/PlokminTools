/** One hand that throws something: how hard, and whether over the top or from the side. Pure. */
import type { Body } from './body.ts';
import { Burst } from './burst.ts';
import { Swipes, type Spot } from './swipe.ts';

export interface Throw {
  /** When the hand came through, on the clock of the pictures. */
  at: number;
  /** 0 to 1. */
  power: number;
  /** -1 for straight over the top, 0 for sidearm. */
  lift: number;
  /** Which way the hand went: -1 is to the left. */
  side: 1 | -1;
}

/** In upper bodies a second. An arm that is only put down stays under the second. */
const STARTS = 4;
const LEAST = 6;
const [NONE, FULL] = [5, 20];
/** How far a hand goes, in upper bodies. */
const FAR = 0.55;
/** Reaching back goes up, and isn't a throw. So much of the way may. */
const UP = 0.3;
/** Over the top begins above this, from between the shoulders. Lower than that it is only an arm coming down. */
const HIGH = -0.15;
/** No throw begins lower than this. When one hand is quick, the tracker often takes the one that hangs for it for a moment. */
const HANGS = -0.35;
/** A throw goes somewhere, and that mix-up goes there and back. */
const STRAIGHT = 0.8;
/** The other arm swings along, and the hand comes back. */
const REST_MS = 650;
const LOST_MS = 220;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class Arm {
  private readonly hands = new Swipes();
  private readonly bursts = [new Burst(STARTS), new Burst(STARTS)];
  private readonly last: ({ at: number; spot: Spot } | null)[] = [null, null];
  private before = -Infinity;

  /** Call this with every picture, in order. Returns a throw just after it. */
  see(body: Body | null, at: number): Throw | null {
    let thrown: Throw | null = null;
    this.hands.see(body, at).spots.forEach((spot, side) => {
      const [last, burst] = [this.last[side], this.bursts[side]!];
      if (!spot) return;
      this.last[side] = { at, spot };
      if (!last || at <= last.at || at - last.at > LOST_MS) return burst.lose();
      const dash = burst.feed({ since: last.at, at, dx: spot.x - last.spot.x, dy: spot.y - last.spot.y });
      if (!dash || dash.peak < LEAST || dash.path < FAR || dash.dy > UP * dash.path || dash.at < this.before + REST_MS) return;
      const lift = clamp((1.1 * dash.dy) / dash.path, -1, 0);
      const began = spot.y - dash.dy;
      if (Math.hypot(dash.dx, dash.dy) < STRAIGHT * dash.path || began < HANGS || (lift < -0.6 && began < HIGH)) return;
      this.before = dash.at;
      thrown = { at: dash.at, power: clamp((dash.peak - NONE) / (FULL - NONE), 0, 1), lift, side: dash.dx < 0 ? -1 : 1 };
    });
    return thrown;
  }
}
