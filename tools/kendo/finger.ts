/** A finger as the sword, on a phone's pad or on the dojo itself: swipes cut, and resting guards. */
import type { SwipePoint } from '../../src/motion/swing.ts';
import type { Area } from '../../src/motion/touch.ts';
import { cutFromSwipe, type CutMade, type Guard } from './blade.ts';

/** A finger that rests this long is a guard, not the start of a swipe. */
const REST_MS = 110;

/** The top third covers the head; below it, the side the finger is on. */
export const guardAt = ({ x, y }: Pick<SwipePoint, 'x' | 'y'>, pad: Area): Guard => (y < pad.top + pad.height / 3 ? 'head' : x < pad.left + pad.width / 2 ? 'left' : 'right');

export class FingerSword {
  private guard: Guard | null = null;
  private resting: ReturnType<typeof setTimeout> | undefined;
  private readonly on: { cut(made: CutMade): void; guard(guard: Guard | null, t: number): void };

  constructor(on: FingerSword['on']) {
    this.on = on;
  }

  stroke(points: readonly SwipePoint[], pad: Area, done: boolean): void {
    const [first, last] = [points[0]!, points.at(-1)!];
    const size = Math.min(pad.width, pad.height);
    if (points.length === 1 && !done) {
      clearTimeout(this.resting);
      this.resting = setTimeout(() => this.hold(guardAt(first, pad)), REST_MS);
    }
    if (Math.hypot(last.x - first.x, last.y - first.y) > size * 0.06) clearTimeout(this.resting);
    if (!done) return;
    clearTimeout(this.resting);
    this.hold(null);
    const made = cutFromSwipe(points, size);
    if (made) this.on.cut(made);
  }

  private hold(guard: Guard | null): void {
    if (guard === this.guard) return;
    this.guard = guard;
    this.on.guard(guard, performance.now());
  }
}
