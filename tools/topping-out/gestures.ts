/**
 * What thumbs on glass mean. Pure: points and times go in, hands on a controller come out.
 * Distances are CSS pixels, y grows downwards, and times are milliseconds on one clock.
 *
 * A gesture is only clear once it is under way, so what it means is dated back to when the thumb
 * began. The screen rewinds to that moment (rollback), and nobody waits for the recogniser.
 */
import { bit, clamp, REST, type Button, type Pad } from './rules.ts';

/** Which stream of a controller something belongs to. Each keeps its own order, so one can be dated back past another. */
export type Hand = 0 | 1 | 2;
export const STICK: Hand = 0;
export const BUTTONS_HAND: Hand = 1;
export const LEAP: Hand = 2;
export const HANDS: readonly Hand[] = [STICK, BUTTONS_HAND, LEAP];
export type Tell = (hand: Hand, pad: Pad, at: number) => void;

interface Point {
  x: number;
  y: number;
  t: number;
}

/** What hands differ in, in pixels. */
export const FEEL = {
  /** From standing still to flat out. Everything in between is a walk. */
  reach: 58,
  /** The same up and down. Further, because a thumb wanders that way while it goes left and right. */
  tall: 96,
  /** An upward swipe is a jump from here. */
  hop: 22,
  /** This long, it is a whole jump. A shorter one is a hop. */
  long: 54,
  /** On a button, this far is a swipe. */
  swipe: 15,
};
/** Slower than this is steering, in pixels a millisecond. */
const FLICK = { speed: 0.65, far: 11, over: 60 };
const LEAP_UP = { speed: 0.35, over: 160 };
/** Having turned this much over the last few pixels it is a circle in the making, unless it goes on up. */
const BENDS = { turn: 0.4, over: 14, until: 40 };
/** A swipe is over once it hasn't got any further for this long. */
const STILL = 50;
/** A jump let go before the feet leave the ground is a hop: 4 ticks. */
const HOP_MS = 34;
const JUMP_MS = 105;
/** Nearly the whole way round, in one go, and small. */
const CIRCLE = { turn: Math.PI * 1.65, over: 520, step: 4, least: 12, most: 90, sharp: 2 };
/** A thumb often goes on a little after its circle is done. */
const AFTER_CIRCLE = 150;
/** The most that a circle is dated back. */
const CIRCLE_BACK = 130;
const SLIDE_MS = 50;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const fine = (v: number) => {
  const k = clamp(Math.round(v * 20) / 20, -1, 1);
  return Math.abs(k) < 0.1 ? 0 : k;
};

/**
 * The left thumb is all movement: how far it is from where it landed is how fast you walk, a flick
 * is a dash, a swipe up is a jump, and a small circle is a slide out of a jump.
 */
export class MoveThumb {
  private readonly tell: Tell;
  private points: Point[] = [];
  /** Where the stick's middle is. It comes along behind the thumb. */
  private middle: { x: number; y: number } | null = null;
  /** After a jump the thumb is high up without meaning "up". */
  private spent = false;
  private leap: { from: number; top: number; last: number; pressed: number } | null = null;
  /** Things to let go of later. */
  private due: number | null = null;
  private turns: { by: number; far: number; from: Point }[] = [];
  private corner: Point | null = null;
  private heading: number | null = null;
  /** When the last circle was done. */
  private rounded = -Infinity;

  constructor(tell: Tell) {
    this.tell = tell;
  }

  /** Needs `wait` to be called now and then. */
  get busy(): boolean {
    return this.middle !== null || this.due !== null;
  }
  /** Where to draw the stick. */
  get at(): { middle: { x: number; y: number }; thumb: Point } | null {
    return this.middle && { middle: this.middle, thumb: this.points.at(-1)! };
  }

  down(x: number, y: number, t: number): void {
    this.points = [{ x, y, t }];
    this.middle = { x, y };
    this.spent = false;
    this.straighten();
  }

  move(x: number, y: number, t: number): void {
    if (!this.middle) return;
    this.wait(t);
    this.points = [...this.points.filter((p) => t - p.t <= CIRCLE.over), { x, y, t }];
    this.circle({ x, y, t });
    this.up(x, y, t);
    this.flick(x, y, t);

    const m = this.middle;
    m.x = clamp(m.x, x - FEEL.reach, x + FEEL.reach);
    m.y = clamp(m.y, y - FEEL.tall, this.spent ? Infinity : y + FEEL.tall);
    const high = (m.y - y) / FEEL.tall;
    if (high < 0.3) this.spent = false;
    this.tell(STICK, { ...REST, x: fine((x - m.x) / FEEL.reach), y: this.spent ? 0 : fine(high) }, t);
  }

  /** Time passes, whether or not the thumb moves. */
  wait(t: number): void {
    const still = this.points.at(-1);
    if (this.middle && still && t - still.t > STILL) this.stopped();
    if (this.leap && t - this.leap.last > STILL) this.endLeap(t);
    if (this.due !== null && t >= this.due) {
      this.tell(LEAP, REST, this.due);
      this.due = null;
    }
  }

  lift(t: number): void {
    if (!this.middle) return;
    this.stopped();
    if (this.leap) this.endLeap(t);
    this.middle = null;
    this.tell(STICK, REST, t);
  }

  private stopped(): void {
    const { x, y, t } = this.points.at(-1)!;
    if (!this.leap && this.points.length > 1) this.up(x, y, t, true);
  }

  /** Lets go of everything, the jump too. */
  drop(t: number): void {
    this.lift(t);
    this.due = null;
    this.tell(LEAP, REST, t);
  }

  private since(t: number, over: number): Point {
    return this.points.find((p) => t - p.t <= over)!;
  }

  private speed(t: number): { x: number; y: number } {
    const [from, to] = [this.since(t, 45), this.points.at(-1)!];
    const ms = Math.max(8, to.t - from.t);
    return { x: (to.x - from.x) / ms, y: (from.y - to.y) / ms };
  }

  /** A quick move sideways is all the way over at once, so turning round takes a twitch and not the whole width of the stick. */
  private flick(x: number, y: number, t: number): void {
    const from = this.since(t, FLICK.over);
    const [dx, dy] = [x - from.x, y - from.y];
    if (Math.abs(dx) < FLICK.far || Math.abs(dx) < Math.abs(dy) * 1.3 || this.speed(t).x * Math.sign(dx) < FLICK.speed) return;
    this.middle!.x = x - Math.sign(dx) * FEEL.reach;
  }

  /** `over`: the thumb has stopped, so whatever it was, it wasn't going to be a circle. */
  private up(x: number, y: number, t: number, over = false): void {
    if (this.leap) {
      if (y < this.leap.top) Object.assign(this.leap, { top: y, last: t });
      else if (y > this.leap.top + 6) this.endLeap(t);
      return;
    }
    // From the lowest it has been just now.
    const low = this.points.filter((p) => t - p.t <= LEAP_UP.over).reduce((a, b) => (b.y >= a.y ? b : a));
    const rise = low.y - y;
    if (t < this.rounded + AFTER_CIRCLE) return;
    if (!over && rise < BENDS.until && this.bending()) return;
    if (rise < FEEL.hop || rise < Math.abs(x - low.x) || (over ? rise / (this.points.at(-1)!.t - low.t) : this.speed(t).y) < LEAP_UP.speed) return;
    if (this.due !== null) {
      this.tell(LEAP, REST, low.t); // still holding the last one
      this.due = null;
    }
    const pressed = Math.max(low.t, t - 60);
    this.leap = { from: low.y, top: y, last: t, pressed };
    this.spent = true;
    this.tell(LEAP, { ...REST, b: bit('jump') }, pressed);
  }

  private endLeap(t: number): void {
    const { from, top, pressed } = this.leap!;
    this.leap = null;
    // The next swipe starts from here.
    this.points = this.points.slice(-1);
    if (from - top >= FEEL.long && t < pressed + JUMP_MS) this.due = pressed + JUMP_MS;
    else this.tell(LEAP, REST, from - top >= FEEL.long ? t : pressed + HOP_MS);
  }

  private bending(): boolean {
    let [turn, far] = [0, 0];
    for (const step of this.turns.toReversed()) {
      if (far >= BENDS.over) break;
      turn += step.by;
      far += step.far;
    }
    return Math.abs(turn) > BENDS.turn;
  }

  private straighten(): void {
    this.turns = [];
    this.corner = this.points.at(-1) ?? null;
    this.heading = null;
  }

  private circle(p: Point): void {
    const from = this.corner;
    const far = from ? Math.hypot(p.x - from.x, p.y - from.y) : 0;
    if (!from || far < CIRCLE.step) return;
    const heading = Math.atan2(p.y - from.y, p.x - from.x);
    const by = this.heading === null ? 0 : wrap(heading - this.heading);
    this.corner = p;
    this.heading = heading;
    // Going straight back is a dash the other way, and no part of a circle.
    if (Math.abs(by) > CIRCLE.sharp) this.turns = [];
    else this.turns.push({ by, far, from });
    this.turns = this.turns.filter((turn) => p.t - turn.from.t <= CIRCLE.over);
    const all = this.turns.reduce((sum, turn) => sum + turn.by, 0);
    if (Math.abs(all) < CIRCLE.turn) return;
    const start = this.turns[0]!.from.t;
    const part = this.turns.map((turn) => turn.from);
    const size = (values: number[]) => Math.max(...values) - Math.min(...values);
    const [wide, high] = [size(part.map((q) => q.x)), size(part.map((q) => q.y))];
    if (Math.min(wide, high) < CIRCLE.least || Math.max(wide, high) > CIRCLE.most || Math.min(wide, high) < Math.max(wide, high) * 0.4) return;

    // Clockwise rolls to the right, as a wheel does.
    const at = Math.max(start, p.t - CIRCLE_BACK);
    this.leap = null;
    this.rounded = p.t;
    this.tell(LEAP, { ...REST, cx: Math.sign(all), b: bit('slide') }, at);
    this.due = p.t + SLIDE_MS;
    this.points = [p];
    this.middle = { x: p.x, y: p.y };
    this.straighten();
  }
}

/** Held still for this long, it is a plain press. */
const PLAIN_MS = 110;
/** Heavy is a grab when it is only tapped, so it gets longer to be a tap. */
const GRAB_MS = 170;

/** The right thumb: four big buttons, each of which can be tapped, held, or swiped. Heavy, tapped, is a grab. */
export class PressThumb {
  private readonly tell: Tell;
  private readonly fingers = new Map<number, { button: Button; from: Point; said: boolean; aim: { x: number; y: number } }>();

  constructor(tell: Tell) {
    this.tell = tell;
  }

  get busy(): boolean {
    return this.fingers.size > 0;
  }
  /** What is down, and which way it has been swiped. */
  get held(): { button: Button; aim: { x: number; y: number } }[] {
    return [...this.fingers.values()].map(({ button, aim }) => ({ button, aim }));
  }

  down(id: number, button: Button, x: number, y: number, t: number): void {
    // A shield is up at once. Which way comes after.
    this.fingers.set(id, { button, from: { x, y, t }, said: button === 'shield', aim: { x: 0, y: 0 } });
    if (button === 'shield') this.say(t);
  }

  move(id: number, x: number, y: number, t: number): void {
    const f = this.fingers.get(id);
    if (!f) return;
    const [dx, dy] = [x - f.from.x, f.from.y - y];
    const far = Math.hypot(dx, dy);
    if (far < FEEL.swipe) return;
    f.aim = { x: fine(dx / far), y: fine(dy / far) };
    const at = f.said ? t : f.from.t;
    f.said = true;
    this.say(at);
  }

  wait(t: number): void {
    for (const f of this.fingers.values()) {
      if (f.said || t - f.from.t < (f.button === 'heavy' ? GRAB_MS : PLAIN_MS)) continue;
      f.said = true;
      this.say(f.from.t);
    }
  }

  lift(id: number, t: number): void {
    const f = this.fingers.get(id);
    if (!f) return;
    if (!f.said) {
      f.said = true;
      if (f.button === 'heavy') f.button = 'grab';
      this.say(f.from.t);
    }
    this.fingers.delete(id);
    this.say(t);
  }

  drop(t: number): void {
    this.fingers.clear();
    this.say(t);
  }

  private say(at: number): void {
    const down = [...this.fingers.values()].filter((f) => f.said);
    const aim = down.findLast((f) => f.aim.x || f.aim.y)?.aim ?? { x: 0, y: 0 };
    this.tell(BUTTONS_HAND, { ...REST, cx: aim.x, cy: aim.y, b: down.reduce((b, f) => b | bit(f.button), 0) }, at);
  }
}
