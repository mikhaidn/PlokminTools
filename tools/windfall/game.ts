/**
 * The game: the wind throws fruit up in front of the washing, and hands cut it. Two players get the
 * same fruit, each on their own sheet. Pure: `stepGame` makes a new state and never changes the old
 * one, so a hand that the camera saw late still cuts what was there when it moved.
 */
import { random } from '../../src/motion/random.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { fieldOf, MOST_PLAYERS, type Field, type Shape } from './field.ts';

export const TICKS_PER_SECOND = 120;
export const MS_PER_TICK = 1000 / TICKS_PER_SECOND;
const secs = (n: number) => Math.round(n * TICKS_PER_SECOND);

export const LENGTHS = [60, 30, 90] as const;

export interface Config {
  seconds: (typeof LENGTHS)[number];
  shape: Shape;
  /** 1, or more for a camera that needs bigger targets. */
  reach: number;
}

/** A pumpkin takes several cuts, and a wasps' nest is better left alone. */
export type Kind = 'apple' | 'pear' | 'plum' | 'golden' | 'pumpkin' | 'nest';

export const SIZE: Record<Kind, number> = { apple: 0.74, pear: 0.8, plum: 0.6, golden: 0.62, pumpkin: 1.4, nest: 0.85 };
export const POINTS: Record<Kind, number> = { apple: 1, pear: 1, plum: 2, golden: 5, pumpkin: 1, nest: -3 };
/** How many cuts the pumpkin takes, and what the last one is worth. */
export const PUMPKIN_CUTS = 5;
const PUMPKIN_BURSTS = 5;
/** A blade that only clips the edge still counts. */
const EDGE = 0.22;
/** The nest is the other way around: it has to be hit properly. */
const NEST_EDGE = -0.12;

export type Input =
  | { k: 'start'; players: number; seed: number }
  | { k: 'stop' }
  | { k: 'config'; config: Config }
  /** A hand went from one place to another on its sheet, and took this many ticks. */
  | { k: 'blade'; seat: Seat; x0: number; y0: number; x1: number; y1: number; ticks: number };

export interface GameEvent {
  /** The same event keeps its id when history is replayed, so it is heard once. */
  id: string;
  kind: 'count' | 'go' | 'gust' | 'cut' | 'golden' | 'chop' | 'burst' | 'sting' | 'combo' | 'gale' | 'end';
  /** Whose it was. */
  seat: Seat | null;
}

export interface Cut {
  at: number;
  x: number;
  y: number;
  /** Which way the blade went, in radians. */
  angle: number;
  points: number;
}

export interface Fruit {
  id: number;
  kind: Kind;
  /** Where it comes up, how fast, and what pulls it down again. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  /** Radians a second. */
  spin: number;
  born: number;
  cuts: readonly Cut[];
  /** Cut for good. */
  done: number | null;
}

/** Juice on the sheet, which stays there. */
export interface Stain {
  id: string;
  kind: Kind;
  x: number;
  y: number;
}

export interface Player {
  score: number;
  /** Fruit cut, out of what came up. */
  cut: number;
  /** The most in one go. */
  best: number;
  fruit: readonly Fruit[];
  stains: readonly Stain[];
  /** What has been cut just now without a pause, and where the last of it was. */
  chain: { n: number; at: number; x: number; y: number };
  /** The last few of those that were worth something. */
  combos: readonly { n: number; at: number; x: number; y: number }[];
  /** Until then the wasps are too close to cut anything. */
  stungUntil: number;
}

export interface GameState {
  tick: number;
  config: Config;
  phase: 'idle' | 'ready' | 'playing' | 'over';
  since: number;
  /** Games started, to tell events of one from the next. */
  game: number;
  rng: number;
  players: readonly Player[];
  /** Everything that has come up so far, and how much of it was worth cutting. */
  made: number;
  ripe: number;
  nextAt: number;
  pumpkins: number;
  events: readonly GameEvent[];
}

const READY = secs(3);
/** The last fruit comes down before the result is up. */
const OVER = secs(2.4);
/** The wind gets up for this long at the end. */
export const GALE_SECONDS = 10;
/** Fruit cut within this of each other is one go, and this many make it worth something. */
const CHAIN = secs(0.32);
export const COMBO = 3;
const STUNG = secs(0.9);
/** Between two cuts in the same pumpkin, or one swing would go through all of it. */
const CHOP = secs(0.2);
/** How long halves stay around. */
const HALVES = secs(1.6);
const MOST_STAINS = 70;

const NEW_PLAYER: Player = { score: 0, cut: 0, best: 0, fruit: [], stains: [], chain: { n: 0, at: 0, x: 0, y: 0 }, combos: [], stungUntil: 0 };

export function initialGame(config: Config): GameState {
  return { tick: 0, config, phase: 'idle', since: 0, game: 0, rng: 0, players: [], made: 0, ripe: 0, nextAt: 0, pumpkins: 0, events: [] };
}

export const fieldFor = (s: GameState): Field => fieldOf(s.config.shape, Math.max(1, s.players.length));
export const playing = (s: GameState): boolean => s.phase !== 'idle';
/** A game has been played to the end and its result is up. */
export const finished = (s: GameState): boolean => s.phase === 'idle' && s.players.length > 0;

/** Ticks until time is up. */
export function ticksLeft(s: GameState): number {
  const all = secs(s.config.seconds);
  return s.phase === 'ready' ? all : s.phase === 'playing' ? all - (s.tick - s.since) : 0;
}
export const inGale = (s: GameState): boolean => s.phase === 'over' || (s.phase === 'playing' && ticksLeft(s) <= secs(GALE_SECONDS));

export function placeAt(f: Fruit, tick: number): { x: number; y: number } {
  const t = (tick - f.born) / TICKS_PER_SECOND;
  return { x: f.x + f.vx * t, y: f.y + f.vy * t - (f.gravity * t * t) / 2 };
}

export function stepGame(prev: GameState, inputs: readonly Input[]): GameState {
  let s = prev;
  for (const i of inputs) s = applyInput(s, i);
  s = { ...s, tick: s.tick + 1 };
  if (s.phase === 'idle') return s;
  const passed = s.tick - s.since;
  if (s.phase === 'ready') {
    if (passed >= READY) return emit({ ...s, phase: 'playing', since: s.tick, nextAt: s.tick + secs(0.5) }, 'go');
    return passed % secs(1) === 1 ? emit(s, 'count', null, passed) : s;
  }
  if (s.phase === 'playing') {
    if (ticksLeft(s) === secs(GALE_SECONDS)) s = emit(s, 'gale');
    s = ticksLeft(s) <= 0 ? emit({ ...s, phase: 'over', since: s.tick }, 'end') : blow(s);
  } else if (passed > OVER) return { ...closeChains(s, true), phase: 'idle' };
  return closeChains(tidy(s), false);
}

function emit(s: GameState, kind: GameEvent['kind'], seat: Seat | null = null, detail: string | number = ''): GameState {
  return { ...s, events: [...s.events.slice(-59), { id: `${s.game}:${kind}:${seat ?? ''}:${detail}`, kind, seat }] };
}
const change = (s: GameState, seat: Seat, to: Partial<Player>): GameState => ({ ...s, players: s.players.map((p, n) => (n === seat ? { ...p, ...to } : p)) });

function applyInput(s: GameState, i: Input): GameState {
  const clean = (config: Config): GameState => ({ ...initialGame(config), tick: s.tick, game: s.game });
  switch (i.k) {
    case 'start': {
      const players = Array.from({ length: Math.min(MOST_PLAYERS, Math.max(1, i.players)) }, () => NEW_PLAYER);
      return { ...clean(s.config), phase: 'ready', since: s.tick, game: s.game + 1, rng: i.seed, players };
    }
    case 'stop':
      return clean(s.config);
    case 'config':
      return clean(i.config);
    case 'blade':
      return s.phase === 'playing' || s.phase === 'over' ? swing(s, i) : s;
  }
}

/** Forgets what has fallen. */
function tidy(s: GameState): GameState {
  const floor = -fieldFor(s).h - 2.5;
  const gone = (f: Fruit) => (f.done !== null ? s.tick - f.done > HALVES : s.tick - f.born > secs(1) && placeAt(f, s.tick).y < floor);
  if (!s.players.some((p) => p.fruit.some(gone))) return s;
  return { ...s, players: s.players.map((p) => (p.fruit.some(gone) ? { ...p, fruit: p.fruit.filter((f) => !gone(f)) } : p)) };
}

// ---------- Cutting ----------

/** How close a moving point came to a moving fruit, by where each was at the start and the end. */
function closest(f: Fruit, b: Extract<Input, { k: 'blade' }>, tick: number): number {
  const [f0, f1] = [placeAt(f, Math.max(f.born, tick - b.ticks)), placeAt(f, tick)];
  const [ax, ay] = [b.x0 - f0.x, b.y0 - f0.y];
  const [dx, dy] = [b.x1 - f1.x - ax, b.y1 - f1.y - ay];
  const long = dx * dx + dy * dy;
  const part = long ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / long)) : 0;
  return Math.hypot(ax + part * dx, ay + part * dy);
}

function swing(s: GameState, b: Extract<Input, { k: 'blade' }>): GameState {
  const p = s.players[b.seat];
  if (!p || s.tick < p.stungUntil) return s;
  const { scale } = fieldFor(s);
  const hit = (f: Fruit) => {
    if (f.done !== null || f.born >= s.tick) return false;
    const last = f.cuts.at(-1);
    if (last && s.tick - last.at < CHOP) return false;
    const size = f.kind === 'nest' ? SIZE.nest + NEST_EDGE : (SIZE[f.kind] + EDGE) * s.config.reach;
    return closest(f, b, s.tick) <= size * scale;
  };
  const angle = Math.atan2(b.y1 - b.y0, b.x1 - b.x0);
  for (const f of p.fruit) if (hit(f)) s = cut(s, b.seat, f, angle);
  return s;
}

function cut(s: GameState, seat: Seat, f: Fruit, angle: number): GameState {
  const p = s.players[seat]!;
  const { x, y } = placeAt(f, s.tick);
  const last = f.kind !== 'pumpkin' || f.cuts.length + 1 >= PUMPKIN_CUTS;
  const points = f.kind === 'pumpkin' && last ? PUMPKIN_BURSTS : POINTS[f.kind];
  const nest = f.kind === 'nest';
  const id = `${f.id}.${f.cuts.length}`;
  const next: Fruit = { ...f, cuts: [...f.cuts, { at: s.tick, x, y, angle, points }], done: last ? s.tick : null };
  // A pumpkin is one thing, however often it is cut.
  const chain = nest ? { ...NEW_PLAYER.chain } : last ? { n: p.chain.n + 1, at: s.tick, x, y } : p.chain;
  const to: Partial<Player> = {
    score: Math.max(0, p.score + points),
    fruit: p.fruit.map((o) => (o === f ? next : o)),
    chain,
    ...(nest ? { stungUntil: s.tick + STUNG } : { stains: [...p.stains.slice(1 - MOST_STAINS), { id: `${s.game}.${seat}.${id}`, kind: f.kind, x, y }] }),
    ...(last && !nest && { cut: p.cut + 1 }),
  };
  const kind = nest ? 'sting' : f.kind === 'golden' ? 'golden' : f.kind === 'pumpkin' ? (last ? 'burst' : 'chop') : 'cut';
  return emit(change(s, seat, to), kind, seat, id);
}

/** A pause ends a go. Three or more in one go are worth as many points again. */
function closeChains(s: GameState, now: boolean): GameState {
  s.players.forEach(({ chain, score, best, combos }, seat) => {
    if (!chain.n || (!now && s.tick - chain.at <= CHAIN)) return;
    const { n, x, y } = chain;
    s = change(s, seat, { chain: NEW_PLAYER.chain, best: Math.max(best, n) });
    if (n >= COMBO) s = emit(change(s, seat, { score: score + n, combos: [...combos.slice(-2), { n, at: s.tick, x, y }] }), 'combo', seat, s.tick);
  });
  return s;
}

// ---------- The wind ----------

/** Throws up the next few, the same for everybody. */
function blow(s: GameState): GameState {
  if (s.tick < s.nextAt) return s;
  let { rng } = s;
  const roll = (lo = 0, hi = 1) => {
    const { value, next } = random(rng);
    rng = next;
    return lo + (hi - lo) * value;
  };
  const field = fieldFor(s);
  const passed = (s.tick - s.since) / TICKS_PER_SECOND;
  const gale = inGale(s);
  const part = passed / s.config.seconds;

  /** Comes up at `x`, and is highest at `tx`, `ty`. */
  const toss = (kind: Kind, later: number, gravity = field.gravity): Fruit => {
    const y = -field.h - 1.6;
    const reach = field.body;
    const [tx, ty] = [roll(-0.95, 0.95) * reach, field.shoulders + roll(kind === 'pumpkin' ? 0.1 : -0.1, kind === 'pumpkin' ? 0.3 : 0.75) * reach];
    const x = Math.max(-field.lane + 0.8, Math.min(field.lane - 0.8, tx + roll(-0.55, 0.55) * reach));
    const vy = Math.sqrt(2 * gravity * (ty - y));
    const up = vy / gravity;
    return { id: 0, kind, x, y, vx: (tx - x) / up, vy, gravity, spin: roll(-2.6, 2.6), born: s.tick + secs(later), cuts: [], done: null };
  };

  const fresh: Fruit[] = [];
  let gap: number;
  // Once half way through, and once as the wind gets up.
  if (s.pumpkins < (gale ? 2 : part > 0.45 ? 1 : 0)) {
    fresh.push(toss('pumpkin', 0, field.gravity * 0.3));
    gap = 1.6;
  } else {
    const most = gale ? 5 : 2 + Math.min(3, Math.floor(part * 5));
    const count = passed < 3 ? 1 : 1 + Math.floor(roll(0, most));
    for (let n = 0; n < count; n++) {
      const luck = roll();
      const kind: Kind = luck < 0.05 ? 'golden' : luck < 0.28 ? 'plum' : luck < 0.6 ? 'pear' : 'apple';
      fresh.push(toss(kind, n * roll(0.04, 0.2)));
    }
    // Not before everybody has the hang of it.
    if (passed > 6 && roll() < 0.24) fresh.push(toss('nest', roll(0, 0.3)));
    gap = gale ? roll(0.45, 0.8) : roll(0.95, 1.5) - 0.3 * part;
  }
  const fruit = fresh.map((f, n) => ({ ...f, id: s.made + n }));
  return emit(
    {
      ...s, rng, made: s.made + fruit.length,
      ripe: s.ripe + fruit.filter((f) => f.kind !== 'nest').length,
      pumpkins: s.pumpkins + fruit.filter((f) => f.kind === 'pumpkin').length,
      players: s.players.map((p) => ({ ...p, fruit: [...p.fruit, ...fruit] })),
      nextAt: s.tick + secs(gap),
    },
    'gust', null, s.made,
  );
}

/** Whoever has the most points. Nobody wins with none. */
export function leaders(s: GameState): Seat[] {
  const most = Math.max(1, ...s.players.map((p) => p.score));
  return s.players.flatMap((p, seat) => (p.score === most ? [seat] : []));
}
