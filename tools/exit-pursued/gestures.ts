/**
 * What thumbs on glass mean. Pure: points and times go in, parts of a controller come out.
 * Distances are CSS pixels, y grows downwards, and times are milliseconds on one clock.
 *
 * The left thumb is the feet: slide a little to walk, further to run, swipe up to jump, down to duck
 * and crawl. The right
 * thumb is the blade: it is held where the thumb is, a tap lunges there, a flick sideways throws, and
 * so does a tap on the button for it. What a gesture means is dated back to when it began, and rollback on the screen does the rest.
 */
import { bit, clamp, HIGH, LOW, MID, REST, WALKS, type Button, type Guard, type Hand, type Pad } from './rules.ts';

export const FEET: Hand = 0;
export const BLADE: Hand = 1;
export const LEAP: Hand = 2;
export type Tell = (hand: Hand, pad: Pad, at: number) => void;

interface Point {
  x: number;
  y: number;
  t: number;
}

/**
 * Further than `dead` from the middle is walking that way, further than `run` is running. The middle
 * comes along behind, `reach` away at most. Going back to less takes `slack` more, so nothing flickers.
 */
const SLIDE = { dead: 16, run: 38, reach: 46, slack: 5 };
/** This far, this quickly, and more up or down than sideways. */
const SWIPE = { far: 24, over: 170 };
/** Back up by this much, and they stand again. */
const RISE = 24;
const PRESS_MS = 70;
/** Shorter than this and in one place, it was a tap. */
const TAP = { ms: 210, still: 16 };
const FLICK = { far: 30, over: 220, slant: 1.1 };
/** How far past the line between two heights a thumb goes before the blade follows, as a part of the whole. */
const STICKY = 0.035;

const press = (b: Button, x = 0): Pad => ({ ...REST, x, b: bit(b) });

/** Buttons that let go of themselves. */
class Later {
  private due: { hand: Hand; at: number } | null = null;
  private readonly tell: Tell;
  constructor(tell: Tell) {
    this.tell = tell;
  }
  get busy(): boolean {
    return this.due !== null;
  }
  press(hand: Hand, pad: Pad, at: number): void {
    // Still down from the last one: let go of that first, or this one isn't a new press.
    if (this.due) this.tell(hand, REST, at);
    this.tell(hand, pad, at);
    this.due = { hand, at: at + PRESS_MS };
  }
  wait(t: number): void {
    if (!this.due || t < this.due.at) return;
    this.tell(this.due.hand, REST, this.due.at);
    this.due = null;
  }
  drop(): void {
    this.due = null;
  }
}

export class FeetThumb {
  private readonly tell: Tell;
  private readonly later: Later;
  private middle: number | null = null;
  /** Which way, and how fast. */
  private pace = 0;
  private points: Point[] = [];
  private from = { x: 0, y: 0 };
  /** The lowest a ducking thumb has been. */
  private low: number | null = null;
  /** The highest it has been since a jump. That swipe isn't another one until the thumb comes back. */
  private top: number | null = null;

  constructor(tell: Tell) {
    this.tell = tell;
    this.later = new Later(tell);
  }

  get busy(): boolean {
    return this.later.busy;
  }
  /** Where to draw it: where it came down, and which way it is going. */
  get at(): { x: number; y: number; pace: number; ducking: boolean } | null {
    return this.middle === null ? null : { x: this.from.x, y: this.from.y, pace: this.pace, ducking: this.low !== null };
  }

  private paced(off: number): number {
    const [way, far] = [Math.sign(off), Math.abs(off)];
    const now = this.pace * way;
    if (far > SLIDE.run - (now === 1 ? SLIDE.slack : 0)) return way;
    return far > SLIDE.dead - (now > 0 ? SLIDE.slack : 0) ? way * WALKS : 0;
  }

  down(x: number, y: number, t: number): void {
    this.middle = x;
    this.pace = 0;
    this.from = { x, y };
    this.points = [{ x, y, t }];
    this.low = this.top = null;
  }

  move(x: number, y: number, t: number): void {
    if (this.middle === null) return;
    this.later.wait(t);
    this.points = [...this.points.filter((p) => t - p.t <= SWIPE.over), { x, y, t }];
    this.middle = clamp(this.middle, x - SLIDE.reach, x + SLIDE.reach);
    this.pace = this.paced(x - this.middle);
    this.tell(FEET, { ...REST, x: this.pace }, t);

    if (this.low !== null) {
      this.low = Math.max(this.low, y);
      if (y < this.low - RISE) this.stand(t);
      return;
    }
    const top = this.points.reduce((a, b) => (b.y <= a.y ? b : a));
    const bottom = this.points.reduce((a, b) => (b.y >= a.y ? b : a));
    const [up, down] = [bottom.y - y, y - top.y];
    if (this.top !== null) {
      this.top = Math.min(this.top, y);
      if (y > this.top + 10) this.top = null;
      this.points = [{ x, y, t }];
    } else if (up > SWIPE.far && up > Math.abs(x - bottom.x) * 0.8) {
      this.later.press(LEAP, press('jump'), bottom.t);
      this.top = y;
    } else if (down > SWIPE.far && down > Math.abs(x - top.x) * 0.8) {
      this.later.drop();
      this.tell(LEAP, press('duck'), top.t);
      this.low = y;
    }
  }

  wait(t: number): void {
    this.later.wait(t);
  }

  private stand(t: number): void {
    this.low = null;
    this.points = this.points.slice(-1);
    this.tell(LEAP, REST, t);
  }

  lift(t: number): void {
    if (this.low !== null) this.stand(t);
    this.middle = null;
    this.pace = 0;
    this.tell(FEET, REST, t);
  }

  /** Lets go of everything. */
  drop(t: number): void {
    this.lift(t);
    this.later.drop();
    this.tell(LEAP, REST, t);
  }
}

export class BladeThumb {
  private readonly tell: Tell;
  private readonly later: Later;
  private finger: { id: number; from: Point; far: number; points: Point[]; thrown: boolean } | null = null;
  guard: Guard = MID;

  constructor(tell: Tell) {
    this.tell = tell;
    this.later = new Later(tell);
  }

  get busy(): boolean {
    return this.later.busy;
  }
  get held(): boolean {
    return this.finger !== null;
  }

  /** `high` is how far down the thumb is, from 0 at the top to 1. A second finger takes over from the first. */
  down(id: number, x: number, y: number, high: number, t: number): void {
    this.finger = { id, from: { x, y, t }, far: 0, points: [{ x, y, t }], thrown: false };
    this.hold(high < 1 / 3 ? HIGH : high < 2 / 3 ? MID : LOW, t);
  }

  move(id: number, x: number, y: number, high: number, t: number): void {
    const f = this.finger;
    if (f?.id !== id || f.thrown) return;
    f.far = Math.max(f.far, Math.hypot(x - f.from.x, y - f.from.y));
    f.points = [...f.points.filter((p) => t - p.t <= FLICK.over), { x, y, t }];
    const start = f.points[0]!;
    const [dx, dy] = [Math.abs(x - start.x), Math.abs(y - start.y)];
    if (dx > FLICK.far && dx > dy * FLICK.slant) {
      f.thrown = true;
      this.press('throw', start.t);
      return;
    }
    // Between a third and the next it stays as it was.
    const edge = this.guard === HIGH ? [-1, 1 / 3] : this.guard === MID ? [1 / 3, 2 / 3] : [2 / 3, 2];
    if (high < edge[0]! - STICKY || high > edge[1]! + STICKY) this.hold(high < 1 / 3 ? HIGH : high < 2 / 3 ? MID : LOW, t);
  }

  /** The button for it, at the height the blade is held. */
  toss(t: number): void {
    this.press('throw', t);
  }

  lift(id: number, t: number): void {
    const f = this.finger;
    if (f?.id !== id) return;
    this.finger = null;
    if (!f.thrown && t - f.from.t < TAP.ms && f.far < TAP.still) this.press('lunge', f.from.t);
  }

  wait(t: number): void {
    this.later.wait(t);
  }

  drop(t: number): void {
    this.finger = null;
    this.later.drop();
    this.tell(BLADE, REST, t);
  }

  private hold(guard: Guard, t: number): void {
    this.guard = guard;
    this.tell(BLADE, { ...REST, g: guard }, t);
  }

  private press(button: 'lunge' | 'throw', at: number): void {
    this.later.press(BLADE, { ...REST, g: this.guard, b: bit(button) }, at);
  }
}
