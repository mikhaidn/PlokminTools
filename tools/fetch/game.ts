/**
 * The game: everybody plays the same hole at the same time, each in a wood of their own, so nobody
 * waits for a turn. Pure: `stepGame` makes a new state and never changes the old one. Where a disc
 * goes is worked out when it is thrown (disc.ts).
 */
import type { Seat } from '../../src/motion/seats.ts';
import { apart, basketOf, bearing, COURSE, MEADOW, targetFrom, type Hole, type Spot } from './course.ts';
import { discFor, DISCS, fly, type Flight } from './disc.ts';

export const TICKS_PER_SECOND = 120;
export const MS_PER_TICK = 1000 / TICKS_PER_SECOND;
export const secs = (n: number) => Math.round(n * TICKS_PER_SECOND);

export const MOST_PLAYERS = 2;
export const HOLES = [3, 6, 9] as const;

export interface Config {
  holes: (typeof HOLES)[number];
  /** 1, or more for a camera that needs a kinder basket. */
  reach: number;
  /** One throw after the other from the same place, and nobody counts. */
  practice?: boolean;
}

export interface Fling {
  /** Which disc, or null for the one that suits. */
  disc: number | null;
  /** 0 to 1. */
  power: number;
  /** -1 (left) to 1, from straight at what they are aiming for. */
  aim: number;
  /** Which side hangs lower, and which it falls off to in the end. */
  bank: number;
  fades: 1 | -1;
}
export type Input =
  | { k: 'start'; players: number; seed: number }
  | { k: 'stop' }
  | { k: 'config'; config: Config }
  /** Nobody waits for whoever hasn't finished this hole. */
  | { k: 'skip' }
  | ({ k: 'fling'; seat: Seat } & Fling);

export interface Shot {
  /** Counts up through the game. */
  n: number;
  at: number;
  from: Spot;
  heading: number;
  disc: number;
  fades: 1 | -1;
  flight: Flight;
  /** When it counts. */
  settles: number;
  settled: boolean;
  /** So close that the dog dropped it in, for one more throw. */
  gimme: boolean;
}
export interface Player {
  /** Where they stand, and since when: they can throw from then on. */
  lie: Spot;
  ready: number;
  /** On this hole, with those that went into the water counted twice. */
  throws: number;
  shot: Shot | null;
  /** Through with this hole, and since when. */
  done: number | null;
  /** They gave up on it, or were made to. */
  lifted: boolean;
  /** Of the holes they are through with. */
  card: readonly number[];
  /** Metres of the longest throw that ended in the basket. */
  longest: number;
}

export interface GameEvent {
  /** The same event keeps its id when history is replayed, so it is heard once. */
  id: string;
  kind: 'tee' | 'fling' | 'tree' | 'leaves' | 'ground' | 'splash' | 'chains' | 'clang' | 'in' | 'ace' | 'fetched' | 'lifted' | 'end';
  seat: Seat | null;
}

export interface GameState {
  tick: number;
  config: Config;
  /** `tee` shows the hole, and `green` how everybody did on it. */
  phase: 'idle' | 'tee' | 'playing' | 'green' | 'over';
  since: number;
  /** Games started, to tell events of one from the next. */
  game: number;
  /** Of the course, and how many holes come before it in this game. */
  first: number;
  hole: number;
  players: readonly Player[];
  events: readonly GameEvent[];
}

const TEE = secs(3.4);
const GREEN = secs(3.2);
const OVER = secs(2);
/** After a disc has come to rest, to see where, and to walk there. */
const REST = secs(0.9);
const WALK = secs(1.1);
/** Closer than this the dog drops it in. */
const GIMME = 3;
/** Nobody throws more often than this over par. */
const PATIENCE = 4;
/** Radians to either side with the aim all the way over, for a long throw and for one from close up. */
const [WIDE, NARROW] = [0.46, 0.12];

const newPlayer = (tick: number, card: readonly number[] = [], longest = 0): Player => ({ lie: { x: 0, z: 0 }, ready: tick, throws: 0, shot: null, done: null, lifted: false, card, longest });

export const initialGame = (config: Config): GameState => ({ tick: 0, config, phase: 'idle', since: 0, game: 0, first: 0, hole: 0, players: [], events: [] });
export const playing = (s: GameState): boolean => s.phase !== 'idle';
export const finished = (s: GameState): boolean => s.phase === 'idle' && s.players.length > 0;
export const holeOf = (s: GameState): Hole => (s.config.practice ? MEADOW : COURSE[(s.first + s.hole) % COURSE.length]!);
export const holeNumber = (s: GameState): number => ((s.first + s.hole) % COURSE.length) + 1;

export const spread = (far: number): number => NARROW + (WIDE - NARROW) * Math.min(1, Math.max(0, (far - 8) / 45));
/** Which way somebody throws, in radians to the right of straight ahead. */
export function headingFor(h: Hole, from: Spot, aim: number): number {
  return bearing(from, targetFrom(h, from)) + aim * spread(apart(from, basketOf(h)));
}
export const suits = (h: Hole, from: Spot): number => discFor(apart(from, targetFrom(h, from)));
export const canThrow = (s: GameState, seat: Seat): boolean => {
  const p = s.players[seat];
  return s.phase === 'playing' && !!p && p.done === null && (!p.shot || p.shot.settled) && s.tick >= p.ready;
};

export function stepGame(prev: GameState, inputs: readonly Input[]): GameState {
  let s = prev;
  for (const i of inputs) s = applyInput(s, i);
  s = { ...s, tick: s.tick + 1 };
  const passed = s.tick - s.since;
  switch (s.phase) {
    case 'idle':
      return s;
    case 'tee':
      return passed >= TEE ? { ...s, phase: 'playing', since: s.tick, players: s.players.map((p) => ({ ...p, ready: s.tick })) } : s;
    case 'green':
      if (passed < GREEN) return s;
      return s.hole + 1 < s.config.holes ? teeOff(s, s.hole + 1) : emit({ ...s, phase: 'over', since: s.tick }, 'end');
    case 'over':
      return passed > OVER ? { ...s, phase: 'idle' } : s;
    case 'playing':
      s.players.forEach((_, seat) => (s = follow(s, seat)));
      return s.players.every((p) => p.done !== null && s.tick >= p.done) ? { ...s, phase: 'green', since: s.tick } : s;
  }
}

function emit(s: GameState, kind: GameEvent['kind'], seat: Seat | null = null, detail: string | number = ''): GameState {
  return { ...s, events: [...s.events.slice(-59), { id: `${s.game}:${kind}:${seat ?? ''}:${detail}`, kind, seat }] };
}
const change = (s: GameState, seat: Seat, to: Partial<Player>): GameState => ({ ...s, players: s.players.map((p, n) => (n === seat ? { ...p, ...to } : p)) });

const teeOff = (s: GameState, hole: number): GameState => emit({ ...s, phase: 'tee', since: s.tick, hole, players: s.players.map((p) => newPlayer(s.tick, p.card, p.longest)) }, 'tee', null, hole);

function applyInput(s: GameState, i: Input): GameState {
  const clean = (config: Config): GameState => ({ ...initialGame(config), tick: s.tick, game: s.game });
  switch (i.k) {
    case 'start': {
      const players = Array.from({ length: Math.min(MOST_PLAYERS, Math.max(1, i.players)) }, () => newPlayer(s.tick));
      // Short games start at the first, the fourth or the seventh, so that all of the course gets played.
      if (s.config.practice) return { ...clean(s.config), game: s.game + 1, phase: 'playing', since: s.tick, players };
      const first = s.config.holes === 9 ? 0 : 3 * (i.seed % 3);
      return teeOff({ ...clean(s.config), game: s.game + 1, first, players }, 0);
    }
    case 'stop':
      return clean(s.config);
    case 'config':
      return clean(i.config);
    case 'skip':
      if (s.phase !== 'playing') return s;
      // There is no next hole, so practice is over.
      if (s.config.practice) return { ...s, phase: 'idle' };
      s.players.forEach((p, seat) => p.done === null && (s = lift(s, seat)));
      return s;
    case 'fling':
      return fling(s, i);
  }
}

// ---------- Throwing ----------

function fling(s: GameState, i: Extract<Input, { k: 'fling' }>): GameState {
  if (!canThrow(s, i.seat)) return s;
  const p = s.players[i.seat]!;
  const h = holeOf(s);
  const disc = i.disc !== null && DISCS[i.disc] ? i.disc : suits(h, p.lie);
  const heading = headingFor(h, p.lie, i.aim);
  const flight = fly(h, p.lie, heading, { disc, power: i.power, bank: i.bank, fades: i.fades }, s.config.reach);
  const n = (p.shot?.n ?? 0) + 1 + (p.shot ? 0 : 100 * s.hole);
  const shot: Shot = {
    n, at: s.tick, from: p.lie, heading, disc, fades: i.fades, flight, settles: s.tick + secs(flight.takes), settled: false,
    gimme: !s.config.practice && flight.ends === 'down' && apart(flight.lie, basketOf(h)) < GIMME,
  };
  return emit(change(s, i.seat, { shot }), 'fling', i.seat, n);
}

const lift = (s: GameState, seat: Seat): GameState => {
  const p = s.players[seat]!;
  const throws = holeOf(s).par + PATIENCE;
  return emit(change(s, seat, { throws, done: s.tick, lifted: true, card: [...p.card, throws] }), 'lifted', seat, s.hole);
};

/** What a disc runs into is heard as it does, and where it ends counts once it has. */
function follow(s: GameState, seat: Seat): GameState {
  const p = s.players[seat]!;
  const { shot } = p;
  if (!shot || shot.settled) return s;
  const { flight, n } = shot;
  const [before, now] = [(s.tick - 1 - shot.at) / TICKS_PER_SECOND, (s.tick - shot.at) / TICKS_PER_SECOND];
  flight.hits.forEach(({ what, at }, i) => {
    if (at > before && at <= now) s = emit(s, what, seat, `${n}.${i}`);
  });
  if (s.tick < shot.settles) return s;

  const h = holeOf(s);
  const settled = { ...shot, settled: true };
  if (s.config.practice) return emit(change(s, seat, { shot: settled, throws: p.throws + 1, ready: s.tick + REST }), flight.ends === 'in' ? 'in' : 'fetched', seat, n);
  const inside = flight.ends === 'in';
  const throws = p.throws + 1 + (flight.ends === 'wet' || shot.gimme ? 1 : 0);
  if (inside || shot.gimme) {
    const longest = inside ? Math.max(p.longest, flight.far) : p.longest;
    s = change(s, seat, { shot: settled, throws, longest, lie: flight.lie, done: s.tick + REST + (shot.gimme ? secs(1) : 0), card: [...p.card, throws] });
    return emit(s, inside ? (throws === 1 ? 'ace' : 'in') : 'fetched', seat, n);
  }
  s = change(s, seat, { shot: settled, throws, lie: flight.lie, ready: s.tick + REST + WALK });
  s = emit(s, 'fetched', seat, n);
  return throws >= h.par + PATIENCE ? lift(s, seat) : s;
}

// ---------- Counting ----------

export const parSoFar = (s: GameState, holes: number): number => Array.from({ length: holes }, (_, n) => COURSE[(s.first + n) % COURSE.length]!.par).reduce((a, b) => a + b, 0);
export const total = (p: Player): number => p.card.reduce((a, b) => a + b, 0);
/** Throws over par, or under it, on the holes they are through with. */
export const toPar = (s: GameState, p: Player): number => total(p) - parSoFar(s, p.card.length);
/** The fewest throws win. */
export function leaders(s: GameState): Seat[] {
  const least = Math.min(...s.players.map(total));
  return s.players.flatMap((p, seat) => (total(p) === least ? [seat] : []));
}
/** The higher the better, for the lobby. */
export const scores = (s: GameState): number[] => s.players.map((p) => -toPar(s, p));
