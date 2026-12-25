/**
 * What a hand does with the ball, read from the phone's movement alone, so the whole hand can stay
 * wrapped around it. Three things in a row make a throw: point at the pins and hold still, swing
 * back past the leg, swing forward. The ball leaves by itself where the arm is fastest.
 *
 * All three are needed. Lifting a phone that hangs at your side looks just like a slow throw, but
 * nobody points at the pins and then reaches behind themselves by accident. Pure.
 */
import type { MotionSample } from '../../src/motion/peak.ts';
import { headDirection, rollBetween, type Quat, type V3 } from '../../src/motion/quat.ts';
import { powerAround, swingFromSwipe, type SwipePoint } from '../../src/motion/swing.ts';
import { alike, middle, type Take } from '../../src/motion/takes.ts';

export interface Throw {
  /** 0 to 1. */
  power: number;
  /** -1 (left gutter) to 1. */
  aim: number;
  /** -1 (hooks left) to 1. */
  hook: number;
}

export type HandEvent =
  /** Held still on the pins for long enough: ready to swing. */
  | { k: 'set'; t: number }
  /** The arm is going down with the ball, on this line. */
  | { k: 'grip'; t: number; aim: number }
  /** Back to pointing, or gave up. The ball stays in the hand. */
  | { k: 'drop'; t: number }
  | ({ k: 'bowl'; t: number; arm: Arm } & Throw);

/** How one person bowls. Speeds are the arm's as it comes forward, in degrees per second; angles are in degrees. */
export interface HandFeel {
  /** The slowest throw, and the speeds that give no power and full power. */
  slow: number;
  none: number;
  full: number;
  /** How far behind straight down counts as swinging back, as a sine. */
  behind: number;
  /** How far across the body a plain throw goes, and how far the wrist turns in one. */
  aside: number;
  roll: number;
  /** Turning the wrist this much more or less is still not meant as hook. */
  free: number;
}

/** For somebody who hasn't been measured. Estimates, until real arms have tried them. */
export const STANDARD_HAND: HandFeel = { slow: 130, none: 130, full: 600, behind: -0.2, aside: 0, roll: 0, free: 20 };

/** A throw as it was made, before deciding what it means. */
export interface Arm {
  speed: number;
  /** The furthest back it went, as a sine: negative is behind. */
  back: number;
  aside: number;
  roll: number;
}

/** Pointing is slower than this, for this long. */
const STILL = 70;
const STILL_MS = 350;
/** Sines of how far the phone points down: above the first it points at something, below the second the arm is on its way. */
const POINTING = -0.45;
const LOWERED = -0.7;
/** How far in front of straight down counts as coming forward. */
const AHEAD = 0.15;
/** From the back of the swing to the throw, and from picking up the ball to giving up. */
const FORWARD_MS = 1200;
const PATIENCE_MS = 6000;
/** The peak has passed once the speed is down to this share of it, or this long after. */
const FALL = 0.8;
const SETTLE_MS = 90;
/** The wrist and the line of the swing are read over this long before the ball leaves. */
const FINISH_MS = 160;
/** Speed is measured across this much time, since a phone reports its attitude unevenly. */
const SPAN_MS = 45;

/** Degrees to the side that aim at the gutter. */
const AIM_FULL = 22;
/** Nobody swings dead straight. Past the first figure it pulls the ball; at the second, by DRIFT. */
const ASIDE_FREE = 12;
const ASIDE_FULL = 45;
const DRIFT = 0.45;
/** Degrees of wrist from no hook to all of it. */
const ROLL_SPAN = 60;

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

interface Sample {
  t: number;
  q: Quat;
  head: V3;
}

export class Hand {
  private samples: Sample[] = [];
  private aim = 0;
  /** Holding still on the pins since, if so. */
  private stillSince: number | null = null;
  /** `set` once they have pointed; `held` from the arm going down. */
  private phase: 'loose' | 'set' | 'held' = 'loose';
  private heldAt = 0;
  /** The last moment the arm was behind, and the fastest it has come forward since. */
  private behindAt = -Infinity;
  private best = { speed: 0, t: 0 };
  private back = 0;
  private readonly feel: HandFeel;

  constructor(feel: HandFeel = STANDARD_HAND) {
    this.feel = feel;
  }

  /** Feed every reading in time order. */
  feed({ t, q }: MotionSample): HandEvent | null {
    const s: Sample = { t, q, head: headDirection(q) };
    this.samples.push(s);
    while (this.samples[0]!.t < t - SETTLE_MS - FINISH_MS - 2 * SPAN_MS) this.samples.shift();
    const from = this.samples.findLast((p) => p.t <= t - SPAN_MS);
    if (!from) return null;
    // The axis of an underarm swing points right as it comes forward, and left as it goes back.
    const axis = cross(from.head, s.head);
    const speed = (Math.asin(Math.min(1, Math.hypot(...axis))) * deg * 1000) / (t - from.t);

    const aim = aimOf(q);
    const still = aim !== null && s.head[2] > POINTING && speed < STILL;
    this.stillSince = still ? (this.stillSince ?? t) : null;
    const pointed = this.stillSince !== null && t - this.stillSince >= STILL_MS;
    if (still && this.phase !== 'held') this.aim = aim;

    if (this.phase === 'loose') {
      if (!pointed) return null;
      this.phase = 'set';
      return { k: 'set', t };
    }
    if (this.phase === 'set') {
      if (s.head[2] > LOWERED) return null;
      this.phase = 'held';
      this.heldAt = t;
      this.behindAt = -Infinity;
      this.back = 0;
      this.best = { speed: 0, t: 0 };
      return { k: 'grip', t, aim: this.aim };
    }

    if (pointed || t - this.heldAt > PATIENCE_MS) {
      this.phase = 'loose';
      return { k: 'drop', t };
    }
    this.back = Math.min(this.back, s.head[1]);
    if (s.head[1] < this.feel.behind) {
      this.behindAt = t;
      if (axis[0] <= 0) this.best = { speed: 0, t: 0 };
    }
    if (t - this.behindAt > FORWARD_MS) return null;
    if (axis[0] > 0 && speed > this.best.speed) this.best = { speed, t };
    const { best } = this;
    if (best.speed < this.feel.slow || s.head[1] < AHEAD || (speed > best.speed * FALL && t - best.t < SETTLE_MS)) return null;
    this.phase = 'loose';
    this.stillSince = null;
    return { k: 'bowl', t: best.t, ...this.thrown() };
  }

  private thrown(): Throw & { arm: Arm } {
    const { best, feel } = this;
    const finish = this.samples.filter((s) => s.t >= best.t - FINISH_MS);
    let [ax, ay, roll] = [0, 0, 0];
    for (let i = 1; i < finish.length; i++) {
      const [a, b] = [finish[i - 1]!, finish[i]!];
      const axis = cross(a.head, b.head);
      if (axis[0] > 0) [ax, ay] = [ax + axis[0], ay + axis[1]];
      roll += rollBetween(a.q, b.q);
    }
    const aside = Math.atan2(-ay, ax) * deg;
    return {
      power: clamp((best.speed - feel.none) / (feel.full - feel.none), 0),
      aim: clamp(this.aim + DRIFT * past(aside - feel.aside, ASIDE_FREE, ASIDE_FULL)),
      hook: past(roll - feel.roll, feel.free, feel.free + ROLL_SPAN),
      arm: { speed: best.speed, back: this.back, aside, roll },
    };
  }
}

/** Takes nearly anything for a throw, as long as it goes back and comes forward. */
const EASY: HandFeel = { ...STANDARD_HAND, slow: 60, behind: -0.06 };

/** Learns how somebody bowls from a few normal throws. `good` are the takes that were throws. */
export function fitHand(takes: readonly Take[]): { good: number; feel: HandFeel | null; hint?: string } {
  const arms = takes.map((take) => {
    const hand = new Hand(EASY);
    let lowered = false;
    for (const s of take) {
      const e = hand.feed(s);
      if (e?.k === 'bowl') return e.arm;
      lowered ||= e?.k === 'grip';
    }
    return lowered ? 'unfinished' : null;
  });
  const good = alike(arms.filter((a) => typeof a === 'object' && a !== null), (a) => a.speed);
  const last = arms.at(-1);
  const hint = last === 'unfinished' ? 'Swing back past your leg, then forward' : last === null ? 'Hold still on the screen first, then swing' : undefined;
  if (!good.length) return { good: 0, feel: null, hint };
  const normal = middle(good.map((a) => a.speed));
  const roll = middle(good.map((a) => a.roll));
  const wobble = Math.max(...good.map((a) => Math.abs(a.roll - roll)));
  return {
    good: good.length,
    hint,
    feel: {
      ...powerAround(normal),
      slow: Math.min(STANDARD_HAND.slow, normal * 0.5),
      behind: Math.min(EASY.behind, Math.max(STANDARD_HAND.behind, middle(good.map((a) => a.back)) / 2)),
      aside: middle(good.map((a) => a.aside)),
      roll,
      free: Math.min(50, Math.max(STANDARD_HAND.free, wobble * 1.3)),
    },
  };
}

/** Where a finger moving up the glass is aiming, or null while it hasn't gone up far enough to say. */
export function aimFromSwipe(points: readonly SwipePoint[], size: number): number | null {
  const [a, b] = [points[0]!, points.at(-1)!];
  const up = a.y - b.y;
  return up < size * 0.05 ? null : clamp((Math.atan2(b.x - a.x, up) * deg) / 30);
}

/** An upward flick on the glass. `size` is the pad's shorter side in px. */
export function throwFromSwipe(points: readonly SwipePoint[], size: number): Throw | null {
  const swing = swingFromSwipe(points, size);
  const aim = swing && swing.lift > 0 ? aimFromSwipe(points, size) : null;
  return aim === null ? null : { power: swing!.power, aim, hook: swing!.curve };
}
