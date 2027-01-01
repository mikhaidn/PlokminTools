/** Somebody else's snowman, moving smoothly between the few times that he is heard of. Pure. */
import type { Pose } from './view.ts';

interface Spot {
  t: number;
  x: number;
  y: number;
  hx: number;
  hy: number;
}

/** Shown this much later than he was, so that there is usually something to go on to. */
const BEHIND = 110;
/** Without news he goes on like before for this long, and then he waits. */
const GUESS = 90;
/** Further than this in one go is not a movement. */
const JUMP = 6;
const KEPT = 12;

export class Echo {
  private spots: Spot[] = [];
  /** From their clock to this one, by whichever message was the quickest. */
  private offset = Infinity;

  /** `now` is this page's clock, and `t` in the spot theirs. */
  hear({ t, x, y, hx, hy }: Spot, now: number): void {
    const last = this.spots[this.spots.length - 1];
    // Clocks that start again are somebody who reloaded the page.
    if (last && t < last.t - 2000) this.forget();
    else if (last && t <= last.t) return;
    if (last && Math.hypot(x - last.x, y - last.y) > JUMP) this.forget();
    // It may creep up, in case the two clocks don't run alike.
    this.offset = Math.min(this.offset + 0.05, now - t);
    this.spots.push({ t, x, y, hx, hy });
    if (this.spots.length > KEPT) this.spots.shift();
  }

  private forget(): void {
    this.spots = [];
    this.offset = Infinity;
  }

  at(now: number): Pose | null {
    const { spots } = this;
    const last = spots[spots.length - 1];
    if (!last) return null;
    const t = now - this.offset - BEHIND;
    const next = spots.findIndex((s) => s.t > t);
    if (next === 0 || spots.length === 1) return { ...spots[0]!, vx: 0, vy: 0 };
    const [a, b] = next < 0 ? [spots[spots.length - 2]!, last] : [spots[next - 1]!, spots[next]!];
    const long = Math.max(1, b.t - a.t);
    const k = (Math.min(t, last.t + GUESS) - a.t) / long;
    const mix = (key: 'x' | 'y' | 'hx' | 'hy') => a[key] + (b[key] - a[key]) * k;
    const still = t > last.t + GUESS;
    return { x: mix('x'), y: mix('y'), hx: mix('hx'), hy: mix('hy'), vx: still ? 0 : ((b.x - a.x) / long) * 1000, vy: still ? 0 : ((b.y - a.y) / long) * 1000 };
  }
}
