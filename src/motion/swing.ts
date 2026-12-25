/**
 * Turns raw motion into swings. A swing is stamped with the moment of peak speed, which is
 * when a player feels they hit the ball, not the moment we became sure it was a swing.
 */
import { PeakFinder, type MotionSample } from './peak.ts';
import { headDirection, rollBetween, turnBetween, type Quat } from './quat.ts';
import { alike, middle, rateBefore, topRate, type Take } from './takes.ts';

export interface Swing {
  /** Time of peak speed, on the clock of the samples (ms). */
  t: number;
  /** 0 to 1. */
  power: number;
  /** -1 (chopped down the back of the ball) to 1 (brushed up it). */
  lift: number;
  /** -1 (wrist rolled left, seen from behind the phone) to 1 (rolled right). */
  curve: number;
}

/** How one person swings. Speeds are in degrees per second, angles in degrees. */
export interface SwingFeel {
  /** A swing begins at the first speed, and has to reach the second to count. */
  start: number;
  peak: number;
  /** The speeds that give no power and full power. */
  none: number;
  full: number;
  /** How far the head climbs in a plain swing, which is therefore neither topspin nor slice. */
  rise: number;
  /** How far the wrist rolls by itself in a swing that turns this far to the left. A backhand turns the other way, and so does the wrist. */
  roll: number;
  turn: number;
  /** Roll beyond that which is still not meant as curve. */
  free: number;
}

/** For somebody who hasn't been measured. Waving the phone about stays under `peak`; a lazy swing clears it. */
export const STANDARD_SWING: SwingFeel = { start: 220, peak: 380, none: 380, full: 1600, rise: 0, roll: 0, turn: 0, free: 25 };

/** Ignore the follow-through and the racket coming back, but not a swing this much faster: then the first was only the racket going back. */
const REST_MS = 420;
const FASTER = 1.2;
/** Degrees the head must climb or drop to count as full topspin or slice. */
const FULL_LIFT = 55;
/** Degrees of roll from no curve to all of it. */
const ROLL_SPAN = 60;

const deg = 180 / Math.PI;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const elevation = (q: Quat) => Math.asin(clamp(headDirection(q)[2], -1, 1)) * deg;
const sum = (path: readonly Quat[], between: (a: Quat, b: Quat) => number) => path.slice(1).reduce((total, q, i) => total + between(path[i]!, q), 0);

export class SwingDetector {
  private readonly bursts: PeakFinder;
  private readonly feel: SwingFeel;
  private last = { t: -Infinity, rate: 0 };

  constructor(feel: SwingFeel = STANDARD_SWING) {
    this.feel = feel;
    this.bursts = new PeakFinder(feel.start, feel.peak);
  }

  /** Feed every sensor reading in time order; returns a swing just after its peak. */
  feed(s: MotionSample): Swing | null {
    const burst = this.measure(s);
    if (!burst) return null;
    const { feel } = this;
    const usual = feel.turn ? feel.roll * clamp(burst.turn / feel.turn, -1, 1) : feel.roll;
    const roll = burst.roll - usual;
    return {
      t: burst.t,
      power: clamp((burst.rate - feel.none) / (feel.full - feel.none), 0, 1),
      lift: clamp((burst.rise - feel.rise) / FULL_LIFT, -1, 1),
      curve: Math.sign(roll) * clamp((Math.abs(roll) - feel.free) / ROLL_SPAN, 0, 1),
    };
  }

  /** The same, as the angles and the speed it had. */
  measure(s: MotionSample): { t: number; rate: number; rise: number; roll: number; turn: number } | null {
    const burst = this.bursts.feed(s);
    if (!burst) return null;
    const { t, rate, path } = burst;
    if (t < this.last.t + REST_MS && rate < this.last.rate * FASTER) return null;
    this.last = { t, rate };
    return { t, rate, rise: elevation(path.at(-1)!) - elevation(path[0]!), roll: sum(path, rollBetween), turn: sum(path, turnBetween) };
  }
}

/** Slower than this isn't a swing, whoever it is. */
const SLOWEST = 200;
/** A normal swing is worth a little over half the power, so there is room above it. */
const NORMAL_POWER = 0.55;

/** The speeds that give no power and full power, for somebody whose normal is this. */
export const powerAround = (normal: number) => ({ none: normal * (1 - NORMAL_POWER), full: normal * (2 - NORMAL_POWER) });

/** Learns how somebody swings from a few normal ones. `good` are the takes that were swings. */
export function fitSwing(takes: readonly Take[]): { good: number; feel: SwingFeel | null } {
  const good = alike(takes.filter((t) => topRate(t) >= SLOWEST), topRate);
  if (!good.length) return { good: 0, feel: null };
  const normal = middle(good.map(topRate));
  // Quicker than taking the racket back, whether that ran into the swing or was a movement of its own.
  const back = Math.max(middle(good.map(rateBefore)), ...takes.filter((t) => !good.includes(t)).map(topRate));
  const peak = clamp(back * 1.15, normal * 0.5, normal * 0.7);
  const plain: SwingFeel = { ...STANDARD_SWING, ...powerAround(normal), start: Math.min(STANDARD_SWING.start, peak * 0.6), peak };
  const swings = good.flatMap((take) => {
    const detector = new SwingDetector(plain);
    return take.flatMap((s) => detector.measure(s) ?? []).sort((a, b) => b.rate - a.rate).slice(0, 1);
  });
  const roll = middle(swings.map((s) => s.roll));
  const wobble = Math.max(0, ...swings.map((s) => Math.abs(s.roll - roll)));
  return {
    good: good.length,
    feel: { ...plain, rise: middle(swings.map((s) => s.rise)), roll, turn: middle(swings.map((s) => s.turn)), free: clamp(wobble * 1.3, STANDARD_SWING.free, 60) },
  };
}

export interface SwipePoint {
  t: number;
  x: number;
  y: number;
}

/** Share of the pad a swipe must cross; anything shorter is a tap. */
const SHORTEST = 0.12;

/** A flick on the glass, for phones without motion sensors. `size` is the pad's shorter side in px. */
export function swingFromSwipe(points: readonly SwipePoint[], size: number): Swing | null {
  let best = { speed: 0, t: 0 };
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const dt = b.t - a.t;
    if (dt <= 0) continue;
    const speed = Math.hypot(b.x - a.x, b.y - a.y) / size / (dt / 1000); // pads per second
    if (speed > best.speed) best = { speed, t: (a.t + b.t) / 2 };
  }
  const first = points[0];
  const end = points.at(-1);
  if (!first || !end) return null;
  const dx = end.x - first.x;
  const dy = first.y - end.y; // up is positive
  const length = Math.hypot(dx, dy);
  if (length < size * SHORTEST || best.speed < 0.8) return null;
  return {
    t: best.t,
    power: clamp((best.speed - 0.8) / 6, 0, 1),
    // Straight across is flat; a 45 degree swipe is already full spin.
    lift: clamp((dy / length) * Math.SQRT2, -1, 1),
    curve: bend(points, length),
  };
}

/** A finger put down and lifted without going anywhere: when it landed. One that was taken away has a single point, and isn't a tap. */
export function tapFrom(points: readonly SwipePoint[], size: number): number | null {
  const [first, end] = [points[0], points.at(-1)];
  if (!first || !end || points.length < 2) return null;
  return Math.hypot(end.x - first.x, end.y - first.y) < size * SHORTEST ? first.t : null;
}

/** How far a swipe bows off the straight line: turning right as it goes is positive. */
function bend(points: readonly SwipePoint[], length: number): number {
  const a = points[0]!;
  const b = points.at(-1)!;
  let widest = 0;
  for (const p of points) {
    const off = ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / length;
    if (Math.abs(off) > Math.abs(widest)) widest = off;
  }
  // Screen y points down, so a path that bows to the left of its chord turns right.
  const share = -widest / length;
  return Math.sign(share) * clamp((Math.abs(share) - 0.06) / 0.2, 0, 1);
}
