/**
 * What a phone does as a putter. The club is there all the time and goes where the phone goes: it
 * hangs over the ball where the phone hangs still, and swings and turns with it. The ball is
 * struck where the phone comes back to that place, because that is where the ball is.
 *
 * Until the line is locked it turns with the phone, and swings are practice: they go through the
 * ball. Once it is locked the next swing counts, and only sets how hard.
 *
 * Every movement of the phone is taken apart into a turn about "up", which aims, and a swing of
 * the shaft that doesn't roll it. Hands swing a leaning shaft in a leaning plane, so a turn is
 * only what rolls the shaft: otherwise every swing would seem to turn the line. Pure.
 */
import type { MotionSample } from '../../src/motion/peak.ts';
import { axisAngle, conj, headDirection, mul, nlerp, rotate, type Quat, type V3 } from '../../src/motion/quat.ts';
import type { SwipePoint } from '../../src/motion/swing.ts';
import { alike, middle, type Take } from '../../src/motion/takes.ts';
import { AIM_FULL } from './game.ts';

/** Back and through, for real or for practice. `speed` is the phone's as it came to the ball, in degrees per second, and `aim` in radians. */
export interface Swing {
  t: number;
  power: number;
  aim: number;
  speed: number;
  real: boolean;
}

/** How one person putts. */
export interface PutterFeel {
  /** Somebody's normal putt is NORMAL_POWER of this, in degrees per second. */
  full: number;
}

/** For somebody who hasn't been measured. An estimate, until real arms have tried it. */
export const STANDARD_PUTTER: PutterFeel = { full: 330 };
/** What somebody's normal putt is worth. On the flat it rolls about four metres, most of a hole. */
const NORMAL_POWER = 0.45;
/** Below 1, a swing that is a bit too quick rolls only a bit too far. A ball rolls as far as the square of its speed, and hands aren't that exact. */
const FORGIVING = 0.75;

/** A phone this close to the ball that moves this slowly takes the ball along, softly: degrees, degrees per second, and ms. */
const NEAR = 10;
const SLOW = 18;
const NEAR_MS = 250;
/** Further away it has to be still for a while first. */
const STILL_MS = 500;
const FAR_MS = 200;
/** After it was lifted, it is at the ball again once it has hung about still for this long. */
const LANDED_MS = 150;
/** With the line locked the ball stays, apart from what a hand sinks while it waits. */
const SINK = 5;
const SINK_MS = 1500;
/** Sines of how far the phone points down: below the first it hangs, above the second it has been lifted away. */
const HANGING = -0.6;
const LIFTED = -0.2;
/** Degrees the phone has to go back for a stroke. Less is a hand that isn't quite steady. */
const BACK = 6;
/** Degrees per second of the gentlest putt. A phone that comes back slower was only a practice swing. */
const SLOWEST = 22;
/** From the top of the swing to the ball. */
const FORWARD_MS = 1500;
/** The strike is as fast as the phone was on average for this long before it. */
const STRIKE_MS = 55;
/** Every swing rolls the phone a little. Only what goes beyond this many degrees turns the line. */
const WOBBLE = 8;
/** Radians from the club's swing plane that are across it, and degrees that somebody may push forward before they swing back. */
const ACROSS = 1;
const PUSH = 12;
/** How soon the club's own swing plane follows the one the hand swings in. */
const PLANE_MS = 150;
/** Speed is measured across this much time, since a phone reports its attitude unevenly. */
const SPAN_MS = 45;
/** The tap that locks the line shakes the phone, so it goes by how things were this long before. */
const BEFORE_TAP_MS = 60;
const KEEP_MS = 700;

const deg = 180 / Math.PI;
const UP: V3 = [0, 0, 1];
/** Straight down. */
const PLUMB = axisAngle([1, 0, 0], -Math.PI / 2);
const clamp = (v: number, lo = -1, hi = 1) => Math.min(hi, Math.max(lo, v));
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const angle = (a: V3, b: V3) => Math.acos(clamp(dot(a, b))) * deg;
/** Radians, from -π to π. */
const wrap = (v: number) => Math.atan2(Math.sin(v), Math.cos(v));
/** Whether the phone hangs down like a putter. */
export const hangs = (q: Quat): boolean => headDirection(q)[2] < HANGING;

/** Radians to the right that the phone turned about "up" from `a` to `b`, if all else it did was to swing its shaft without rolling it. */
function turned(a: Quat, b: Quat): number {
  const [w, x, y, z] = mul(b, conj(a));
  const h = headDirection(a);
  const under = w * h[2] + (x * h[1] - y * h[0]);
  return -2 * Math.atan(dot([x, y, z], h) / (under || 1e-9));
}

/** Where the shaft has swung from `a` to `b`: how many degrees, and which way in the room (radians clockwise from north), apart from the turn. */
function swungFrom(a: Quat, b: Quat, turn: number): { off: number; way: number } {
  const from = headDirection(a);
  const to = rotate(axisAngle(UP, turn), headDirection(b));
  const along = dot(from, to);
  return { off: angle(from, to), way: Math.atan2(to[0] - from[0] * along, to[1] - from[1] * along) };
}

/** The club as it is held now. */
export interface Club {
  /** Radians to the right of straight ahead. */
  aim: number;
  /** Radians away from the ball: forward along the line, and to the right of it. */
  along: number;
  across: number;
  /** The line is locked, and the next swing counts. */
  locked: boolean;
}

/** From another device, so it is checked. */
export function readClub(data: unknown): (Club & { at: number }) | null {
  const { aim, along, across, locked, at } = (data ?? {}) as Partial<Club & { at: number }>;
  const fine = [aim, along, across].every((v) => typeof v === 'number' && Math.abs(v) <= 3.2) && typeof at === 'number' && at >= 0;
  return fine && typeof locked === 'boolean' ? { aim: aim!, along: along!, across: across!, locked, at } : null;
}

interface Sample {
  t: number;
  q: Quat;
  /** Degrees per second that the shaft swings. */
  speed: number;
  line: number;
}

export class Putter {
  private samples: Sample[] = [];
  /** How the phone hangs at the ball. */
  private rest: Quat = PLUMB;
  /** The ball's place is known. Not after the phone has been lifted. */
  private settled = false;
  private stillFor = 0;
  /** How far the phone has turned in all when it hangs like that, and when it aimed straight ahead. */
  private restTurn = 0;
  private squareTurn: number | null = null;
  /** The way forward in the room, from there. Some stand with their side to the screen, and some face it and swing across, so it is learned from the hand. */
  private plane = 0;
  /** It lies at the ball, so whatever comes next is the way back. */
  private atBall = false;
  private planeAtBall = 0;
  private line = 0;
  /** The line as it was when this swing began. */
  private began: number | null = null;
  private now = { along: 0, across: 0 };
  /** What locking the line moved the club by, which fades away instead of showing as a jump. */
  private slip = { along: 0, across: 0, t: 0 };
  /** The furthest back since the last time at the ball, in degrees, and when it left there. */
  private top = { along: 0, t: 0 };
  /** There is a ball to putt. */
  private up = false;
  private lockedAt: number | null = null;
  private readonly feel: PutterFeel;

  constructor(feel: PutterFeel = STANDARD_PUTTER) {
    this.feel = feel;
  }

  /** A turn begins, or ends. */
  turn(up: boolean): void {
    this.up = up;
    this.lockedAt = null;
    // Somebody else is holding it now, or stands elsewhere.
    if (up && Math.abs(this.line) > 1) this.unsquare();
  }

  get locked(): boolean {
    return this.lockedAt !== null;
  }

  /** The ball's place is known. */
  get rested(): boolean {
    return this.settled;
  }

  /** A tap that began at `t`. Locks the line and puts the ball where the club hangs, or lets go of the line again. False when it can do neither. */
  toggle(t: number): boolean {
    if (this.locked) {
      this.lockedAt = null;
      return true;
    }
    const now = this.samples.at(-1);
    const then = this.samples.findLast((s) => s.t <= t - BEFORE_TAP_MS) ?? now;
    if (!this.up || !now || !then || !hangs(now.q)) return false;
    const was = this.now;
    // The club may be on its way somewhere. Then the ball stays where it is.
    if (now.speed < 60 && then.speed < 60) this.moveBall(then.q);
    this.settled = true;
    if (this.squareTurn === null) this.squareUp();
    else this.line = then.line;
    this.began = null;
    this.lockedAt = now.t;
    this.top = { along: 0, t: now.t };
    this.look(now.q);
    this.slipFrom(was);
    return true;
  }

  /** From here, a hanging phone aims straight ahead. */
  centre(): void {
    this.lockedAt = null;
    this.squareUp();
  }

  /** The phone's north has changed, so nothing known about the way it hangs is true any more. */
  forget(): void {
    this.samples = [];
    this.lockedAt = this.began = null;
    this.settled = false;
    this.rest = PLUMB;
    this.now = { along: 0, across: 0 };
    this.unsquare();
  }

  private unsquare(): void {
    this.squareTurn = null;
    this.line = 0;
  }

  private squareUp(): void {
    const { q } = this.samples.at(-1) ?? { q: this.rest };
    const turn = turned(this.rest, q);
    // Until a swing says otherwise, somebody new swings towards the screen.
    if (this.squareTurn === null) this.plane = -turn;
    this.squareTurn = this.restTurn + turn;
    this.line = 0;
    this.began = null;
  }

  private moveBall(to: Quat): void {
    const by = turned(this.rest, to);
    this.rest = to;
    this.restTurn += by;
    this.plane += by;
  }

  /** Where the club is, seen from the ball. Returns how far the phone has turned since it hung there. */
  private look(q: Quat): { turn: number; off: number; way: number } {
    const turn = turned(this.rest, q);
    const { off, way } = swungFrom(this.rest, q, turn);
    this.now = { along: off * Math.cos(way - this.plane), across: off * Math.sin(way - this.plane) };
    return { turn, off, way };
  }

  get club(): Club {
    const fade = Math.exp(-((this.samples.at(-1)?.t ?? 0) - this.slip.t) / 110);
    const half = (v: number) => clamp(v / deg, -Math.PI / 2, Math.PI / 2);
    return { aim: wrap(this.line), along: half(this.now.along + this.slip.along * fade), across: half(this.now.across + this.slip.across * fade), locked: this.locked };
  }

  /** Feed every reading in time order. */
  feed({ t, q, spin }: MotionSample): Swing | null {
    const before = this.samples.at(-1);
    const from = this.samples.findLast((p) => p.t <= t - SPAN_MS);
    const over = from ? 1000 / (t - from.t) : 0;
    const head = headDirection(q);
    const speed = spin ?? (from ? angle(headDirection(from.q), head) * over : 0);
    this.samples.push({ t, q, speed, line: this.line });
    while (this.samples[0]!.t < t - KEEP_MS) this.samples.shift();
    if (!before || !from) return null;
    const dt = Math.min(100, t - before.t);

    // Lifted to look at it. Coming down again mustn't be a swing.
    if (head[2] > LIFTED) {
      if (this.settled) this.plane = this.planeAtBall;
      this.settled = false;
      this.lockedAt = this.began = null;
    }
    const hanging = head[2] < HANGING;
    const { turn, off, way } = this.look(q);
    if (off > NEAR / 2 && this.settled) this.learnPlane(q, off, way, dt);
    else if (speed < SLOW) {
      this.atBall = true;
      this.planeAtBall = this.plane;
    }
    if (hanging && !this.locked) this.follow(this.restTurn + turn, off, Math.abs(turned(from.q, q)) * deg * over, dt);
    if (hanging) this.settle(q, off, speed, dt);
    else this.stillFor = 0;
    return this.settled ? this.strike(t) : null;
  }

  /** Turns the club's swing into the plane that the hand swings in. */
  private learnPlane(q: Quat, off: number, way: number, dt: number): void {
    // A plane has no front and back, so it turns whichever way is less.
    const error = Math.atan(Math.tan(way - this.plane));
    const across = Math.abs(error) > ACROSS;
    if (this.atBall && (across || (Math.cos(way - this.plane) > 0 && off > PUSH))) {
      // Straight across says nothing about where the front is, but swings begin by going back. Only a little push goes forward first.
      const was = this.now;
      this.plane = way + Math.PI;
      this.look(q);
      this.slipFrom(was);
      this.top = { along: 0, t: 0 };
    } else this.plane += error * (1 - Math.exp(-dt / PLANE_MS)) * Math.min(1, off / 15);
    if (off > PUSH || across) this.atBall = false;
  }

  private slipFrom(was: { along: number; across: number }): void {
    this.slip = { along: was.along - this.now.along, across: was.across - this.now.across, t: this.samples.at(-1)!.t };
  }

  /** Turns the line along with the phone. */
  private follow(turn: number, off: number, turning: number, dt: number): void {
    if (this.squareTurn === null) return;
    if (off < NEAR / 2) this.began = null;
    else this.began ??= this.samples[0]!.line;
    let to = wrap(turn - this.squareTurn);
    if (this.began !== null) {
      const by = wrap(to - this.began);
      to = this.began + Math.sign(by) * Math.max(0, Math.abs(by) - WOBBLE / deg);
    }
    // Steady hands get a steady line, and quick ones a quick one.
    const soon = 90 - 70 * clamp(turning / 60, 0);
    this.line = wrap(this.line + wrap(to - this.line) * (1 - Math.exp(-dt / soon)));
  }

  /** The ball goes along with a phone that hangs still, and never in one jump. */
  private settle(q: Quat, off: number, speed: number, dt: number): void {
    this.stillFor = speed < SLOW ? this.stillFor + dt : speed > SLOW * 1.7 ? 0 : this.stillFor;
    const slow = speed < SLOW;
    let within = Infinity;
    if (this.locked) {
      if (slow && off < SINK) within = SINK_MS;
    } else if (!this.settled) {
      if (this.stillFor > LANDED_MS) within = LANDED_MS;
    } else if (slow && off < NEAR) within = NEAR_MS;
    else if (this.stillFor > STILL_MS) within = FAR_MS;
    if (within === Infinity) return;
    this.moveBall(nlerp(this.rest, q, 1 - Math.exp(-dt / within)));
    if (this.settled || off > SINK) return;
    this.settled = true;
    this.top = { along: 0, t: 0 };
    if (this.squareTurn === null) this.squareUp();
  }

  private strike(t: number): Swing | null {
    const { along } = this.now;
    if (along < this.top.along + 2) this.top = { along: Math.min(along, this.top.along), t };
    if (along < 0) return null;
    const { top } = this;
    this.top = { along: 0, t };
    if (top.along > -BACK || t - top.t > FORWARD_MS) return null;
    const last = this.samples.filter((s) => s.t > t - STRIKE_MS).map((s) => s.speed);
    const strike = last.reduce((a, b) => a + b, 0) / last.length;
    if (strike < SLOWEST) return null;
    const real = this.up && this.lockedAt !== null;
    if (real) this.turn(false);
    const normal = this.feel.full * NORMAL_POWER;
    return { t, power: clamp(NORMAL_POWER * (strike / normal) ** FORGIVING, 0.03), aim: this.line, speed: strike, real };
  }
}

/** Learns how hard somebody putts from a few normal ones. `good` are the takes that were putts. */
export function fitPutter(takes: readonly Take[]): { good: number; feel: PutterFeel | null; hint?: string } {
  const strokes = takes.map((take) => {
    const putter = new Putter();
    let rested = false;
    for (const s of take) {
      const e = putter.feed(s);
      if (e) return e.speed;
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
