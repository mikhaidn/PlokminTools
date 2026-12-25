/**
 * What a phone does as a putter. The club is there all the time and goes where the phone goes: it
 * hangs over the ball where the phone last hung still, swings with it, and turns with it. The ball
 * is struck where the phone comes back to that place, because that is where the ball is. Without a
 * thumb on the glass that is a practice swing, which goes through the ball.
 *
 * The line is never locked: turning around with the phone hanging turns it, up to the strike. So
 * every movement of a hanging phone is taken apart into a turn about "up", which aims, and the
 * rest, which swings. Pure.
 */
import type { MotionSample } from '../../src/motion/peak.ts';
import { axisAngle, headDirection, mul, rotate, turnBetween, type Quat, type V3 } from '../../src/motion/quat.ts';
import type { SwipePoint } from '../../src/motion/swing.ts';
import { alike, middle, type Take } from '../../src/motion/takes.ts';
import { AIM_FULL, TURN } from './game.ts';

export type PutterEvent =
  /** The thumb is down and the club at the ball: the next swing counts. */
  | { k: 'ready'; t: number }
  /** Turned so far that the view comes around by one step, left (-1) or right (1). */
  | { k: 'turn'; t: number; way: number }
  /** Back and through, for real or for practice. `speed` is the phone's as it came to the ball, in degrees per second. */
  | { k: 'swing'; t: number; power: number; aim: number; speed: number; real: boolean };

/** How one person putts. */
export interface PutterFeel {
  /** The speed of a full putt, in degrees per second. Half the speed is half the pace. */
  full: number;
}

/** For somebody who hasn't been measured. An estimate, until real arms have tried it. */
export const STANDARD_PUTTER: PutterFeel = { full: 330 };
/** What somebody's normal putt is worth. On the flat it rolls about four metres, most of a hole. */
const NORMAL_POWER = 0.45;

/** Hanging still is slower than this, in degrees per second, for this long. */
const RESTING = 22;
const REST_MS = 280;
/** Still for this long somewhere else, and that is where the ball is now. */
const MOVED_MS = 900;
/** Sines of how far the phone points down: below the first it hangs, above the second it has been lifted away. */
const LOWERED = -0.7;
const RAISED = -0.2;
/** A thumb down for this long means it. Shorter is a tap. */
const HOLD_MS = 180;
/** Degrees the phone has to go back for a stroke. Less is a hand that isn't quite steady. */
const BACK = 7;
/** Degrees per second of the gentlest putt. A phone that comes back slower was only a practice swing. */
const SLOWEST = 24;
/** From the furthest back to the ball. */
const FORWARD_MS = 1500;
/** The strike is as fast as the fastest it went in this long before it. */
const STRIKE_MS = 60;
/** An aim this far to the side brings the view around. */
const AROUND = 0.85;
const STEP = TURN / AIM_FULL;
/** Every swing twists the phone a little. Only what goes beyond this many degrees turns the line. */
const WOBBLE = 5;
/** Speed is measured across this much time, since a phone reports its attitude unevenly. */
const SPAN_MS = 45;

const deg = 180 / Math.PI;
const UP: V3 = [0, 0, 1];
/** Straight down. */
const PLUMB = axisAngle([1, 0, 0], -Math.PI / 2);
const clamp = (v: number, lo = -1, hi = 1) => Math.min(hi, Math.max(lo, v));
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const angle = (a: V3, b: V3) => Math.acos(clamp(dot(a, b))) * deg;
/** Where the head has gone from `a` to `b`, leaving out any turning about "up". */
const tilted = (a: Quat, b: Quat): V3 => rotate(axisAngle(UP, -turnBetween(a, b) / deg), headDirection(b));
/** Whether the phone hangs down like a putter. */
export const hangs = (q: Quat): boolean => headDirection(q)[2] < LOWERED;
/** Which way `to` lies from `from`, as a direction square to it. */
function away(from: V3, to: V3): V3 {
  const along = dot(from, to);
  const d = to.map((v, i) => v - from[i]! * along) as unknown as V3;
  const n = Math.hypot(...d) || 1;
  return [d[0] / n, d[1] / n, d[2] / n];
}

interface Sample {
  t: number;
  q: Quat;
  /** Degrees per second that it swings, without what it turns about "up". */
  speed: number;
}

/** The club as it is held now. All of it from -1 to 1. */
export interface Club {
  aim: number;
  /** Quarter turns away from the ball: forward along the line, and to the right of it. */
  along: number;
  across: number;
  /** The next swing counts. */
  ready: boolean;
}

/** From another device, so it is checked. */
export function readClub(data: unknown): Club | null {
  const { aim, along, across, ready } = (data ?? {}) as Partial<Club>;
  const fine = [aim, along, across].every((v) => typeof v === 'number' && Math.abs(v) <= 1);
  return fine && typeof ready === 'boolean' ? { aim: aim!, along: along!, across: across!, ready } : null;
}

export class Putter {
  private samples: Sample[] = [];
  private quietSince: number | null = null;
  /** The line, turned along with the phone. */
  private line = 0;
  /** How the phone hangs when it aims straight ahead. Null until it has hung still. */
  private square: Quat | null = null;
  /** Steps the view has come around in this turn. */
  private steps = 0;
  /** Which way is ahead in the room, for a phone hanging square: radians from where its north is. Learned from the swings, because a phone's north drifts. */
  private lean = 0;
  /** How the phone rested, which is where the ball is, and whether that still holds. */
  private rest: Quat = PLUMB;
  private settled = false;
  /** The way and how far it has gone back from there, and its aim when it left. */
  private back: { way: V3; far: number; t: number; aim: number } | null = null;
  /** There is a ball to putt. */
  private up = false;
  /** Since when a thumb has been on the glass, and since when that makes a swing count. */
  private pressed: number | null = null;
  private armed: number | null = null;
  private readonly feel: PutterFeel;

  constructor(feel: PutterFeel = STANDARD_PUTTER) {
    this.feel = feel;
  }

  /** A turn begins, or ends. The view is behind the ball again, and a thumb that was already down doesn't count. */
  turn(up: boolean): void {
    this.up = up;
    this.pressed = this.armed = null;
    if (!up) return;
    this.back = null;
    this.come(-this.steps);
    // Somebody else is holding it now, or stands elsewhere.
    if (Math.abs(this.line) > 1) this.unsquare();
  }

  /** A thumb goes down on the glass, or comes off it. */
  press(t: number): void {
    this.pressed = t;
  }
  lift(): void {
    this.pressed = this.armed = null;
  }
  get ready(): boolean {
    return this.armed !== null;
  }

  /** It knows where the ball is. */
  get rested(): boolean {
    return this.settled;
  }

  /** From here, a hanging phone aims straight ahead. */
  centre(q: Quat): void {
    if (this.back) return;
    this.square = q;
    this.line = this.steps = 0;
  }

  /** The phone's north has changed, so nothing known about the way it hangs is true any more. */
  forget(): void {
    this.samples = [];
    this.quietSince = this.back = null;
    this.settled = false;
    this.lean = 0;
    this.rest = PLUMB;
    this.unsquare();
  }

  private unsquare(): void {
    this.square = null;
    this.line = this.steps = 0;
  }

  /** The view comes around by so many steps, and the line stays where it is. */
  private come(steps: number): void {
    if (this.square) this.square = mul(axisAngle(UP, -steps * TURN), this.square);
    this.line -= steps * STEP;
    this.steps += steps;
  }

  /** Which way the line goes in the room, in radians. */
  private get ahead(): number {
    return this.line * AIM_FULL + this.steps * TURN + this.lean;
  }

  get club(): Club {
    const q = this.samples.at(-1)?.q ?? PLUMB;
    const [from, to] = [headDirection(this.rest), tilted(this.rest, q)];
    const far = angle(from, to) / 90;
    const [x, y] = away(from, to);
    const way = Math.atan2(x, y) - this.ahead;
    return { aim: clamp(this.line), along: clamp(far * Math.cos(way)), across: clamp(far * Math.sin(way)), ready: this.ready };
  }

  /** Feed every reading in time order. */
  feed({ t, q }: MotionSample): PutterEvent | null {
    const from = this.samples.findLast((p) => p.t <= t - SPAN_MS);
    const over = from ? 1000 / (t - from.t) : 0;
    const speed = from ? angle(headDirection(from.q), tilted(from.q, q)) * over : Infinity;
    this.samples.push({ t, q, speed });
    while (this.samples[0]!.t < t - 2 * SPAN_MS - STRIKE_MS) this.samples.shift();
    if (!from) return null;

    const height = headDirection(q)[2];
    if (height > RAISED) {
      this.settled = false;
      this.back = this.armed = null;
    }
    const hanging = height < LOWERED;
    if (this.square && hanging) this.follow(-turnBetween(this.square, q) / deg / AIM_FULL, Math.abs(turnBetween(from.q, q)) * over);
    this.quietSince = hanging && speed < RESTING ? (this.quietSince ?? t) : null;
    const quietFor = this.quietSince === null ? 0 : t - this.quietSince;
    if (quietFor >= (this.settled ? MOVED_MS : REST_MS)) {
      this.settled = true;
      this.rest = q;
      this.back = null;
    }
    if (!this.settled) return null;
    if (!this.square) this.centre(q);

    if (this.up && this.armed === null && this.pressed !== null && t - this.pressed >= HOLD_MS) {
      this.armed = t;
      return { k: 'ready', t };
    }
    if (this.up && hanging && !this.back && Math.abs(this.line) > AROUND) {
      const way = Math.sign(this.line);
      this.come(way);
      return { k: 'turn', t, way };
    }
    return this.swing(t, q, speed, quietFor);
  }

  /** Turns the line along with the phone. */
  private follow(raw: number, turning: number): void {
    const { back } = this;
    if (back) {
      const off = raw - back.aim;
      raw = back.aim + Math.sign(off) * Math.max(0, Math.abs(off) - WOBBLE / deg / AIM_FULL);
    }
    this.line += (raw - this.line) * clamp(turning / 90, 0.12, 1);
  }

  /** Degrees behind the ball, along the way it went back. */
  private behind(head: V3): number {
    return Math.asin(clamp(dot(head, this.back!.way))) * deg;
  }

  private swing(t: number, q: Quat, speed: number, quietFor: number): PutterEvent | null {
    const rest = headDirection(this.rest);
    const head = tilted(this.rest, q);
    const off = angle(rest, head);
    if (!this.back) {
      if (off < BACK) {
        // A hand settles a little while it waits.
        if (quietFor > REST_MS) this.rest = q;
        return null;
      }
      this.back = { way: away(rest, head), far: off, t, aim: this.line };
    }
    const { back } = this;
    if (this.behind(head) >= back.far) Object.assign(back, { way: away(rest, head), far: off, t });
    if (t - back.t <= FORWARD_MS && this.behind(head) > 0) return null;
    this.back = null;
    if (t - back.t > FORWARD_MS) return null;
    // Coming back from the front is only the end of a swing, or a little push before one.
    const way = Math.atan2(-back.way[0], -back.way[1]) - this.ahead;
    if (Math.cos(way) < -0.6) return null;
    const strike = Math.max(speed, ...this.samples.filter((s) => s.t >= t - STRIKE_MS).map((s) => s.speed));
    if (strike < SLOWEST) return null;
    this.lean += Math.atan2(Math.sin(way), Math.cos(way)) * 0.3;
    // It has to have been meant before it came forward, or a hand that grips tighter would putt.
    const real = this.up && this.armed !== null && this.armed <= back.t;
    if (real) this.turn(false);
    return { k: 'swing', t, power: clamp(strike / this.feel.full, 0.03), aim: clamp(this.line), speed: strike, real };
  }
}

/** Learns how hard somebody putts from a few normal ones. `good` are the takes that were putts. */
export function fitPutter(takes: readonly Take[]): { good: number; feel: PutterFeel | null; hint?: string } {
  const strokes = takes.map((take) => {
    const putter = new Putter();
    let rested = false;
    for (const s of take) {
      const e = putter.feed(s);
      if (e?.k === 'swing') return e.speed;
      rested ||= putter.rested;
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
