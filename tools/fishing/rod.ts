/**
 * What a hand does with the rod. To cast: hold a thumb on the phone, tip it back, flick it
 * forward and lift the thumb. The line goes where the rod points and as far as the flick was
 * fast. Then the phone is a rod to lean and to pull up with, and its reel is wound by going
 * round and round with a finger. Pure.
 */
import type { MotionSample } from '../../src/motion/peak.ts';
import { headDirection, type Quat, type V3 } from '../../src/motion/quat.ts';
import { powerAround, swingFromSwipe, type SwipePoint } from '../../src/motion/swing.ts';
import { alike, middle, type Take } from '../../src/motion/takes.ts';

export interface Cast {
  /** 0 to 1. */
  power: number;
  /** -1 (left) to 1. */
  aim: number;
}

/** How one person casts. Speeds are how fast the rod tips forward, in degrees per second. */
export interface RodFeel {
  /** The gentlest flick that casts, and the ones that go nowhere and all the way. */
  slow: number;
  none: number;
  full: number;
  /** Degrees it has to tip forward in the flick. */
  sweep: number;
}
/** For somebody who hasn't been measured. Estimates, until real hands have tried them. */
export const STANDARD_ROD: RodFeel = { slow: 170, none: 170, full: 850, sweep: 22 };

/** Degrees to the side that aim all the way there. */
const AIM_FULL = 32;
/** A thumb may lift this long after the fastest moment, or this long before it. */
const LATE_MS = 650;
const EARLY_MS = 220;
/** Speed is measured across this much time, since a phone reports its attitude unevenly. */
const SPAN_MS = 45;
/** Tipping back this fast starts a new flick. */
const BACK = 90;

const deg = 180 / Math.PI;
const clamp = (v: number, lo = -1, hi = 1) => Math.min(hi, Math.max(lo, v));

/** Where a rod pointing this way aims, or null when it is upright or tipped back and says nothing. */
export function aimOf(q: Quat): number | null {
  const [x, y] = headDirection(q);
  if (y < 0.25) return null;
  return clamp((Math.atan2(x, y) * deg) / AIM_FULL);
}

/** How far the rod is tipped up: 0 is level towards the lake, 90 upright, more is behind you. */
const pitchOf = ([, y, z]: V3): number => {
  const up = Math.atan2(z, y) * deg;
  return up < -90 ? up + 360 : up;
};

export type RodEvent =
  | ({ k: 'cast'; t: number } & Cast)
  /** The thumb was lifted without a flick. The line stays in. */
  | { k: 'drop'; t: number };

export class Rod {
  private readonly feel: RodFeel;
  private samples: { t: number; pitch: number }[] = [];
  private held = false;
  private liftedAt: number | null = null;
  /** The highest the rod has been since it last tipped back, and the fastest it has come forward from there. */
  private top = -Infinity;
  private best = { speed: 0, t: -Infinity, swept: 0 };
  private aim = 0;

  constructor(feel: RodFeel = STANDARD_ROD) {
    this.feel = feel;
  }

  /** The thumb is on. */
  hold(): void {
    this.held = true;
    this.liftedAt = null;
    this.top = -Infinity;
    this.best = { speed: 0, t: -Infinity, swept: 0 };
  }

  /** The thumb is off: the line flies now, or in a moment if the flick is only just beginning. */
  letGo(t: number): RodEvent | null {
    if (!this.held) return null;
    this.held = false;
    this.liftedAt = t;
    return this.decide(t);
  }

  /** Something took the finger away, such as a phone call. */
  cancel(): void {
    this.held = false;
    this.liftedAt = null;
  }

  /** Feed every reading in time order. */
  feed({ t, q }: MotionSample): RodEvent | null {
    const pitch = pitchOf(headDirection(q));
    this.aim = aimOf(q) ?? this.aim;
    this.samples.push({ t, pitch });
    while (this.samples[0]!.t < t - 3 * SPAN_MS) this.samples.shift();
    if (!this.held && this.liftedAt === null) return null;
    const from = this.samples.findLast((s) => s.t <= t - SPAN_MS);
    const forward = from ? ((from.pitch - pitch) * 1000) / (t - from.t) : 0;
    if (forward < -BACK && this.held) {
      this.best = { speed: 0, t: -Infinity, swept: 0 };
      this.top = pitch;
    }
    this.top = Math.max(this.top, pitch);
    const swept = this.top - pitch;
    if (forward > this.best.speed) this.best = { speed: forward, t, swept };
    else if (t - this.best.t < LATE_MS) this.best.swept = Math.max(this.best.swept, swept);
    return this.liftedAt === null ? null : this.decide(t);
  }

  private decide(t: number): RodEvent | null {
    const lifted = this.liftedAt!;
    const { speed, t: peak, swept } = this.best;
    const counts = speed >= this.feel.slow && swept >= this.feel.sweep && lifted - peak < LATE_MS;
    // Lifted on the way: the flick may still be getting faster.
    const over = t - lifted >= EARLY_MS || (counts && t - peak > SPAN_MS);
    if (!over) return null;
    this.liftedAt = null;
    if (!counts) return { k: 'drop', t };
    return { k: 'cast', t: lifted, power: clamp((speed - this.feel.none) / (this.feel.full - this.feel.none), 0), aim: this.aim };
  }
}

/** The fastest a movement tipped the rod forward, and how far it did. */
function flickIn(take: Take): { speed: number; swept: number } {
  let best = { speed: 0, swept: 0 };
  const pitches = take.map((s) => ({ t: s.t, pitch: pitchOf(headDirection(s.q)) }));
  let top = -Infinity;
  let from = 0;
  for (const { t, pitch } of pitches) {
    while (pitches[from + 1]!.t <= t - SPAN_MS) from++;
    const speed = t - pitches[from]!.t < SPAN_MS ? 0 : ((pitches[from]!.pitch - pitch) * 1000) / (t - pitches[from]!.t);
    top = speed < -BACK ? pitch : Math.max(top, pitch);
    if (speed > best.speed) best = { speed, swept: top - pitch };
    else best.swept = Math.max(best.swept, speed > 0 ? top - pitch : 0);
  }
  return best;
}

/** Learns how somebody casts from a few normal flicks. */
export function fitRod(takes: readonly Take[]): { good: number; feel: RodFeel | null; hint?: string } {
  const flicks = takes.map(flickIn);
  const real = (f: { speed: number; swept: number }) => f.speed > 80 && f.swept > 12;
  const good = alike(flicks.filter(real), (f) => f.speed);
  const hint = flicks.length && !real(flicks.at(-1)!) ? 'Tip the phone back, then flick it forward' : undefined;
  if (!good.length) return { good: 0, feel: null, hint };
  const normal = middle(good.map((f) => f.speed));
  const sweep = Math.min(STANDARD_ROD.sweep, middle(good.map((f) => f.swept)) * 0.45);
  return { good: good.length, hint, feel: { ...powerAround(normal), slow: Math.min(STANDARD_ROD.slow, normal * 0.5), sweep } };
}

/** Which way the rod leans, so that hovering near the edge doesn't flutter. */
export function leanFrom(aim: number, before: Lean): Lean {
  const to = Math.abs(aim) > (Math.sign(aim) === before ? 0.3 : 0.5) ? Math.sign(aim) : 0;
  return to as Lean;
}
export type Lean = -1 | 0 | 1;

/** Notices the rod being pulled up sharply, which sets the hook. */
export class Pull {
  private samples: { t: number; pitch: number }[] = [];
  private restUntil = -Infinity;

  feed({ t, q }: MotionSample): boolean {
    const pitch = pitchOf(headDirection(q));
    this.samples.push({ t, pitch });
    while (this.samples[0]!.t < t - 220) this.samples.shift();
    if (t < this.restUntil || pitch - Math.min(...this.samples.map((s) => s.pitch)) < 18) return false;
    this.restUntil = t + 400;
    return true;
  }
}

/** A finger going round a dial. Reports how far it has gone, whichever way it winds. */
export class Crank {
  private angle: number | null = null;
  private owed = 0;

  /** The finger's place from the middle of the dial, in dial radii. Returns the turn since the last one, in radians, clockwise. */
  move(x: number, y: number): number {
    // Too near the middle, a small slip is a big turn.
    if (Math.hypot(x, y) < 0.16) {
      this.angle = null;
      return 0;
    }
    const to = Math.atan2(y, x);
    const by = this.angle === null ? 0 : Math.atan2(Math.sin(to - this.angle), Math.cos(to - this.angle));
    this.angle = to;
    this.owed += by;
    return by;
  }

  lift(): void {
    this.angle = null;
  }

  /** Turns to report now, 0 to 1. Rocking to and fro winds nothing. */
  take(): number {
    const turns = Math.min(1, Math.abs(this.owed) / (2 * Math.PI));
    this.owed = 0;
    return turns;
  }
}

/** Where a finger moving up the glass is aiming, or null while it hasn't gone up far enough to say. */
export function aimFromSwipe(points: readonly SwipePoint[], size: number): number | null {
  const [a, b] = [points[0]!, points.at(-1)!];
  const up = a.y - b.y;
  return up < size * 0.05 ? null : clamp((Math.atan2(b.x - a.x, up) * deg) / AIM_FULL);
}

/** Pull down, then flick up; or only flick up. `size` is the pad's shorter side in px. */
export function castFromSwipe(points: readonly SwipePoint[], size: number): Cast | null {
  const lowest = points.reduce((low, p, i) => (p.y >= points[low]!.y ? i : low), 0);
  const flick = points.slice(lowest);
  const swing = swingFromSwipe(flick, size);
  const aim = swing && swing.lift > 0 ? aimFromSwipe(flick, size) : null;
  return aim === null ? null : { power: swing!.power, aim };
}
