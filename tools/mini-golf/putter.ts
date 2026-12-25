/**
 * What a phone does as a putter, read from its movement alone, so nobody ever has to let go of it.
 * Four things in a row: point at the screen and hold still, lower the phone as if the club hung
 * from it and hold still, swing back, swing through. The ball is struck where the phone comes back
 * to the place it rested, because that is where the ball is.
 *
 * Resting first is what makes a gentle putt possible: anything that starts from a standstill can
 * be read, however slow, and lowering the arm isn't mistaken for a stroke. Pure.
 */
import type { MotionSample } from '../../src/motion/peak.ts';
import { headDirection, type V3 } from '../../src/motion/quat.ts';
import type { SwipePoint } from '../../src/motion/swing.ts';
import { alike, middle, type Take } from '../../src/motion/takes.ts';
import { AIM_FULL } from './game.ts';

export type PutterEvent =
  /** Held still on the screen for long enough: the line is chosen. */
  | { k: 'set'; t: number }
  /** On its way down to the ball, with this line. */
  | { k: 'grip'; t: number; aim: number }
  /** Resting behind the ball: ready to swing. */
  | { k: 'rest'; t: number }
  /** Back to pointing. */
  | { k: 'drop'; t: number }
  /** `speed` is the phone's as it struck the ball, in degrees per second. */
  | { k: 'putt'; t: number; power: number; aim: number; speed: number };

/** How one person putts. */
export interface PutterFeel {
  /** The speed of a full putt, in degrees per second. Half the speed is half the pace. */
  full: number;
}

/** For somebody who hasn't been measured. An estimate, until real arms have tried it. */
export const STANDARD_PUTTER: PutterFeel = { full: 330 };
/** What somebody's normal putt is worth. On the flat it rolls about four metres, most of a hole. */
const NORMAL_POWER = 0.45;

/** Pointing is slower than this, for this long. */
const STILL = 70;
const STILL_MS = 350;
/** Resting at the ball is quieter than pointing. */
const RESTING = 22;
const REST_MS = 280;
/** Sines of how far the phone points down: above the first it points at something, below the second it is on its way to the ball. */
const POINTING = -0.45;
const LOWERED = -0.7;
/** Degrees the phone has to go back for a stroke. Less is a hand that isn't quite steady. */
const BACK = 7;
/** Degrees per second of the gentlest putt. A phone that comes back slower was only a practice swing. */
const SLOWEST = 24;
/** From the furthest back to the ball. */
const FORWARD_MS = 1500;
/** The strike is as fast as the fastest it went in this long before it. */
const STRIKE_MS = 60;
/** Speed is measured across this much time, since a phone reports its attitude unevenly. */
const SPAN_MS = 45;

const deg = 180 / Math.PI;
const clamp = (v: number, lo = -1, hi = 1) => Math.min(hi, Math.max(lo, v));
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const angle = (a: V3, b: V3) => Math.acos(clamp(dot(a, b))) * deg;
/** Which way `to` lies from `from`, as a direction square to it. */
function away(from: V3, to: V3): V3 {
  const along = dot(from, to);
  const d = to.map((v, i) => v - from[i]! * along) as unknown as V3;
  const n = Math.hypot(...d) || 1;
  return [d[0] / n, d[1] / n, d[2] / n];
}

/** Where a phone pointing this way aims, or null when it hangs down or points up and says nothing. */
export function aimOf([x, y]: V3): number | null {
  if (Math.hypot(x, y) < 0.6 || y < 0) return null;
  return clamp(Math.atan2(x, y) / AIM_FULL);
}

interface Sample {
  t: number;
  head: V3;
  speed: number;
}

export class Putter {
  private samples: Sample[] = [];
  private phase: 'loose' | 'set' | 'down' | 'ball' = 'loose';
  private quietSince: number | null = null;
  private pointed = 0;
  /** Chosen while it was last held still on the screen. */
  private chosen = 0;
  /** Where the phone rested, and the way and how far it has gone back from there. */
  private rest: V3 = [0, 0, -1];
  private back: { way: V3; far: number; t: number } | null = null;
  private readonly feel: PutterFeel;
  private readonly aimed: boolean;

  /** With `aimed`, it can be put down behind the ball at once, for learning how somebody putts. */
  constructor(feel: PutterFeel = STANDARD_PUTTER, aimed = false) {
    this.feel = feel;
    this.aimed = aimed;
    this.reset();
  }

  /** Somebody else's turn, or a new one: begin with aiming again. */
  reset(): void {
    this.phase = this.aimed ? 'down' : 'loose';
    this.quietSince = null;
    this.back = null;
  }

  /** The line as it is now, -1 to 1. */
  get aim(): number {
    return this.phase === 'loose' ? this.pointed : this.chosen;
  }

  /** How far it has swung back from the ball, 0 to 1. */
  get swung(): number {
    const head = this.samples.at(-1)?.head;
    return this.phase === 'ball' && this.back && head ? clamp(this.behind(head) / 60, 0) : 0;
  }

  /** Feed every reading in time order. */
  feed({ t, q }: MotionSample): PutterEvent | null {
    const head = headDirection(q);
    const from = this.samples.findLast((p) => p.t <= t - SPAN_MS);
    const speed = from ? (angle(from.head, head) * 1000) / (t - from.t) : Infinity;
    this.samples.push({ t, head, speed });
    while (this.samples[0]!.t < t - 2 * SPAN_MS - STRIKE_MS) this.samples.shift();
    if (!from) return null;

    const raw = aimOf(head);
    // Steady hands get a steady line, and quick ones a quick one.
    if (raw !== null) this.pointed += (raw - this.pointed) * clamp(speed / 90, 0.12, 1);
    const pointing = raw !== null && head[2] > POINTING;
    const resting = this.phase === 'down' || this.phase === 'ball';
    const quiet = resting && !pointing ? speed < RESTING && head[2] < LOWERED : pointing && speed < STILL;
    this.quietSince = quiet ? (this.quietSince ?? t) : null;
    const quietFor = this.quietSince === null ? 0 : t - this.quietSince;

    switch (this.phase) {
      case 'loose':
        if (!pointing || quietFor < STILL_MS) return null;
        this.phase = 'set';
        this.chosen = this.pointed;
        return { k: 'set', t };
      case 'set':
        if (pointing && quiet) this.chosen = this.pointed;
        if (head[2] > LOWERED) return null;
        this.phase = 'down';
        this.quietSince = null;
        return { k: 'grip', t, aim: this.chosen };
      default:
        if (pointing && quietFor >= STILL_MS && !this.aimed) {
          // Already still, so the new line is chosen with the next reading.
          this.phase = 'loose';
          return { k: 'drop', t };
        }
    }
    if (this.phase === 'down') {
      if (quietFor < REST_MS || pointing) return null;
      this.phase = 'ball';
      this.rest = head;
      this.back = null;
      return { k: 'rest', t };
    }
    return this.swing(t, head, speed, quietFor);
  }

  /** Degrees behind the ball, along the way it went back. */
  private behind(head: V3): number {
    return Math.asin(clamp(dot(head, this.back!.way))) * deg;
  }

  private swing(t: number, head: V3, speed: number, quietFor: number): PutterEvent | null {
    const off = angle(this.rest, head);
    if (!this.back) {
      if (off < BACK) {
        // A hand settles a little while it waits.
        if (quietFor > REST_MS) this.rest = head;
        return null;
      }
      this.back = { way: away(this.rest, head), far: off, t };
    }
    const { back } = this;
    if (this.behind(head) >= back.far) Object.assign(back, { way: away(this.rest, head), far: off, t });
    if (t - back.t > FORWARD_MS) return this.again();
    if (this.behind(head) > 0) return null;
    // The screen is ahead, so going towards it first was only a little push before the swing.
    if (back.way[1] > 0.6) return this.again();
    const strike = Math.max(speed, ...this.samples.filter((s) => s.t >= t - STRIKE_MS).map((s) => s.speed));
    if (strike < SLOWEST) return this.again();
    const { chosen } = this;
    this.reset();
    return { k: 'putt', t, power: clamp(strike / this.feel.full, 0.03), aim: chosen, speed: strike };
  }

  /** That wasn't a putt. It can start again from here, without a rest if it is moving anyway. */
  private again(): null {
    this.back = null;
    return null;
  }
}

/** Learns how hard somebody putts from a few normal ones. `good` are the takes that were putts. */
export function fitPutter(takes: readonly Take[]): { good: number; feel: PutterFeel | null; hint?: string } {
  const strokes = takes.map((take) => {
    const putter = new Putter(STANDARD_PUTTER, true);
    let rested = false;
    for (const s of take) {
      const e = putter.feed(s);
      if (e?.k === 'putt') return e.speed;
      rested ||= e?.k === 'rest';
    }
    return rested ? 'unfinished' : 'restless';
  });
  const last = strokes.at(-1);
  const hint = last === 'restless' ? 'Let the phone hang and keep it still for a second first' : last === 'unfinished' ? 'Swing back, then through the place where it hung' : undefined;
  const good = alike(strokes.filter((s) => typeof s === 'number'), (s) => s);
  if (!good.length) return { good: 0, feel: null, hint };
  return { good: good.length, hint, feel: { full: clamp(middle(good) / NORMAL_POWER, 120, 900) } };
}

/** Pulling back from the ball on the glass, like a catapult: how hard and which way. Null while it is too short to mean it. */
export function pullFrom(points: readonly SwipePoint[], size: number): { power: number; aim: number } | null {
  const [a, b] = [points[0]!, points.at(-1)!];
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const length = Math.hypot(dx, dy) / (size * 0.62);
  if (length < 0.06 || dy <= 0) return null;
  return { power: clamp(length, 0.05), aim: clamp(Math.atan2(-dx, dy) / AIM_FULL) };
}
