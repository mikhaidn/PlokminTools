/** Runs a match against the clock: how long people look, draw and watch. Knows nothing about screens or phones. Pure. */
import type { Match, Phase } from './match.ts';
import type { Paper } from './paper.ts';
import { Deck, reelOf, type Cue, type Reel } from './reel.ts';

/** In ms. */
export const LOOK = { first: 3600, later: 1700 };
/** The last part of it, in which everybody gets ready. */
export const READY = 800;
/** Before the pencils start to move by themselves. */
export const LEAD = 520;
export const TALLY = 3600;
/** How long a phone may take to hand in after time is up. */
export const GRACE = 1500;
/** How soon after the start everybody's drawing may be taken, when nobody is late. */
const SLACK = 80;

export interface Watcher {
  /** A phase has just begun. */
  began?(phase: Phase): void;
  /** Something comes up in the playback, now. */
  cue?(cue: Cue): void;
}

export class Director {
  /** How long this phase has been going on. */
  at = 0;
  reel: Reel | null = null;
  /** The page as it was before its edges came off. */
  torn: Paper | null = null;
  /** The clock waits for the first touch while this says so. For somebody alone, whom nobody is waiting for. */
  waits: () => boolean = () => false;
  private touched = false;
  private told = 0;
  private readonly deck: Deck;

  constructor(readonly match: Match, private readonly on: Watcher = {}, roll: () => number = Math.random) {
    this.deck = new Deck(roll);
  }

  begin(): void {
    this.torn = null;
    this.match.newRound();
    this.enter();
  }
  private enter(): void {
    this.at = 0;
    this.touched = false;
    this.told = 0;
    this.on.began?.(this.match.phase);
  }

  get holding(): boolean {
    return this.match.phase === 'draw' && !this.touched && this.waits();
  }
  touch(): void {
    if (this.match.phase === 'draw') this.touched = true;
  }
  /** How much of this phase is left, from 1 to 0. */
  get left(): number {
    return Math.max(0, 1 - this.at / this.length);
  }
  get lookFor(): number {
    return this.match.beat ? LOOK.later : LOOK.first;
  }
  private get length(): number {
    const { phase, settings } = this.match;
    return phase === 'look' ? this.lookFor : phase === 'draw' ? settings.feel.seconds * 1000 : phase === 'roll' ? this.reel!.length + LEAD : TALLY;
  }
  /** In the playback. Below zero before it starts. */
  get rolled(): number {
    return this.at - LEAD;
  }

  /** Straight to the end of whatever there is to look at. Not while people draw. */
  hurry(): void {
    if (this.match.phase === 'look' || this.match.phase === 'roll' || this.match.phase === 'tally') this.at = Math.max(this.at, this.length);
  }

  step(ms: number): void {
    const { match } = this;
    if (match.phase === 'off' || match.phase === 'over' || this.holding) return;
    this.at += ms;
    if (match.phase === 'look') {
      match.think();
      if (this.at < this.length) return;
      match.draw();
      this.enter();
    } else if (match.phase === 'draw') {
      match.think();
      // Whoever is out may thump the page or not, so nobody waits for that.
      const waiting = match.missing.some((seat) => match.fighters[seat]!.on);
      if (this.at < this.length + (waiting ? GRACE : SLACK)) return;
      this.reel = reelOf(match.act(), match.settings.feel, this.deck);
      this.enter();
    } else if (match.phase === 'roll') {
      const { cues } = this.reel!;
      for (; this.told < cues.length && cues[this.told]!.at <= this.rolled; this.told++) this.on.cue?.(cues[this.told]!);
      if (this.at < this.length) return;
      this.torn = match.paper;
      match.settle();
      this.enter();
    } else if (this.at >= this.length) {
      this.torn = null;
      match.turn();
      this.enter();
    }
  }
}
