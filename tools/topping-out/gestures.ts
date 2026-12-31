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
  /** Diagonally down, this far is a slide. */
  slide: 22,
  /** On a button, this far is a swipe. */
  swipe: 15,
};
/** Slower than this is steering, in pixels a millisecond. */
const FLICK = { speed: 0.65, far: 11, over: 60 };
const LEAP_UP = { speed: 0.35, over: 160 };
/** A swipe is over once it hasn't got any further for this long. */
const STILL = 50;
/** A jump let go before the feet leave the ground is a hop: 4 ticks. */
const HOP_MS = 34;
const JUMP_MS = 105;
/** Diagonally down, in degrees below sideways: flatter is a dash, steeper is ducking or falling faster. */
const SLOPE = { flat: 31, steep: 70, speed: 0.5, over: 140 };
/** Whoever has just gone one way and back is dancing. Their thumb wanders up and down too, so for a while a swipe has to be clearer. */
const DANCE = { back: 12, over: 300, longer: 1.7, flat: 42 };
const SLIDE_MS = 50;

const fine = (v: number) => {
  const k = clamp(Math.round(v * 20) / 20, -1, 1);
  return Math.abs(k) < 0.1 ? 0 : k;
};

/**
 * The left thumb is all movement: how far it is from where it landed is how fast you walk, a flick
 * is a dash, a swipe up is a jump, and a swipe diagonally down is a slide along the ground, at that angle.
 */
export class MoveThumb {
  /** Whether a swipe up is a jump. Without it, up is only up. */
  leaps = true;
  private readonly tell: Tell;
  private points: Point[] = [];
  /** Where the stick's middle is. It comes along behind the thumb. */
  private middle: { x: number; y: number } | null = null;
  /** What the stick said last. */
  private lean = 0;
  private rise = 0;
  /** After a jump the thumb is high up without meaning "up". */
  private spent = false;
  private leap: { from: number; top: number; last: number; pressed: number } | null = null;
  /** Things to let go of later. */
  private due: number | null = null;
  /** Which way this swipe has already slid. One swipe is one slide. */
  private slid: 1 | -1 | 0 = 0;
  /** Which way it goes sideways, how far it has got, and since when it has been coming back from there. */
  private swing = { way: 0, x: 0, turned: -Infinity };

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
    this.slid = this.lean = this.rise = 0;
    this.swing = { way: 0, x, turned: -Infinity };
  }

  move(x: number, y: number, t: number): void {
    if (!this.middle) return;
    this.wait(t);
    this.points = [...this.points.filter((p) => t - p.t <= LEAP_UP.over), { x, y, t }];
    this.sway(x, t);
    this.up(x, y, t);
    this.slope(x, y, t);
    this.flick(x, y, t);

    const m = this.middle;
    m.x = clamp(m.x, x - FEEL.reach, x + FEEL.reach);
    m.y = clamp(m.y, y - FEEL.tall, this.spent ? Infinity : y + FEEL.tall);
    const high = (m.y - y) / FEEL.tall;
    if (high < 0.3) this.spent = false;
    this.lean = fine((x - m.x) / FEEL.reach);
    this.rise = this.spent ? 0 : fine(high);
    this.tell(STICK, { ...REST, x: this.lean, y: this.rise }, t);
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
    this.slid = 0;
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
    // Thumbs don't go back to the middle first, as a stick has to, so this says it for them.
    if (this.lean * Math.sign(dx) < 0.95) this.tell(STICK, { ...REST, y: this.rise }, t);
    this.middle!.x = x - Math.sign(dx) * FEEL.reach;
  }

  /** `over`: the thumb has stopped, so the speed that counts is that of the whole swipe. */
  private up(x: number, y: number, t: number, over = false): void {
    if (!this.leaps) return;
    if (this.leap) {
      if (y < this.leap.top) Object.assign(this.leap, { top: y, last: t });
      else if (y > this.leap.top + 6) this.endLeap(t);
      return;
    }
    // From the lowest it has been just now.
    const low = this.points.filter((p) => t - p.t <= LEAP_UP.over).reduce((a, b) => (b.y >= a.y ? b : a));
    const rise = low.y - y;
    if (rise < FEEL.hop * (this.dancing(t) ? DANCE.longer : 1) || rise < Math.abs(x - low.x) || (over ? rise / (this.points.at(-1)!.t - low.t) : this.speed(t).y) < LEAP_UP.speed) return;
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

  private sway(x: number, t: number): void {
    const s = this.swing;
    if (!s.way) s.way = Math.abs(x - s.x) > DANCE.back ? Math.sign(x - s.x) : 0;
    if (!s.way) return;
    if ((x - s.x) * s.way > 0) s.x = x;
    else if ((s.x - x) * s.way > DANCE.back) this.swing = { way: -s.way, x, turned: t };
  }

  private dancing(t: number): boolean {
    return t - this.swing.turned < DANCE.over;
  }

  /** Diagonally down, in one go. */
  private slope(x: number, y: number, t: number): void {
    const last = this.points.at(-2);
    if (!last) return;
    if (this.slid) {
      // Until it turns back.
      if ((x - last.x) * this.slid < -1 || y < last.y - 1) this.slid = 0;
      return;
    }
    const side = x < last.x ? -1 : 1;
    let from = this.points.at(-1)!;
    for (const p of this.points.toReversed()) {
      if (t - p.t > SLOPE.over || (from.x - p.x) * side < -0.7 || from.y - p.y < -0.7) break;
      from = p;
    }
    const [dx, dy] = [(x - from.x) * side, y - from.y];
    const far = Math.hypot(dx, dy);
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    const { x: vx, y: vy } = this.speed(t);
    const dancing = this.dancing(t);
    if (far < FEEL.slide * (dancing ? DANCE.longer : 1) || angle < (dancing ? DANCE.flat : SLOPE.flat) || angle > SLOPE.steep || Math.hypot(vx, vy) < SLOPE.speed) return;
    this.slid = side;
    this.leap = null;
    this.tell(LEAP, { ...REST, cx: (side * dx) / far, cy: -dy / far, b: bit('slide') }, from.t);
    this.due = t + SLIDE_MS;
  }
}

/** Held still for this long, it is a plain press. */
const PLAIN_MS = 110;
/** Heavy is a grab when it is only tapped, so it gets longer to be a tap. */
const GRAB_MS = 170;

/** Jump let go of before this was a tap, which is a hop. */
const TAP_MS = 110;
/** What these mean doesn't depend on what the finger does next, so they count at once. Which way comes after. */
const AT_ONCE: ReadonlySet<Button> = new Set<Button>(['shield', 'grab', 'jump']);

/** The right thumb: big buttons, each of which can be tapped, held, or swiped. Heavy, tapped, is a grab. */
export class PressThumb {
  /** Whether Hit, swiped, is a heavy hit. */
  heavySwipe = false;
  private readonly tell: Tell;
  /** `key` is what is under the finger, and `button` what it has turned out to mean. */
  private readonly fingers = new Map<number, { key: Button; button: Button; from: Point; said: boolean; aim: { x: number; y: number } }>();

  constructor(tell: Tell) {
    this.tell = tell;
  }

  get busy(): boolean {
    return this.fingers.size > 0;
  }
  /** What is down, and which way it has been swiped. */
  get held(): { button: Button; aim: { x: number; y: number } }[] {
    return [...this.fingers.values()].map(({ key, aim }) => ({ button: key, aim }));
  }

  down(id: number, button: Button, x: number, y: number, t: number): void {
    this.fingers.set(id, { key: button, button, from: { x, y, t }, said: AT_ONCE.has(button), aim: { x: 0, y: 0 } });
    // A jump goes its own way, so that letting go of it can be dated back past the other buttons.
    if (button === 'jump') this.tell(LEAP, { ...REST, b: bit('jump') }, t);
    else if (AT_ONCE.has(button)) this.say(t);
  }

  move(id: number, x: number, y: number, t: number): void {
    const f = this.fingers.get(id);
    if (!f || f.button === 'jump') return;
    const [dx, dy] = [x - f.from.x, f.from.y - y];
    const far = Math.hypot(dx, dy);
    if (far < FEEL.swipe) return;
    f.aim = { x: fine(dx / far), y: fine(dy / far) };
    const at = f.said ? t : f.from.t;
    if (!f.said && f.button === 'hit' && this.heavySwipe) f.button = 'heavy';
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
    if (f.button === 'jump') this.tell(LEAP, REST, t - f.from.t < TAP_MS ? f.from.t + HOP_MS : t);
    else this.say(t);
  }

  drop(t: number): void {
    if ([...this.fingers.values()].some((f) => f.button === 'jump')) this.tell(LEAP, REST, t);
    this.fingers.clear();
    this.say(t);
  }

  private say(at: number): void {
    const down = [...this.fingers.values()].filter((f) => f.said && f.button !== 'jump');
    const aim = down.findLast((f) => f.aim.x || f.aim.y)?.aim ?? { x: 0, y: 0 };
    this.tell(BUTTONS_HAND, { ...REST, cx: aim.x, cy: aim.y, b: down.reduce((b, f) => b | bit(f.button), 0) }, at);
  }
}
