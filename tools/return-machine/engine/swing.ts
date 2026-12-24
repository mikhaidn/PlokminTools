/**
 * Turns raw motion into swings. A swing is stamped with the moment of peak speed, which is
 * when a player feels they hit the ball, not the moment we became sure it was a swing.
 */
import { headDirection, type Quat } from './quat.ts';

export interface Swing {
  /** Time of peak speed, on the clock of the samples (ms). */
  t: number;
  /** 0 to 1. */
  power: number;
  /** -1 (chopped down the back of the ball) to 1 (brushed up it). */
  lift: number;
}

export interface MotionSample {
  t: number;
  /** Rotation speed in degrees per second, any axis. */
  rate: number;
  /** Phone attitude, device to world. */
  q: Quat;
}

/** Degrees per second. Waving the phone about stays under PEAK; a lazy swing clears it. */
const START = 220;
const PEAK = 380;
const FULL = 1600;
/** Report once the speed has dropped to this share of the peak, or this long after it. */
const FALL = 0.7;
const SETTLE_MS = 50;
/** Ignore the follow-through and the racket coming back. */
const REST_MS = 420;
/** Degrees the head must climb or drop to count as full topspin or slice. */
const FULL_LIFT = 55;

const deg = 180 / Math.PI;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const elevation = (q: Quat) => Math.asin(clamp(headDirection(q)[2], -1, 1)) * deg;

export class SwingDetector {
  private last: MotionSample | null = null;
  private peak: { t: number; rate: number } | null = null;
  private startElevation = 0;
  private restUntil = -Infinity;

  /** Feed every sensor reading in time order; returns a swing just after its peak. */
  feed(s: MotionSample): Swing | null {
    const prev = this.last;
    this.last = s;
    if (s.t < this.restUntil) return null;

    if (!this.peak) {
      if (s.rate < START) return null;
      this.peak = { t: s.t, rate: s.rate };
      this.startElevation = elevation((prev ?? s).q);
    }
    if (s.rate > this.peak.rate) this.peak = { t: s.t, rate: s.rate };

    const { t, rate } = this.peak;
    if (s.rate > rate * FALL && s.t - t < SETTLE_MS) return null;
    this.peak = null;
    if (rate < PEAK) return null;
    this.restUntil = t + REST_MS;
    return {
      t,
      power: clamp((rate - PEAK) / (FULL - PEAK), 0, 1),
      lift: clamp((elevation(s.q) - this.startElevation) / FULL_LIFT, -1, 1),
    };
  }
}

export interface SwipePoint {
  t: number;
  x: number;
  y: number;
}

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
  if (length < size * 0.12 || best.speed < 0.8) return null;
  return {
    t: best.t,
    power: clamp((best.speed - 0.8) / 6, 0, 1),
    // Straight across is flat; a 45 degree swipe is already full spin.
    lift: clamp((dy / length) * Math.SQRT2, -1, 1),
  };
}
