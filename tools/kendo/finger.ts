/** A finger as the sword, on a phone's pad or on the dojo itself: swipes cut, and resting guards. */
import type { SwipePoint } from '../../src/motion/swing.ts';
import type { Area } from '../../src/motion/touch.ts';
import { cutFromSwipe, type CutMade, type Guard } from './blade.ts';

/** A finger that rests this long is a guard, not the start of a swipe. */
const REST_MS = 110;
/** A swipe this long past its fastest moment is a cut, whether or not the finger has lifted yet. */
const SETTLE_MS = 60;

/** The top third covers the head; below it, the side the finger is on. */
export const guardAt = ({ x, y }: Pick<SwipePoint, 'x' | 'y'>, pad: Area): Guard => (y < pad.top + pad.height / 3 ? 'head' : x < pad.left + pad.width / 2 ? 'left' : 'right');

export class FingerSword {
  private guard: Guard | null = null;
  private resting: ReturnType<typeof setTimeout> | undefined;
  private settling: ReturnType<typeof setTimeout> | undefined;
  /** One cut for each time a finger touches the glass. */
  private spent = false;
  private readonly on: { cut(made: CutMade): void; guard(guard: Guard | null, t: number): void };

  constructor(on: FingerSword['on']) {
    this.on = on;
  }

  stroke(points: readonly SwipePoint[], pad: Area, done: boolean): void {
    const [first, last] = [points[0]!, points.at(-1)!];
    const size = Math.min(pad.width, pad.height);
    clearTimeout(this.settling);
    if (points.length === 1 && !done) {
      this.spent = false;
      clearTimeout(this.resting);
      this.resting = setTimeout(() => this.hold(guardAt(first, pad)), REST_MS);
    }
    if (Math.hypot(last.x - first.x, last.y - first.y) > size * 0.06) clearTimeout(this.resting);
    const made = this.spent ? null : cutFromSwipe(points, size);
    if (done) {
      clearTimeout(this.resting);
      this.hold(null);
      if (made) this.cut(made);
    } else if (made) {
      // Waiting for the finger to lift would make the cut late, or lose it, if it stays on the glass.
      const left = made.t + SETTLE_MS - last.t;
      if (left > 0) this.settling = setTimeout(() => this.cut(made), left);
      else this.cut(made);
    }
  }

  /** Cutting gives up any guard. */
  private cut(made: CutMade): void {
    this.spent = true;
    this.hold(null);
    this.on.cut(made);
  }

  private hold(guard: Guard | null): void {
    if (guard === this.guard) return;
    this.guard = guard;
    this.on.guard(guard, performance.now());
  }
}
