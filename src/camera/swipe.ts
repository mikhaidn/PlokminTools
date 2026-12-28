/**
 * Hands as blades. Where a hand is comes in arm's reach of its owner's shoulders, not in pixels, so
 * it makes no difference how far away somebody stands, how tall they are, or whether they lean. Pure.
 */
import { between, SEEN, sizeOf, type Body, type Point } from './body.ts';

export interface Spot {
  /** From between the shoulders, in lengths of the upper body: right and up. An arm reaches about 1.6. */
  x: number;
  y: number;
}
export interface Swipe {
  hand: 0 | 1;
  from: Spot;
  to: Spot;
  /** When each was seen, on the page's clock. */
  since: number;
  at: number;
}
export interface Hands {
  /** Where each hand is, or null while it can't be seen. */
  spots: readonly [Spot | null, Spot | null];
  /** What moved fast enough to cut since the last picture. */
  swipes: Swipe[];
}

/** In upper bodies a second, which are half a metre. A lazy wave stays under it. */
const STARTS = 2.4;
const STOPS = 1.5;
/** Nobody is this fast: the tracker took something else for the hand. */
const IMPOSSIBLE = 32;
/** A fast hand is a blur and can go missing for a few pictures. For this long, it went straight from one place to the other. */
const BRIDGE_MS = 220;
/** The body itself is followed slowly, or every swing that shakes the shoulders would bend the blade. */
const BODY_MS = 350;

/** Takes the shiver out of a hand that is held still, and leaves a fast one alone. After the "one euro" filter by Casiez, Roussel and Vogel. */
export class Calm {
  private last: { v: number; speed: number } | null = null;

  next(v: number, seconds: number): number {
    if (!this.last) this.last = { v, speed: 0 };
    const mix = (hertz: number) => 1 / (1 + 1 / (2 * Math.PI * hertz * seconds));
    const speed = this.last.speed + mix(2) * ((v - this.last.v) / seconds - this.last.speed);
    const calm = this.last.v + mix(1.5 + 2.5 * Math.abs(speed)) * (v - this.last.v);
    this.last = { v: calm, speed };
    return calm;
  }
}

interface Hand {
  x: Calm;
  y: Calm;
  spot: Spot;
  at: number;
  cutting: boolean;
}

export class Swipes {
  private frame: { x: number; y: number; size: number; at: number } | null = null;
  private readonly hands: (Hand | null)[] = [null, null];

  /** Call this with every picture, in order. */
  see(body: Body | null, at: number): Hands {
    if (!body) return { spots: [null, null], swipes: [] };
    const middle = between(body.shoulders);
    const now = { ...middle, size: sizeOf(body), at };
    // Somebody who was away for a while may be somewhere else entirely.
    if (!this.frame || at - this.frame.at > 1000) this.frame = now;
    else {
      const part = 1 - Math.exp((this.frame.at - at) / BODY_MS);
      const glide = (a: number, b: number) => a + part * (b - a);
      this.frame = { x: glide(this.frame.x, now.x), y: glide(this.frame.y, now.y), size: glide(this.frame.size, now.size), at };
    }
    const swipes: Swipe[] = [];
    const spots = body.hands.map((p, side) => this.follow(side as 0 | 1, p, at, swipes)) as [Spot | null, Spot | null];
    return { spots, swipes };
  }

  /** Between the shoulders and how long the upper body is, in heights of the picture: what everything is measured from. */
  get measure(): { readonly x: number; readonly y: number; readonly size: number } | null {
    return this.frame;
  }

  /** Any point of the body in the same measure, to draw it. */
  place(p: { x: number; y: number }): Spot {
    const { x, y, size } = this.frame!;
    return { x: (p.x - x) / size, y: (y - p.y) / size };
  }

  private follow(side: 0 | 1, p: Point, at: number, swipes: Swipe[]): Spot | null {
    const before = this.hands[side];
    if (p.seen < SEEN) return null;
    const raw = this.place(p);
    const ms = before ? at - before.at : Infinity;
    if (!before || ms > BRIDGE_MS || ms <= 0) {
      const [x, y] = [new Calm(), new Calm()];
      const spot = { x: x.next(raw.x, 1), y: y.next(raw.y, 1) };
      this.hands[side] = { x, y, spot, at, cutting: false };
      return spot;
    }
    if (Math.hypot(raw.x - before.spot.x, raw.y - before.spot.y) / (ms / 1000) > IMPOSSIBLE) return null;
    const spot = { x: before.x.next(raw.x, ms / 1000), y: before.y.next(raw.y, ms / 1000) };
    const speed = Math.hypot(spot.x - before.spot.x, spot.y - before.spot.y) / (ms / 1000);
    const cutting = speed > (before.cutting ? STOPS : STARTS);
    if (cutting) swipes.push({ hand: side, from: before.spot, to: spot, since: before.at, at });
    this.hands[side] = { ...before, spot, at, cutting };
    return spot;
  }
}

/** Both hands above the head: a way to say yes from across the room. */
export const handsUp = (b: Body | null): boolean => !!b && b.wrists.every((w) => w.seen >= SEEN && w.y < b.head.y - 0.1 * sizeOf(b));
