/**
 * A bare hand that takes something, holds it, and flings it away. Closing the hand takes it, and so
 * does staying at it for a while. Letting go in the middle of a throw is too fast for any camera, so
 * the arm says when it left. After a gentle swing the hand is asked whether it did: one that is still
 * closed was only practising. Nobody whips their arm like that to keep something. Pure: it sees bodies, and is told what the fingers do (grips.ts).
 */
import { between, SEEN, sizeOf, type Body, type Point } from './body.ts';
import { Burst, type Dash } from './burst.ts';
import { Swipes, type Spot } from './swipe.ts';

export type Side = 0 | 1;
export interface Fling {
  /** When the hand came through, on the clock of the pictures. */
  at: number;
  /** 0 to 1. */
  power: number;
  hand: Side;
  /** Which way the hand went: 1 is to the right of the screen. */
  way: 1 | -1;
  /** Up or down on its way: 0 is level, and 1 is halfway to straight up. */
  climb: number;
}
export type Deed =
  | { k: 'took'; what: number; hand: Side }
  /** The hand opened without a throw. */
  | { k: 'dropped' }
  /** A throw that kept hold of it. */
  | { k: 'kept' }
  | ({ k: 'flung' } & Fling);

/** All in upper bodies, and upper bodies a second. */
const NEAR = 0.36;
/** A hand this close is looked at, to see it close. */
const NEARLY = 0.6;
const DWELL_MS = 1000;
/** Fingers can't be seen on a hand that is faster than this. */
const BLUR = 2.6;
const [STARTS, LEAST] = [3.2, 4];
const [NONE, FULL] = [2.5, 17];
const FAR = 0.55;
/** So much of the way is sideways, and so much of it gets somewhere. */
const ACROSS = 0.4;
const STRAIGHT = 0.75;
/** A backhand starts in front of the body and goes outwards, and a forehand starts out there. Reaching back for one looks like a slow one of the other. */
const [INSIDE, OUTSIDE] = [0.5, 0.65];
/** How long the fingers have to say that it is still there, and the arm to follow a wind-up with the real one. */
const WAIT_MS = 300;
const WAIT_UNFELT_MS = 180;
/** From this power on it is a throw, whatever the fingers say. They often stay half closed. */
const MEANT = 0.35;
const WAIT_MEANT_MS = 60;
/** A hand has to be open for this long to put something back. A single look can be wrong. */
const OPEN_MS = 300;
/** The aim holds still while the arm moves, and for this long after. */
const CALM = 1.3;
const CALM_MS = 420;
const LEAN_MS = 110;
/** Somebody out of sight for this long isn't holding anything. */
const GONE_MS = 3000;
const LOST_MS = 220;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);

interface Arm {
  spot: Spot;
  at: number;
  speed: number;
  point: Point;
}

export class Grab {
  /** What there is to take, from between the shoulders: right and up. */
  offers: readonly Spot[] = [];
  /** Larger for a camera that sees badly. */
  reach = 1;
  /** Whether anybody looks at the fingers at all. */
  feels = false;
  held: { hand: Side; what: number } | null = null;
  /** How far the body has moved to the right since the hand closed. */
  lean = 0;
  /** The hand that is about to take something, and how much of the wait is over. */
  nearing: { hand: Side; what: number; part: number } | null = null;

  private readonly hands = new Swipes();
  private readonly arms: (Arm | null)[] = [null, null];
  private readonly burst = new Burst(STARTS);
  private pending: { dash: Dash; fling: Fling; known: number } | null = null;
  private stay: { hand: Side; what: number; since: number } | null = null;
  /** Where the body is, in heights of the picture, and where it was when the hand closed. */
  private middle: { x: number; size: number; at: number } | null = null;
  private from = 0;
  private busyAt = -Infinity;
  private seenAt = 0;
  /** The hand was seen closed since it took it, and then only open since. */
  private closed = false;
  private openSince: number | null = null;
  /** Looks that didn't find a hand after a throw. */
  private blind = 0;

  /** Any point of the body, from between the shoulders. Only after a picture with somebody in it. */
  place(p: { x: number; y: number }): Spot {
    return this.hands.place(p);
  }

  /** Forgets what is held, such as when the game has taken it. */
  letGo(): void {
    this.held = this.pending = this.stay = this.nearing = null;
    this.burst.lose();
    this.lean = 0;
  }

  /** Call this with every picture, in order. */
  see(body: Body | null, at: number): Deed | null {
    if (!body) {
      this.nearing = this.stay = null;
      if (!this.held || at - this.seenAt < GONE_MS) return null;
      this.letGo();
      return { k: 'dropped' };
    }
    this.seenAt = at;
    const { spots } = this.hands.see(body, at);
    this.stand(body, at);
    const moved = spots.map((spot, side) => this.follow(side as Side, spot, body.hands[side]!, at));
    if (!this.held) return this.pick(at);

    const { hand } = this.held;
    const move = moved[hand];
    if ((this.arms[hand]?.speed ?? 0) > CALM) this.busyAt = at;
    if (at - this.busyAt > CALM_MS && this.middle) this.lean = (this.middle.x - this.from) / this.middle.size;
    if (move) {
      const dash = this.burst.feed(move);
      const fling = dash && this.flingOf(dash, hand, this.arms[hand]!.spot);
      // The faster of the two is the throw. The other was reaching back, or the arm coming home.
      if (fling && dash.peak > (this.pending?.dash.peak ?? 0)) {
        this.pending = { dash, fling, known: at };
        this.blind = 0;
      }
    } else if (spots[hand]) this.burst.lose();
    if (!this.pending || !this.burst.quiet) return null;
    const wait = this.meant ? WAIT_MEANT_MS : this.feels ? WAIT_MS : WAIT_UNFELT_MS;
    return at - this.pending.known > wait ? this.fling() : null;
  }

  /** The hand that is worth a closer look now, or null. */
  get wants(): { hand: Side; point: Point; size: number } | null {
    const worth = (hand: Side): Arm | null => {
      const arm = this.arms[hand];
      return arm && arm.at === this.seenAt && arm.speed < BLUR ? arm : null;
    };
    const look = (hand: Side, arm: Arm) => ({ hand, point: arm.point, size: this.middle!.size });
    if (this.held) {
      const arm = worth(this.held.hand);
      return arm && look(this.held.hand, arm);
    }
    const near = ([0, 1] as const).flatMap((hand) => {
      const arm = worth(hand);
      const far = arm ? Math.min(Infinity, ...this.offers.map((o) => apart(o, arm.spot))) : Infinity;
      return far < NEARLY * this.reach ? [{ hand, arm: arm!, far }] : [];
    });
    const [best] = near.sort((a, b) => a.far - b.far);
    return best ? look(best.hand, best.arm) : null;
  }

  /** What a closer look at a hand found: open, closed, or nothing to go by. `at` is when it was asked for. */
  felt(hand: Side, open: boolean | null, at: number): Deed | null {
    if (!this.held) return open === false && this.nearing?.hand === hand ? this.take(hand, this.nearing.what, true) : null;
    if (this.held.hand !== hand) return null;
    if (this.pending) {
      if (at < this.pending.known) return null;
      if (open === false) {
        if (this.meant) return null;
        this.pending = null;
        this.closed = true;
        return { k: 'kept' };
      }
      return open || ++this.blind > 1 ? this.fling() : null;
    }
    if (open === false) this.closed = true;
    this.openSince = open ? (this.openSince ?? at) : null;
    // Whoever never closed it goes on holding it like that.
    if (!this.closed || this.openSince === null || at - this.openSince < OPEN_MS) return null;
    this.letGo();
    return { k: 'dropped' };
  }

  // ---------- Inside ----------

  private get meant(): boolean {
    return this.pending !== null && this.pending.fling.power >= MEANT;
  }

  private stand(body: Body, at: number): void {
    const hips = body.hips.every((p) => p.seen >= SEEN) ? between(body.hips) : between(body.shoulders);
    const now = { x: (between(body.shoulders).x + hips.x) / 2, size: sizeOf(body), at };
    const last = this.middle;
    if (!last || at - last.at > 1000) return void (this.middle = now);
    const part = 1 - Math.exp((last.at - at) / LEAN_MS);
    this.middle = { x: last.x + part * (now.x - last.x), size: last.size + 0.3 * part * (now.size - last.size), at };
  }

  /** What a hand did since the last picture. */
  private follow(side: Side, spot: Spot | null, point: Point, at: number): { since: number; at: number; dx: number; dy: number } | null {
    const last = this.arms[side];
    if (!spot) return null;
    const ms = last ? at - last.at : Infinity;
    if (!last || ms <= 0 || ms > LOST_MS) {
      this.arms[side] = { spot, at, speed: 0, point };
      return null;
    }
    const move = { since: last.at, at, dx: spot.x - last.spot.x, dy: spot.y - last.spot.y };
    const speed = Math.hypot(move.dx, move.dy) / (ms / 1000);
    this.arms[side] = { spot, at, point, speed: last.speed + (1 - Math.exp(-ms / 50)) * (speed - last.speed) };
    return move;
  }

  private pick(at: number): Deed | null {
    const near = this.arms.flatMap((arm, hand) => (arm?.at === at && arm.speed < BLUR ? this.offers.map((o, what) => ({ hand: hand as Side, what, far: apart(o, arm.spot) })) : [])).filter((n) => n.far < NEAR * this.reach);
    // Whoever is already at something stays with it until they leave.
    const [best] = near.sort((a, b) => Number(this.is(b)) - Number(this.is(a)) || a.far - b.far);
    if (!best) {
      this.nearing = this.stay = null;
      return null;
    }
    if (!this.is(best)) this.stay = { hand: best.hand, what: best.what, since: at };
    const part = (at - this.stay!.since) / DWELL_MS;
    this.nearing = { hand: best.hand, what: best.what, part: Math.min(1, part) };
    return part >= 1 ? this.take(best.hand, best.what, false) : null;
  }
  private is(n: { hand: Side; what: number }): boolean {
    return this.stay?.hand === n.hand && this.stay.what === n.what;
  }

  private take(hand: Side, what: number, closed: boolean): Deed {
    this.letGo();
    this.held = { hand, what };
    this.closed = closed;
    this.openSince = null;
    this.from = this.middle!.x;
    return { k: 'took', what, hand };
  }

  private flingOf(dash: Dash, hand: Side, end: Spot): Fling | null {
    const { dx, dy, path, peak } = dash;
    if (peak < LEAST || path < FAR || dash.across < ACROSS * path || Math.hypot(dx, dy) < STRAIGHT * path) return null;
    const out = hand ? 1 : -1;
    const began = (end.x - dx) * out;
    const way = dx < 0 ? -1 : 1;
    if (way === out ? began > INSIDE : began < OUTSIDE) return null;
    return { at: dash.at, power: clamp((peak - NONE) / (FULL - NONE), 0, 1), hand, way, climb: clamp(Math.atan2(dy, Math.abs(dx)) / (Math.PI / 4), -1, 1) };
  }

  private fling(): Deed {
    const { fling } = this.pending!;
    const { lean } = this;
    this.letGo();
    // It left before the body followed the arm.
    this.lean = lean;
    return { k: 'flung', ...fling };
  }
}
