/**
 * Turns raw motion into swings. A swing is stamped with the moment of peak speed, which is
 * when a player feels they hit the ball, not the moment we became sure it was a swing.
 */
import { PeakFinder, type MotionSample } from './peak.ts';
import { headDirection, rollBetween, type Quat } from './quat.ts';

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

/** Degrees per second. Waving the phone about stays under PEAK; a lazy swing clears it. */
const START = 220;
const PEAK = 380;
const FULL = 1600;
/** Ignore the follow-through and the racket coming back. */
const REST_MS = 420;
/** Degrees the head must climb or drop to count as full topspin or slice. */
const FULL_LIFT = 55;

/** Every swing rolls the wrist a little. Curve starts past the first figure and is full at the second. */
const ROLL_FREE = 25;
const ROLL_FULL = 85;

const deg = 180 / Math.PI;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const elevation = (q: Quat) => Math.asin(clamp(headDirection(q)[2], -1, 1)) * deg;

export class SwingDetector {
  private readonly bursts = new PeakFinder(START, PEAK);

  /** Feed every sensor reading in time order; returns a swing just after its peak. */
  feed(s: MotionSample): Swing | null {
    const burst = this.bursts.feed(s);
    if (!burst) return null;
    const { t, rate, path } = burst;
    this.bursts.rest(t + REST_MS);
    const roll = path.slice(1).reduce((sum, q, i) => sum + rollBetween(path[i]!, q), 0);
    return {
      t,
      power: clamp((rate - PEAK) / (FULL - PEAK), 0, 1),
      lift: clamp((elevation(path.at(-1)!) - elevation(path[0]!)) / FULL_LIFT, -1, 1),
      curve: Math.sign(roll) * clamp((Math.abs(roll) - ROLL_FREE) / (ROLL_FULL - ROLL_FREE), 0, 1),
    };
  }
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
