/**
 * Everybody on one mountain. Each phone swings its own snowman and says how he is, so that nobody's hammer
 * has to wait for the big screen. What counts is decided here: the clock, who is ahead, and who won. Pure.
 */
import type { Seat } from '../../src/motion/seats.ts';
import { A_FALL, newClimb, type Climb } from './climb.ts';
import { startOf } from './mountain.ts';
import { mountainBy } from './mountains.ts';
import { standing } from './swing.ts';

/** How somebody's snowman is, as their phone says. */
export interface Report {
  /** On the clock of whoever says it, in ms. */
  t: number;
  x: number;
  y: number;
  hx: number;
  hy: number;
  /** How high he last stood still, and the highest he ever did. */
  rest: number;
  best: number;
  falls: number;
  top: boolean;
}
export interface Runner extends Report {
  here: boolean;
}

export type Phase = 'off' | 'ready' | 'go' | 'over';
export interface Race {
  /** The id of the one they are on. */
  mountain: string;
  phase: Phase;
  /** Until this phase ends, in ms. */
  left: number;
  /** How long a race lasts, and how much of this one is gone. */
  whole: number;
  spent: number;
  /** By seat. */
  runners: readonly (Runner | null)[];
  winners: readonly Seat[];
}

export const MINUTES = ['3', '5', '10', '20'] as const;
export const READY_MS = 3600;
/** How long everybody gets to see how it ended. */
export const OVER_MS = 3200;
/** Nobody wins by staying in the meadow. */
export const A_CLIMB = 1;

export const noRace: Race = { mountain: '', phase: 'off', left: 0, whole: 0, spent: 0, runners: [], winners: [] };

function waiting(mountain: string, seat: Seat): Runner {
  const { x, y } = startOf(mountainBy(mountain), seat);
  return { t: 0, x, y, hx: x + 0.9, hy: y + 0.7, rest: 0, best: 0, falls: 0, top: false, here: true };
}

/** A climb from where somebody was: at the start, or wherever they had got to before they lost it. */
export function climbFrom(mountain: string, seat: Seat, { x, y, hx, hy, rest, best, falls, top }: Report): Climb {
  return { ...newClimb(mountainBy(mountain), seat), s: standing(x, y, { x: hx - x, y: hy - y }), rest, best, falls, top };
}
export function reportOf({ s, rest, best, falls, top }: Climb, t: number): Report {
  return { t, x: s.x, y: s.y, hx: s.hx, hy: s.hy, rest, best, falls, top };
}

export function newRace(seats: readonly Seat[], minutes: number, mountain: string): Race {
  const race: Race = { ...noRace, mountain, phase: 'ready', left: READY_MS, whole: minutes * 60_000 };
  return seats.reduce(enter, race);
}

/** Somebody sits down: at the start, in the middle, or again, and then maybe with a new clock. */
export function enter(race: Race, seat: Seat): Race {
  if (race.phase === 'off') return race;
  const runners = Array.from({ length: Math.max(race.runners.length, seat + 1) }, (_, i) => race.runners[i] ?? null);
  runners[seat] = { ...(runners[seat] ?? waiting(race.mountain, seat)), here: true, t: 0 };
  return { ...race, runners };
}
/** Where he is, he stays. */
export function leave(race: Race, seat: Seat): Race {
  return { ...race, runners: race.runners.map((r, i) => (r && i === seat ? { ...r, here: false } : r)) };
}

/** To a tenth of a metre, or nobody would ever be level. */
const tenths = (metres: number) => Math.round(metres * 10) / 10;
const heightOf = (r: Runner) => tenths(r.rest);
/** From 1, by where everybody last stood still. Who is level shares it. */
export const placeOf = (mine: number, others: readonly number[]): number => 1 + others.filter((o) => tenths(o) > tenths(mine)).length;
const end = (race: Race, winners: readonly Seat[]): Race => ({ ...race, phase: 'over', left: OVER_MS, winners });

/** Time passes. */
export function pass(race: Race, ms: number): Race {
  if (race.phase === 'off') return race;
  const left = race.left - ms;
  if (race.phase === 'go') {
    const next = { ...race, left: Math.max(0, left), spent: race.spent + Math.min(ms, race.left) };
    if (left > 0) return next;
    const order = ranking(race).filter((r) => r.here && r.height >= A_CLIMB);
    return end(next, order.filter((r) => r.height === order[0]!.height).map((r) => r.seat));
  }
  if (left > 0) return { ...race, left };
  return race.phase === 'ready' ? { ...race, phase: 'go', left: race.whole } : { ...race, phase: 'off', left: 0 };
}

/** What a phone says about its snowman. `fell` is how far down he fell, if a fall has just ended. */
export function hear(race: Race, seat: Seat, said: Report): { race: Race; fell: number } {
  const was = race.runners[seat];
  // One that was overtaken on the way says nothing new.
  if (race.phase !== 'go' || !was || said.t < was.t) return { race, fell: 0 };
  const down = was.rest - said.rest;
  const next = { ...race, runners: race.runners.map((r, i) => (i === seat ? { ...said, here: true } : r)) };
  return { race: said.top ? end(next, [seat]) : next, fell: down >= A_FALL ? down : 0 };
}

export interface Place {
  seat: Seat;
  /** From 1. Who is level shares it. */
  place: number;
  height: number;
  here: boolean;
}
/** The highest first. What counts is where he last stood still, or a jump at the right moment would win it. */
export function ranking(race: Race): Place[] {
  const all = race.runners.flatMap((r, seat) => (r ? [{ seat, height: heightOf(r), here: r.here, top: r.top }] : []));
  all.sort((a, b) => Number(b.top) - Number(a.top) || b.height - a.height || a.seat - b.seat);
  return all.map(({ seat, height, here }) => ({ seat, height, here, place: placeOf(height, all.map((o) => o.height)) }));
}

/** For a game that this one is played inside of: the higher the better. */
export const scoresOf = (race: Race): number[] => race.runners.map((r) => (r ? (r.top ? mountainBy(race.mountain).top.y + 1 : heightOf(r)) : 0));
