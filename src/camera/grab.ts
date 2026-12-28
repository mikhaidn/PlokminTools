/**
 * A bare hand that takes something, holds it, and flings it away. Closing the hand takes it, and so
 * does staying at it for a while. Letting go in the middle of a throw is too fast for any camera, so
 * the arm says when it left: every quick movement across is a throw, whatever the fingers do.
 * Where it goes is where the body is, compared to where it stood before it reached for anything.
 * Pure: it sees bodies, and is told what the fingers do (grips.ts).
 */
import { between, SEEN, sizeOf, type Body, type Point } from './body.ts';
import { Burst, type Dash } from './burst.ts';
import { opened } from './fingers.ts';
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
  /** How fast it was, in upper bodies a second, to learn what is usual for somebody. */
  peak: number;
}
export type Deed =
  | { k: 'took'; what: number; hand: Side }
  /** The hand opened without a throw. */
  | { k: 'dropped' }
  | ({ k: 'flung' } & Fling);

/** All in upper bodies, and upper bodies a second. */
export const NEAR = 0.46;
/** A hand this close is looked at, to see it close. */
const NEARLY = 0.7;
const DWELL_MS = 700;
/** Fingers can't be seen on a hand that is faster than this. */
const BLUR = 2.6;
const STARTS = 3.2;
/** Fingers that curl up this much within a moment are closing, even if they don't make a fist. */
const CURLS = 0.35;
const CURLS_MS = 1200;
/** The peak of a normal throw, for somebody who hasn't practised. All-out ones on a field were 9 to 21, and nobody does that in a living room. */
export const USUAL = 9;
export const [LEAST_USUAL, MOST_USUAL] = [5, 20];
/** In normal throws: what is too slow for one, where strength begins, and all of it. */
const [LEAST, NONE, FULL] = [0.5, 0.4, 1.8];
const FAR = 0.55;
/** So much of the way is sideways, and so much of it gets somewhere. */
const ACROSS = 0.4;
const STRAIGHT = 0.75;
/** A backhand starts in front of the body and goes outwards. */
const INSIDE = 0.55;
/** A forehand comes in from out there, after the hand has gone further out by this much, not long ago. Without that it is only somebody who takes something from the side to the middle. */
const OUTSIDE = 0.65;
const WOUND = 0.22;
const WOUND_MS = 1300;
/** The hand has to rest for a moment after taking something, or bringing it closer would be a throw. */
const RESTS_MS = 200;
/** Another one that is faster may still follow. Going outwards without having been drawn back is often how a forehand begins. */
const WAIT_MS = 100;
const WAIT_LONGER_MS = 330;
const DRAWN = -0.12;
/** A still hand has to be open for this long to put something back. Whoever holds a disc that isn't there often opens it a little. */
const OPEN_MS = 900;
/** The aim holds still while the arm moves, for this long after, and while the hand is drawn back to either side. */
const CALM = 1.3;
const CALM_MS = 420;
const [BACK, OUT] = [-0.3, 0.98];
/** Whoever took something from further out than this is still leaning over to it. Until the hand is back in front, or this long, that isn't aiming. */
const ASIDE = 0.5;
const ASIDE_MS = 1500;
/** The body turns before the hand is back, so what counts is where it was before that. */
const BEFORE_MS = 260;
const LEAN_MS = 110;
/** How slowly the place somebody stands at follows them. */
const HOME_MS = 700;
/** Somebody out of sight for this long isn't holding anything. */
const GONE_MS = 3000;
const LOST_MS = 220;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y);
/** Away from the body, on the hand's own side. */
const outwards = (hand: Side, spot: Spot) => (hand ? spot.x : -spot.x);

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
  held: { hand: Side; what: number } | null = null;
  /** The peak of a normal throw of theirs. */
  usual = USUAL;
  /** How far to the right the body is from where it stood before it reached for anything. */
  lean = 0;
  /** The arm is drawn back or on its way, and the lean stays as it was. */
  locked = false;
  /** The hand that is about to take something, and how much of the wait is over. */
  nearing: { hand: Side; what: number; part: number } | null = null;

  private readonly hands = new Swipes();
  private readonly arms: (Arm | null)[] = [null, null];
  private readonly burst = new Burst(STARTS);
  private pending: { dash: Dash; fling: Fling; since: number; wait: number } | null = null;
  private stay: { hand: Side; what: number; since: number } | null = null;
  /** Where the body is, in heights of the picture, and where it stands when nobody reaches. */
  private middle: { x: number; size: number; at: number } | null = null;
  private home: { x: number; at: number } | null = null;
  /** The last leans, to go back to one from before the arm was drawn back. */
  private leans: { at: number; lean: number }[] = [];
  /** How far out the hand has been lately. */
  private outs: { at: number; out: number }[] = [];
  /** Since when it has been held, and whether the hand has rested since. */
  private heldAt = 0;
  private aside = false;
  private rested = false;
  private busyAt = -Infinity;
  private seenAt = 0;
  /** The hand was seen closed since it took it, and then only open since. */
  private closed = false;
  private openSince: number | null = null;
  /** How far the fingers of each hand were stretched lately. */
  private readonly stretches: { at: number; stretch: number }[][] = [[], []];

  /** Any point of the body, from between the shoulders. Only after a picture with somebody in it. */
  place(p: { x: number; y: number }): Spot {
    return this.hands.place(p);
  }

  /** Where the hands are, from between the shoulders, how fast each is and how far its fingers are stretched. Then where that is in the picture, where the body is and where it stands, in heights of it. For whoever wants to show it. */
  get now(): { spots: readonly (Spot | null)[]; speeds: readonly number[]; stretches: readonly (number | null)[]; measure: { x: number; y: number; size: number } | null; middle: number | null; home: number | null } {
    const fresh = this.arms.map((arm) => (arm && arm.at === this.seenAt ? arm : null));
    return {
      spots: fresh.map((arm) => arm?.spot ?? null),
      speeds: fresh.map((arm) => arm?.speed ?? 0),
      stretches: this.stretches.map((s) => (s.length && this.seenAt - s.at(-1)!.at < 500 ? s.at(-1)!.stretch : null)),
      measure: this.hands.measure,
      middle: this.middle?.x ?? null,
      home: this.home?.x ?? null,
    };
  }

  /** The least that is a throw, as in `Fling`. */
  get least(): number {
    return LEAST * this.usual;
  }

  /** Forgets what is held, such as when the game has taken it. */
  letGo(): void {
    this.held = this.pending = this.stay = this.nearing = null;
    this.burst.lose();
    this.lean = 0;
    this.locked = false;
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
    if (!this.held) {
      this.settle(at);
      return this.pick(at);
    }

    const { hand } = this.held;
    const move = moved[hand];
    const arm = this.arms[hand];
    if ((arm?.speed ?? 0) > CALM) this.busyAt = at;
    this.aim(hand, at);
    if (arm && arm.at === at) this.outs = [...this.outs.filter((o) => at - o.at < WOUND_MS), { at, out: outwards(hand, arm.spot) }];
    this.rested ||= !!arm && arm.at === at && arm.speed < CALM && at - this.heldAt > RESTS_MS;
    if (!this.rested) this.burst.lose();
    else if (move) {
      const dash = this.burst.feed(move);
      const fling = dash && this.flingOf(dash, hand, arm!.spot);
      // The faster of the two is the throw. The other was reaching back, or the arm coming home.
      if (fling && dash.peak > (this.pending?.dash.peak ?? 0)) this.pending = { dash, fling, since: at, wait: fling.way === (hand ? 1 : -1) && outwards(hand, arm!.spot) - Math.abs(dash.dx) > DRAWN ? WAIT_LONGER_MS : WAIT_MS };
    } else if (spots[hand]) this.burst.lose();
    return this.pending && this.burst.quiet && at - this.pending.since > this.pending.wait ? this.fling() : null;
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

  /** What a closer look at a hand found: how far its fingers are stretched (fingers.ts), or null. `at` is when it was asked for. */
  felt(hand: Side, stretch: number | null, at: number): Deed | null {
    const curls = stretch !== null && this.curls(hand, stretch, at);
    const open = stretch === null || curls ? null : opened(stretch);
    if (!this.held) return (curls || open === false) && this.nearing?.hand === hand ? this.take(hand, this.nearing.what, true, at) : null;
    if (this.held.hand !== hand || this.pending) return null;
    if (open === false || curls) this.closed = true;
    this.openSince = open && (this.arms[hand]?.speed ?? 0) < CALM ? (this.openSince ?? at) : null;
    // Whoever never closed it goes on holding it like that.
    if (!this.closed || this.openSince === null || at - this.openSince < OPEN_MS) return null;
    this.letGo();
    return { k: 'dropped' };
  }

  // ---------- Inside ----------

  /** Whether the fingers are a good deal less stretched than a moment ago. */
  private curls(hand: Side, stretch: number, at: number): boolean {
    const lately = (this.stretches[hand] = [...this.stretches[hand]!.filter((s) => at - s.at < CURLS_MS), { at, stretch }]);
    return Math.max(...lately.map((s) => s.stretch)) - stretch > CURLS;
  }

  /** Learns where somebody stands, while they don't reach for anything. */
  private settle(at: number): void {
    const { x } = this.middle!;
    const reaching = this.arms.some((arm) => arm && arm.at === at && (arm.speed > CALM || this.offers.some((o) => apart(o, arm.spot) < NEARLY * this.reach)));
    if (!this.home) this.home = { x, at };
    else if (!reaching) this.home.x += (1 - Math.exp((this.home.at - at) / HOME_MS)) * (x - this.home.x);
    this.home.at = at;
  }

  private aim(hand: Side, at: number): void {
    const arm = this.arms[hand];
    const out = arm ? outwards(hand, arm.spot) : 0;
    if (out < ASIDE || at - this.heldAt > ASIDE_MS) this.aside = false;
    if (this.aside) return;
    const locked = at - this.busyAt < CALM_MS || out < BACK || out > OUT;
    if (locked) {
      // It was already on its way back a moment before that.
      if (!this.locked) this.lean = this.leans.find((l) => at - l.at <= BEFORE_MS)?.lean ?? this.lean;
    } else {
      this.lean = (this.middle!.x - this.home!.x) / this.middle!.size;
      this.leans = [...this.leans.filter((l) => at - l.at <= BEFORE_MS), { at, lean: this.lean }];
    }
    this.locked = locked;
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
    return part >= 1 ? this.take(best.hand, best.what, false, at) : null;
  }
  private is(n: { hand: Side; what: number }): boolean {
    return this.stay?.hand === n.hand && this.stay.what === n.what;
  }

  private take(hand: Side, what: number, closed: boolean, at: number): Deed {
    this.letGo();
    this.held = { hand, what };
    this.heldAt = at;
    this.aside = outwards(hand, this.arms[hand]!.spot) > ASIDE;
    this.rested = false;
    this.closed = closed;
    this.openSince = null;
    this.leans = [];
    this.outs = [];
    return { k: 'took', what, hand };
  }

  private flingOf(dash: Dash, hand: Side, end: Spot): Fling | null {
    const { dx, dy, path, peak } = dash;
    if (peak < this.least || path < FAR || dash.across < ACROSS * path || Math.hypot(dx, dy) < STRAIGHT * path) return null;
    const out = hand ? 1 : -1;
    const began = (end.x - dx) * out;
    const way = dx < 0 ? -1 : 1;
    if (way === out ? began > INSIDE : began < OUTSIDE || !this.wound) return null;
    return { at: dash.at, power: clamp((peak / this.usual - NONE) / (FULL - NONE), 0, 1), hand, way, peak };
  }

  /** The hand has gone outwards before it came in. */
  private get wound(): boolean {
    let least = Infinity;
    return this.outs.some(({ out }) => out - (least = Math.min(least, out)) > WOUND);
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
