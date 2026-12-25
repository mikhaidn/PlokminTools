/**
 * How fast a hand moves without turning, such as a punch at the ball. A phone feels acceleration
 * and not place, and adding that up drifts within a second. So the sum leaks away quickly: it
 * catches a short push, and nothing slower. Pure, apart from what it remembers.
 */
import { rotate, type Quat, type V3 } from './quat.ts';

/** The sum loses most of itself in about this long. */
const LEAK_MS = 220;
/** Less than this is a hand that isn't quite still, in metres per second squared. */
const STILL = 1.2;
/** In a swing, the acceleration mostly comes from going round. By this many degrees per second it says nothing about a push. */
const TURNING = 500;
const FASTEST = 6;

export interface Felt {
  t: number;
  /** Degrees per second. */
  rate: number;
  q: Quat;
  /** `acceleration` and `accelerationIncludingGravity`, along the phone's own axes. */
  own: V3;
  all: V3;
}

export class PushMeter {
  private v: V3 = [0, 0, 0];
  private last: number | null = null;

  /** Metres per second: east, north, up. */
  feed({ t, rate, q, own, all }: Felt): V3 {
    const dt = this.last === null ? 0 : Math.min(50, Math.max(0, t - this.last));
    this.last = t;
    // Lying still, a phone feels the ground push it up. iPhones report everything the other way round.
    const up = rotate(q, [all[0] - own[0], all[1] - own[1], all[2] - own[2]])[2];
    const a = rotate(q, own);
    const trust = Math.max(0, 1 - rate / TURNING) * (Math.hypot(...a) < STILL ? 0 : 1) * Math.sign(up);
    const keep = Math.exp(-dt / LEAK_MS);
    const v = this.v.map((x, i) => x * keep + (a[i]! * trust * dt) / 1000);
    const over = Math.max(1, Math.hypot(...v) / FASTEST);
    this.v = [v[0]! / over, v[1]! / over, v[2]! / over];
    return this.v;
  }
}
