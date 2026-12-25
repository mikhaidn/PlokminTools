/**
 * What the two hands mean. One holds the phone and points it: that moves the mark. The other swipes
 * up on it, and the star leaves for the mark. Pure.
 */
import type { MotionSample } from '../../src/motion/peak.ts';
import { headDirection } from '../../src/motion/quat.ts';
import type { SwipePoint } from '../../src/motion/swing.ts';

/** -1 to 1, right and up. */
export interface Aim {
  x: number;
  y: number;
}
export interface Throw extends Aim {
  /** 0 to 1. */
  power: number;
}

/** Degrees from the middle of the screen to its edges. */
const ACROSS = 18;
const UP = 11;
/** How far the middle may move from straight ahead, to follow somebody who sits aside or low. */
const ASIDE = 30;
const [LOWEST, HIGHEST] = [-15, 30];
/** Lower, higher or further round than this, the phone isn't pointing at the screen. */
const [DOWN, ABOVE, AWAY] = [-38, 60, 75];
/** Not pointing for this long means it was put down. After that, wherever it points again is the middle height. */
const PUT_DOWN_MS = 700;
/** Turning slower than this, in degrees a second, is holding still, and this long is on purpose. */
const STILL = 70;
const STILL_MS = 110;
/** Aiming past the edge for this long moves the screen. */
const PAST_EDGE_MS = 400;
/** Marks to look back at when a star is thrown. */
const REMEMBER_MS = 400;

const deg = 180 / Math.PI;
const clamp = (v: number, lo = -1, hi = 1) => Math.min(hi, Math.max(lo, v));

/** Follows where the phone points. */
export class Pointer {
  /** Where the middle of the screen is, in degrees, or null until the phone has pointed at it. */
  private middle: { yaw: number; pitch: number } | null = null;
  private seenAt = -Infinity;
  private stillSince: number | null = null;
  private marks: (Aim & { t: number })[] = [];

  /** Forget where the middle was: the phone is pointing at it now. */
  centre(): void {
    this.middle = null;
    this.marks = [];
  }

  /** Feed every reading in time order. */
  feed({ t, rate, q }: MotionSample): void {
    const [x, y, z] = headDirection(q);
    const [yaw, pitch] = [Math.atan2(x, y) * deg, Math.asin(clamp(z)) * deg];
    this.stillSince = rate < STILL ? (this.stillSince ?? t) : null;
    if (pitch < DOWN || pitch > ABOVE || Math.abs(yaw) > AWAY) return;

    const lost = t - this.seenAt > PUT_DOWN_MS;
    if (lost) this.marks = [];
    if (this.middle && lost && !this.stillFor(t, STILL_MS)) return;
    if (!this.middle || lost) this.middle = { yaw: this.middle?.yaw ?? 0, pitch: clamp(pitch, LOWEST, HIGHEST) };
    this.seenAt = t;
    // Held past the edge, the screen comes along. It puts right a compass that drifts and a chair off to the side.
    if (this.stillFor(t, PAST_EDGE_MS)) {
      this.middle = {
        yaw: clamp(clamp(this.middle.yaw, yaw - ACROSS, yaw + ACROSS), -ASIDE, ASIDE),
        pitch: clamp(clamp(this.middle.pitch, pitch - UP, pitch + UP), LOWEST, HIGHEST),
      };
    }
    this.marks.push({ t, x: clamp((yaw - this.middle.yaw) / ACROSS), y: clamp((pitch - this.middle.pitch) / UP) });
    while (this.marks.length > 1 && this.marks[0]!.t < t - REMEMBER_MS) this.marks.shift();
  }

  /** Where the mark is, or was at `t`. Null when the phone doesn't point at the screen. */
  aim(t = Infinity): Aim | null {
    const m = this.marks.findLast((p) => p.t <= t) ?? this.marks[0];
    return m ? { x: m.x, y: m.y } : null;
  }

  private stillFor(t: number, ms: number): boolean {
    return this.stillSince !== null && t - this.stillSince >= ms;
  }
}

/** Share of the pad a finger moves up before the star leaves. It doesn't wait for the finger to lift. */
const FAR = 0.1;
/** A swipe is read over no more than this, so a finger that rested on the glass first doesn't count as slow. */
const SPAN_MS = 120;
/** Pads a second: the slowest swipe that throws, and the fastest star. */
const [SLOW, FAST] = [0.7, 6];
/** The finger landing already pushes the phone a little. */
const LANDING_MS = 20;

/** Whether a finger has swiped up by now. `t` is when the hand last aimed undisturbed. `size` is the pad's shorter side in px. */
export function swipedUp(points: readonly SwipePoint[], size: number): { t: number; power: number } | null {
  const end = points.at(-1)!;
  const first = points.find((p) => p.t >= end.t - SPAN_MS)!;
  const up = (first.y - end.y) / size;
  if (up < FAR || Math.abs(end.x - first.x) / size > up) return null;
  const speed = up / (Math.max(1, end.t - first.t) / 1000);
  return speed < SLOW ? null : { t: first.t - LANDING_MS, power: clamp((speed - SLOW) / (FAST - SLOW), 0) };
}
