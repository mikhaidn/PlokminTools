/** Bare hands as a putter: held together they hold it, leaning aims, and how far back they swing is how hard. Pure. */
import type { Body } from '../../src/camera/body.ts';
import { handsSeen, Pendulum } from '../../src/camera/pendulum.ts';
import { AIM_FULL } from './game.ts';
import type { Club } from './putter.ts';

/** In upper bodies. Nobody stands quite still, so a little aims straight ahead, and this much all the way to the side. */
const [STRAIGHT, ASIDE] = [0.05, 0.6];
/** Above 1, small leans are for a hair's breadth. */
const FINE = 1.5;
/** Leaning nearly all the way for this long takes a step around the ball, and then another. */
const EDGE = 0.9;
const STEP_MS = 900;
/** Radians back for the hardest putt. Halfway is a bit more than most holes need. */
const FULL_BACK = 1.25;
const GENTLEST = 0.04;
/** How long it says that a swing was too slow. */
const SLOW_MS = 2200;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const share = (lean: number) => clamp((Math.abs(lean) - STRAIGHT) / (ASIDE - STRAIGHT), 0, 1);

/** From how far somebody leans to the right, in upper bodies, to where the line goes, -1 to 1. */
export const aimOf = (lean: number): number => Math.sign(lean) * share(lean) ** FINE || 0;
export const powerOf = (back: number): number => clamp(back / FULL_BACK, GENTLEST, 1);

export type Did = { k: 'putt'; power: number; aim: number } | { k: 'turn'; way: 1 | -1 };

/** What somebody should know about their hands: that they can't be seen, that they are apart, that they should hang still, or that it is all fine. */
export type HandsAre = 'gone' | 'unseen' | 'apart' | 'restless' | 'ready' | 'back' | 'slow';

export class BareHands {
  private readonly pendulum = new Pendulum();
  private edgeSince: number | null = null;
  private slowAt = -Infinity;
  private at = 0;
  private body: Body | null = null;

  /** There is a new ball to putt. */
  square(): void {
    this.pendulum.square();
    this.edgeSince = null;
    this.slowAt = -Infinity;
  }

  /** Call this with every picture, in order. */
  see(body: Body | null, at: number): Did | null {
    const { pendulum } = this;
    this.at = at;
    this.body = body;
    const stroke = pendulum.see(body, at);
    if (stroke?.k === 'through') return { k: 'putt', power: powerOf(stroke.back), aim: aimOf(pendulum.lean) };
    if (stroke) this.slowAt = at;
    const edge = pendulum.ready && pendulum.holding === 'rest' && share(pendulum.lean) >= EDGE;
    this.edgeSince = edge ? (this.edgeSince ?? at) : null;
    if (this.edgeSince === null || at - this.edgeSince < STEP_MS) return null;
    this.edgeSince = at;
    return { k: 'turn', way: pendulum.lean > 0 ? 1 : -1 };
  }

  /** As it is drawn. */
  get club(): Club {
    return { aim: aimOf(this.pendulum.lean) * AIM_FULL, along: this.pendulum.swing, across: 0, locked: this.pendulum.ready };
  }

  /** How hard it would be now, once it has swung back. */
  get power(): number | null {
    const { back } = this.pendulum;
    return back === null ? null : powerOf(back);
  }

  get are(): HandsAre {
    const { holding, ready } = this.pendulum;
    if (!this.body) return 'gone';
    if (holding === 'back') return 'back';
    if (!ready && !handsSeen(this.body)) return 'unseen';
    if (!ready) return this.pendulum.settling ? 'restless' : 'apart';
    return this.at - this.slowAt < SLOW_MS ? 'slow' : 'ready';
  }
}
