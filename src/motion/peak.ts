/**
 * Finds bursts of rotation in a stream of motion readings, and the moment each was fastest.
 * What a burst means (a tennis stroke, a sword cut) is for the caller to decide.
 */
import type { Quat, V3 } from './quat.ts';

export interface MotionSample {
  t: number;
  /** Rotation speed in degrees per second, any axis. */
  rate: number;
  /** The same without rolling about its long axis: how fast its top edge sweeps. Straight from the gyroscope, so it is steadier than comparing attitudes. */
  spin?: number;
  /** Phone attitude, device to world. */
  q: Quat;
  /** Metres per second it is being pushed along, apart from turning: east, north, up. Only short pushes show (push.ts). */
  push?: V3;
}

export interface Burst {
  /** When it was fastest, on the clock of the samples (ms), and how fast. */
  t: number;
  rate: number;
  /** Attitudes from just before the burst until now. */
  path: readonly Quat[];
}

/** Report once the speed has dropped to this share of the peak, or this long after it. */
const FALL = 0.7;
const SETTLE_MS = 50;

export class PeakFinder {
  private last: MotionSample | null = null;
  private burst: { t: number; rate: number; path: Quat[] } | null = null;
  private restUntil = -Infinity;
  /** Degrees per second at which a burst begins, and that its peak must reach to be reported. */
  private readonly start: number;
  private readonly peak: number;

  constructor(start: number, peak: number) {
    this.start = start;
    this.peak = peak;
  }

  /** Feed every reading in time order; returns a burst just after its peak. */
  feed(s: MotionSample): Burst | null {
    const prev = this.last;
    this.last = s;
    if (s.t < this.restUntil) return null;

    if (!this.burst) {
      if (s.rate < this.start) return null;
      this.burst = { t: s.t, rate: s.rate, path: prev ? [prev.q] : [] };
    }
    const b = this.burst;
    b.path.push(s.q);
    if (s.rate > b.rate) {
      b.t = s.t;
      b.rate = s.rate;
    }
    if (s.rate > b.rate * FALL && s.t - b.t < SETTLE_MS) return null;
    this.burst = null;
    return b.rate < this.peak ? null : b;
  }

  /** Ignore everything until `t`, such as a follow-through. */
  rest(t: number): void {
    this.restUntil = t;
  }
}
