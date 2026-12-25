/**
 * What a hand does with the ball: hold a thumb down to grip, swing underarm, lift the thumb to
 * let go. Aim comes from where the phone points when gripped, pace from how fast the arm came
 * forward, hook from the wrist turning at the end. Pure.
 */
import type { MotionSample } from '../../src/motion/peak.ts';
import { headDirection, rollBetween, type Quat, type V3 } from '../../src/motion/quat.ts';
import { swingFromSwipe, type SwipePoint } from '../../src/motion/swing.ts';

export interface Throw {
  /** 0 to 1. */
  power: number;
  /** -1 (left gutter) to 1. */
  aim: number;
  /** -1 (hooks left) to 1. */
  hook: number;
}

/** Degrees a second the arm turns as it comes forward. Estimates, until real arms have tried them. */
const SLOW = 110;
const FULL = 600;
/** Letting go this long after the fastest moment still counts: thumbs are late. */
const LATE_MS = 450;
/** The wrist and the line of the swing are read over this long before letting go. */
const FINISH_MS = 160;
/** Speed is measured across this much time, since a phone reports its attitude unevenly. */
const SPAN_MS = 45;

/** Degrees to the side that aim at the gutter. */
const AIM_FULL = 22;
/** Nobody swings dead straight. Past the first figure it pulls the ball; at the second, by DRIFT. */
const ASIDE_FREE = 12;
const ASIDE_FULL = 45;
const DRIFT = 0.45;
const ROLL_FREE = 20;
const ROLL_FULL = 80;

const deg = 180 / Math.PI;
const clamp = (v: number, lo = -1, hi = 1) => Math.min(hi, Math.max(lo, v));
/** Nothing up to `free`, everything from `full`, keeping the sign. */
const past = (v: number, free: number, full: number) => Math.sign(v) * clamp((Math.abs(v) - free) / (full - free), 0);
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Where a phone pointing this way aims, or null when it hangs down or points up and says nothing. */
export function aimOf(q: Quat): number | null {
  const [x, y] = headDirection(q);
  if (Math.hypot(x, y) < 0.6 || y < 0) return null;
  return clamp((Math.atan2(x, y) * deg) / AIM_FULL);
}

export class Hand {
  private samples: { t: number; q: Quat; head: V3 }[] = [];
  /** The line chosen: follows the phone until the ball is gripped. */
  aim = 0;
  private since: number | null = null;

  /** Feed every reading in time order. */
  feed({ t, q }: MotionSample): void {
    this.samples.push({ t, q, head: headDirection(q) });
    while (this.samples[0]!.t < t - LATE_MS - FINISH_MS - SPAN_MS) this.samples.shift();
    if (this.since === null) this.aim = aimOf(q) ?? this.aim;
  }

  grip(t: number): void {
    this.since = t;
  }

  /** Lets go at `t`. Null when the arm wasn't coming forward. */
  release(t: number): Throw | null {
    const since = this.since;
    this.since = null;
    if (since === null) return null;
    const path = this.samples.filter((s) => s.t >= since && s.t <= t + SPAN_MS);
    let best = { speed: 0, t: 0 };
    let j = 0;
    path.forEach((s, i) => {
      while (j < i && path[j + 1]!.t <= s.t - SPAN_MS) j++;
      const from = path[j]!;
      if (s.t - from.t < SPAN_MS || t - s.t > LATE_MS) return;
      // The axis of an underarm swing points right as it comes forward, and left as it goes back.
      const axis = cross(from.head, s.head);
      const speed = (Math.asin(Math.min(1, Math.hypot(...axis))) * deg * 1000) / (s.t - from.t);
      if (axis[0] > 0 && speed > best.speed) best = { speed, t: s.t };
    });
    if (best.speed < SLOW) return null;

    // From the fastest moment or a little before it, until the thumb came up.
    const finish = path.filter((s) => s.t >= Math.min(best.t, t) - FINISH_MS);
    let [ax, ay, roll] = [0, 0, 0];
    for (let i = 1; i < finish.length; i++) {
      const [a, b] = [finish[i - 1]!, finish[i]!];
      const axis = cross(a.head, b.head);
      if (axis[0] > 0) [ax, ay] = [ax + axis[0], ay + axis[1]];
      roll += rollBetween(a.q, b.q);
    }
    const aside = Math.atan2(-ay, ax) * deg;
    return {
      power: clamp((best.speed - SLOW) / (FULL - SLOW), 0),
      aim: clamp(this.aim + DRIFT * past(aside, ASIDE_FREE, ASIDE_FULL)),
      hook: past(roll, ROLL_FREE, ROLL_FULL),
    };
  }
}

/** An upward flick on the glass, for phones without motion sensors. `size` is the pad's shorter side in px. */
export function throwFromSwipe(points: readonly SwipePoint[], size: number): Throw | null {
  const swing = swingFromSwipe(points, size);
  if (!swing || swing.lift <= 0) return null;
  const [a, b] = [points[0]!, points.at(-1)!];
  return { power: swing.power, aim: clamp((Math.atan2(b.x - a.x, a.y - b.y) * deg) / 30), hook: swing.curve };
}
