/**
 * Two hands swung round together, as with a bat or a club: when they came through, how hard and how
 * steeply. It makes no difference whether somebody faces the camera or stands side on to it. Pure.
 */
import type { Body } from './body.ts';
import { Swipes, type Spot } from './swipe.ts';

export interface BatSwing {
  /** When the hands came through the middle of the swing, on the clock of the pictures. */
  at: number;
  /** 0 to 1. */
  power: number;
  /** -1 for a chop down to 1 for an uppercut. */
  lift: number;
  /** The shoulder it started from: 1 for the right one, -1 for the left. */
  side: 1 | -1;
}

/** In upper bodies a second. Getting ready stays under the first, and a lazy swing clears the second. */
const STARTS = 3.5;
const LEAST = 5;
/** What is a swing with nothing behind it, and with everything. */
const [NONE, FULL] = [4, 17];
/** It is over once the hands have slowed to this share of their fastest, or after this long. */
const SLOWED = 0.45;
const LONGEST_MS = 340;
/** How far the hands go in a swing, in upper bodies, and how much of that is across. Lifting the bat to the shoulder goes up. */
const FAR = 0.75;
const ACROSS = 0.55;
/** The way back isn't another swing, unless it is this much faster: then the first was only winding up. */
const REST_MS = 380;
const FASTER = 1.25;
/** Hands this close to the middle don't say which shoulder they wait at. */
const UNSURE = 0.12;
/** How slowly where they wait follows them. */
const WAIT_MS = 250;
/** Without a picture for this long, whatever was going on is over. */
const LOST_MS = 220;

/** Speed is measured over at least this long. Pictures don't come evenly, so between two of them it means little. */
const OVER_MS = 45;

/** What both hands did between two pictures. */
interface Move {
  since: number;
  at: number;
  dx: number;
  dy: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class Bat {
  private readonly hands = new Swipes();
  private last: { at: number; spots: readonly (Spot | null)[] } | null = null;
  /** The last few moves, or all of a swing that is going on. */
  private moves: Move[] = [];
  /** The fastest it has been, or null between swings. */
  private peak: number | null = null;
  private waits = 0;
  private before = { at: -Infinity, peak: 0 };

  /** Any point of the body, in upper bodies from between the shoulders. Only after a picture with somebody in it. */
  place(p: { x: number; y: number }): Spot {
    return this.hands.place(p);
  }

  /** Call this with every picture, in order. Returns a swing just after it. */
  see(body: Body | null, at: number): BatSwing | null {
    const { spots } = this.hands.see(body, at);
    const last = this.last;
    if (!spots[0] && !spots[1]) {
      if (last && at - last.at > LOST_MS) this.lose();
      return null;
    }
    this.last = { at, spots };
    const ms = last ? at - last.at : 0;
    if (!last || ms <= 0 || ms > LOST_MS) {
      this.lose(this.last);
      return null;
    }

    // The hands hold the same thing, so both together say how it moved. One that is hidden says nothing.
    const hands = spots.flatMap((p, side) => (p && last.spots[side] ? [{ x: p.x - last.spots[side].x, y: p.y - last.spots[side].y }] : []));
    if (!hands.length) return null;
    const dx = hands.reduce((sum, m) => sum + m.x, 0) / hands.length;
    const dy = hands.reduce((sum, m) => sum + m.y, 0) / hands.length;
    this.moves.push({ since: last.at, at, dx, dy });
    const speed = this.speed();

    if (this.peak === null) {
      if (speed < STARTS) {
        const seen = spots.filter((p) => p !== null);
        this.waits += (1 - Math.exp(-ms / WAIT_MS)) * (seen.reduce((sum, p) => sum + p.x, 0) / seen.length - this.waits);
        while (this.moves.length > 1 && at - this.moves[1]!.since >= OVER_MS) this.moves.shift();
        return null;
      }
      this.peak = 0;
    }
    this.peak = Math.max(this.peak, speed);
    if (speed > SLOWED * this.peak && at - this.moves[0]!.since < LONGEST_MS) return null;

    const { peak, moves: way } = this;
    this.lose(this.last);
    const sum = (of: (m: Move) => number) => way.reduce((total, m) => total + of(m), 0);
    const far = (m: Move) => Math.hypot(m.dx, m.dy);
    const path = sum(far);
    if (peak < LEAST || path < FAR || sum((m) => Math.abs(m.dx)) < ACROSS * path) return null;
    // The middle of all the ways it went, each at its own time.
    const swing = sum((m) => (far(m) * (m.since + m.at)) / 2) / path;
    if (swing < this.before.at + REST_MS && peak < FASTER * this.before.peak) return null;
    this.before = { at: swing, peak };
    return {
      at: swing,
      power: clamp((peak - NONE) / (FULL - NONE), 0, 1),
      lift: clamp((1.6 * sum((m) => m.dy)) / path, -1, 1),
      side: (Math.abs(this.waits) > UNSURE ? this.waits > 0 : sum((m) => m.dx) < 0) ? 1 : -1,
    };
  }

  private lose(last: Bat['last'] = null): void {
    this.last = last;
    this.moves = [];
    this.peak = null;
  }

  /** Of both hands, just now. */
  private speed(): number {
    const end = this.moves.at(-1)!.at;
    const from = this.moves.findLastIndex((m) => end - m.since >= OVER_MS);
    const recent = this.moves.slice(Math.max(0, from));
    const [x, y] = [recent.reduce((sum, m) => sum + m.dx, 0), recent.reduce((sum, m) => sum + m.dy, 0)];
    return Math.hypot(x, y) / (Math.max(OVER_MS, end - recent[0]!.since) / 1000);
  }
}
