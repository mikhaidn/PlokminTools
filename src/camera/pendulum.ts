/**
 * Two hands around one thing that hangs from them, such as a putter: how far back it has swung,
 * and when it came through. Somebody faces the camera and swings across, to either side. How far
 * back counts, and not how fast, because a camera sees places well and speeds badly. That can also
 * be shown before it counts. Pure.
 */
import { between, SEEN, sizeOf, type Body, type Point } from './body.ts';
import { Calm, type Spot } from './swipe.ts';

export type Stroke =
  /** It came through where it had hung. `back` is how far back it was, in radians. */
  | { k: 'through'; at: number; back: number }
  /** It was only put back there, or came too slowly to tell the two apart. */
  | { k: 'eased'; at: number };

/** What the hands are doing: `none` can't be seen, `apart` don't hold anything, `rest` hold it still, and `back` is a swing that has begun. */
export type Holding = 'none' | 'apart' | 'rest' | 'back';

/** In upper bodies: hands this close hold the same thing, and this far apart they have let go. */
const [TOGETHER, APART] = [0.32, 0.55];
/**
 * Hands that begin to hold something that hangs are at least this far below the shoulders, and no
 * further to a side. They also stay where they are. The tracker likes to take one of two hands that
 * only hang there for the other one, or puts it somewhere in between, but never in the same place twice.
 */
const LOW = 0.3;
const MIDDLE = 0.22;
const STAYS = 0.07;
/** For this long, and in so many pictures. Letting go takes as long. */
const GRIP_MS = 280;
const GRIP_PICTURES = 4;
/** Hidden for this long, they aren't there. One often hides the other, and that is fine. */
const HIDDEN_MS = 600;

/** All angles in radians, from where it hangs. A swing begins beyond the first. */
const BACK = 0.12;
/** A step to the side shakes the arms as well. Less than the first is no swing, and neither is one while the shoulders go further than the second, in upper bodies. */
const LEAST = 0.18;
const SWAY = 0.3;
/** When somebody begins, it hangs about straight down. */
const PLUMB = 0.35;
/** Slower than this, in radians a second, is still. */
const SLOW = 0.4;
const STILL_MS = 280;
/** Where it hangs follows hands that sink or shift, softly. Somebody who holds it back to look how far that is means it, so further away it takes long. */
const SINK_MS = 300;
const MOVED_MS = 3000;
/** Back at where it hung, give or take this much of the swing: many stop there, where the ball would be. */
const THERE = 0.15;
/** How far back it was counts from the last moments before that. */
const TOP_MS = 500;
/** So much of the way back in a second is a swing through. Something that is put back slows down before it is there. */
const THROUGH = 2;
const SPEED_MS = 70;
/** The body may follow the arms, so where it leans holds from a little before the swing. */
const BEFORE_MS = 250;
const LEAN_MS = 130;
const SIZE_MS = 500;
const KEEP_MS = 900;

const soon = (ms: number, within: number) => 1 - Math.exp(-ms / within);

export class Pendulum {
  holding: Holding = 'none';
  /** How far the shoulders are to the right of where they were when it first hung still, in upper bodies. It stays as it is during a swing. */
  lean = 0;

  private calm = [new Calm(), new Calm()] as const;
  /** Where the shoulders are across the picture, in its heights, and how long an upper body is there. */
  private last: { at: number; angle: number; x: number; size: number } | null = null;
  /** From the left hand to the right one, for when only one of them can be seen. */
  private gap: Spot = { x: 0, y: 0 };
  private gripped = false;
  /** Since when, and in how many pictures, the hands have been together and still. */
  private taking: { since: number; pictures: number; left: Spot; right: Spot } | null = null;
  /** For how long, all in all, they have been apart since. */
  private parted = 0;
  private seenAt = -Infinity;
  /** The last moments: which way it hung, and where the shoulders were. */
  private past: { at: number; angle: number; lean: number }[] = [];
  /** Where it hangs and where the shoulders were then, or null before it has been still. */
  private rest: { angle: number; x: number } | null = null;
  private stillSince: number | null = null;
  /** The side that is back, 1 for the right. */
  private side: 1 | -1 = 1;

  /** Somebody begins anew: from where they next hold it still, they lean neither way. Until then they don't hold anything. */
  square(): void {
    this.drop('apart');
  }

  /** The hands are together, but not for long enough. */
  get settling(): boolean {
    return !this.ready && (this.gripped || (this.taking?.pictures ?? 0) > 1);
  }

  /** It hangs still, and may be swung. */
  get ready(): boolean {
    return this.gripped && this.rest !== null;
  }

  /** How far it has swung now, in radians: back is less than nothing. */
  get swing(): number {
    if (!this.rest || !this.last) return 0;
    const off = this.last.angle - this.rest.angle;
    // Until a swing begins, either side may turn out to be the back.
    return this.holding === 'back' ? -this.side * off : -Math.abs(off);
  }

  /** How far back it would count if it came through now, or null while it hangs. */
  get back(): number | null {
    return this.holding === 'back' ? this.top(this.last!.at) : null;
  }

  /** Call this with every picture, in order. */
  see(body: Body | null, at: number): Stroke | null {
    const size = body ? this.sizeOf(body, at) : 1;
    const middle = body && this.middle(body, size);
    if (!body || !middle) {
      if (at - this.seenAt > HIDDEN_MS) this.drop('none');
      return null;
    }
    this.seenAt = at;
    if (!this.grip(body, middle, at)) return null;

    const { last } = this;
    const { x: stands } = between(body.shoulders);
    const ms = last ? at - last.at : Infinity;
    if (ms <= 0) return null;
    const fresh = !last || ms > HIDDEN_MS;
    if (fresh) this.calm = [new Calm(), new Calm()];
    const seconds = fresh ? 1 : ms / 1000;
    const [x, y] = [this.calm[0].next(middle.x, seconds), this.calm[1].next(middle.y, seconds)];
    const angle = Math.atan2(x, Math.max(0.05, -y));
    this.last = { at, angle, x: fresh ? stands : last.x + soon(ms, LEAN_MS) * (stands - last.x), size };
    if (fresh) this.past = [];
    this.past.push({ at, angle, lean: this.leaning() });
    while (this.past[0]!.at < at - KEEP_MS) this.past.shift();
    if (fresh) return null;
    this.stillSince = Math.abs(this.speed()) < SLOW ? (this.stillSince ?? at) : null;
    return this.follow(at, ms);
  }

  // ---------- Inside ----------

  private follow(at: number, ms: number): Stroke | null {
    const now = this.last!;
    const still = this.stillSince === null ? 0 : at - this.stillSince;
    if (!this.rest) {
      if (still < STILL_MS || Math.abs(now.angle) > PLUMB) return null;
      this.rest = { angle: now.angle, x: now.x };
      this.past = this.past.slice(-1).map((p) => ({ ...p, lean: 0 }));
    }
    const { rest } = this;
    const off = now.angle - rest.angle;
    if (still > MOVED_MS && Math.abs(now.angle) < PLUMB) {
      rest.angle += soon(ms, SINK_MS) * off;
      if (Math.abs(off) < BACK) this.holding = 'rest';
    } else if (this.holding === 'rest' && still) rest.angle += soon(ms, SINK_MS) * off;

    if (this.holding === 'rest') {
      this.lean = this.leaning();
      if (Math.abs(off) < BACK) return null;
      this.holding = 'back';
      this.side = off > 0 ? 1 : -1;
      this.lean = (this.past.findLast((p) => p.at <= at - BEFORE_MS) ?? this.past[0])?.lean ?? this.lean;
      return null;
    }
    const top = this.top(at);
    if (this.side * off > THERE * top) return null;
    const through = -this.side * this.speed() > THROUGH * top;
    const walked = Math.abs(this.leaning() - this.lean) > SWAY;
    this.holding = 'rest';
    if (top < LEAST || walked) return null;
    if (!through) return { k: 'eased', at };
    // Wherever it goes now, it isn't the next swing.
    this.rest = this.stillSince = null;
    return { k: 'through', at, back: top };
  }

  /** The furthest back of the last moments. */
  private top(at: number): number {
    const { rest, side } = this;
    return Math.max(BACK, ...this.past.filter((p) => p.at >= at - TOP_MS).map((p) => side * (p.angle - rest!.angle)));
  }

  /** Radians a second to the right. */
  private speed(): number {
    const now = this.past.at(-1)!;
    const from = this.past.findLast((p) => p.at <= now.at - SPEED_MS) ?? this.past[0]!;
    return from === now ? Infinity : ((now.angle - from.angle) * 1000) / (now.at - from.at);
  }

  /** How long the upper body is, which changes slowly if at all. */
  private sizeOf(body: Body, at: number): number {
    const [now, last] = [sizeOf(body), this.last];
    return last ? last.size + soon(Math.max(0, at - last.at), SIZE_MS) * (now - last.size) : now;
  }

  /** Between the hands, in upper bodies from between the shoulders in the same picture. So it makes no difference where somebody steps. */
  private middle({ hands: [left, right], shoulders }: Body, size: number): Spot | null {
    const from = between(shoulders);
    const place = (p: Point): Spot => ({ x: (p.x - from.x) / size, y: (from.y - p.y) / size });
    const [a, b] = [place(left), place(right)];
    if (left.seen >= SEEN && right.seen >= SEEN) {
      this.gap = { x: b.x - a.x, y: b.y - a.y };
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
    // Alone, a hand holds nothing yet.
    if (!this.gripped || (left.seen < SEEN && right.seen < SEEN)) return null;
    const [one, sign] = left.seen >= SEEN ? [a, 0.5] : [b, -0.5];
    return { x: one.x + sign * this.gap.x, y: one.y + sign * this.gap.y };
  }

  private leaning(): number {
    return this.rest && this.last ? (this.last.x - this.rest.x) / this.last.size : 0;
  }

  /** Whether the hands hold it. */
  private grip({ hands }: Body, middle: Spot, at: number): boolean {
    const { gap } = this;
    const far = Math.hypot(gap.x, gap.y);
    const both = hands.every((p) => p.seen >= SEEN);
    if (this.gripped) {
      // A picture in between that says otherwise only sets it back.
      if (both) this.parted = Math.max(0, this.parted + (far > APART ? 1 : -1) * Math.min(at - (this.last?.at ?? at), 100));
      if (this.parted > GRIP_MS) this.drop('apart');
      return this.gripped;
    }
    this.holding = 'apart';
    const left = { x: middle.x - gap.x / 2, y: middle.y - gap.y / 2 };
    const right = { x: middle.x + gap.x / 2, y: middle.y + gap.y / 2 };
    const stays = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y) < STAYS;
    if (!both || far > TOGETHER || middle.y > -LOW || Math.abs(middle.x) > MIDDLE) this.taking = null;
    else {
      const was = this.taking;
      const same = was && stays(was.left, left) && stays(was.right, right);
      this.taking = { since: same ? was.since : at, pictures: same ? was.pictures + 1 : 1, left, right };
    }
    if (!this.taking || this.taking.pictures < GRIP_PICTURES || at - this.taking.since < GRIP_MS) return false;
    this.gripped = true;
    this.taking = null;
    this.parted = 0;
    this.holding = 'rest';
    return true;
  }

  private drop(to: 'none' | 'apart'): void {
    this.gripped = false;
    this.holding = to;
    this.last = this.rest = this.stillSince = null;
    this.taking = null;
    this.parted = 0;
    this.past = [];
    this.lean = 0;
  }
}

/** Whether anybody could see the hands of somebody who lets them hang. */
export const handsSeen = (b: Body | null): boolean => !!b && b.hands.some((p) => p.seen >= SEEN && p.y < 1);
