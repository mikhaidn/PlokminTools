/**
 * The game: up to eight people throw stars at the same targets until time runs out. Whoever's star
 * gets there first has the target. Pure: `stepGame` makes a new state and never changes the old
 * one, so a throw that arrives late is still judged by when it was made.
 */
import { random } from '../../src/motion/random.ts';
import { MOST_SEATS, type Seat } from '../../src/motion/seats.ts';
import { FIELDS, type Field, type Shape } from './field.ts';

export const TICKS_PER_SECOND = 120;
export const MS_PER_TICK = 1000 / TICKS_PER_SECOND;
const secs = (n: number) => Math.round(n * TICKS_PER_SECOND);

export const LENGTHS = [60, 30, 90] as const;

export interface Config {
  seconds: (typeof LENGTHS)[number];
  shape: Shape;
}

/** Straw rounds with rings, wooden ninja that run past, darumas that are small and soon gone, and a lucky cat to leave alone. */
export type Kind = 'round' | 'ninja' | 'daruma' | 'cat';

export const SIZE: Record<Kind, number> = { round: 0.88, ninja: 0.72, daruma: 0.56, cat: 0.74 };
/** A star that only clips the edge still counts. */
const EDGE = 0.12;
/** How far from the middle of a round, as a share of its size, each ring reaches. */
export const RINGS = [
  { reach: 0.3, points: 3 },
  { reach: 0.65, points: 2 },
] as const;
const CAT = -3;

export type Input =
  | { k: 'start'; seats: readonly Seat[]; seed: number }
  | { k: 'stop' }
  | { k: 'config'; config: Config }
  /** Somebody turned up in the middle of a game. */
  | { k: 'join'; seat: Seat }
  /** x and y are -1 to 1, right and up. */
  | { k: 'throw'; seat: Seat; x: number; y: number; power: number };

export interface GameEvent {
  /** The same event keeps its id when history is replayed, so it is heard once. */
  id: string;
  kind: 'count' | 'go' | 'throw' | 'hit' | 'bullseye' | 'daruma' | 'cat' | 'wall' | 'beaten' | 'rush' | 'end';
  /** Whose star it was. */
  seat: Seat | null;
}

export interface Player {
  score: number;
  /** Hits in a row, and the most so far. */
  streak: number;
  best: number;
  hits: number;
  thrown: number;
  /** When the next star is in the hand. */
  readyAt: number;
}

export interface Star {
  id: string;
  seat: Seat;
  /** Where it is going, and when it leaves and lands. */
  x: number;
  y: number;
  from: number;
  lands: number;
  /** Stuck in the wall, or knocked away because somebody else had the target already. */
  landed: 'wall' | 'beaten' | null;
}

export interface Target {
  id: number;
  kind: Kind;
  /** Which of the field's places it has, or -1 - n for its track n. */
  place: number;
  x: number;
  y: number;
  /** Units a second, for those that run. */
  vx: number;
  born: number;
  until: number;
  /** Who hit it, when, for how much, and where the star is in it. */
  hit: { seat: Seat; at: number; points: number; dx: number; dy: number } | null;
}

export interface GameState {
  tick: number;
  config: Config;
  phase: 'idle' | 'ready' | 'playing' | 'over';
  since: number;
  /** Games started, to tell events of one from the next. */
  game: number;
  rng: number;
  /** By seat; null for a seat nobody is in. Kept after the end, for the result. */
  players: readonly (Player | null)[];
  stars: readonly Star[];
  targets: readonly Target[];
  made: number;
  nextAt: number;
  events: readonly GameEvent[];
}

const READY = secs(3);
/** Long enough to see the last stars land. */
const OVER = secs(2);
/** Everything counts double for this long at the end. */
export const RUSH_SECONDS = 10;
const RELOAD = secs(0.3);
/** The slowest and the fastest star, in seconds to the target. */
const [SLOW, FAST] = [0.42, 0.22];
export const flightTicks = (power: number): number => secs(SLOW + (FAST - SLOW) * power);
/** A target has to come up before it can be hit, and goes down again after. */
export const RISE = secs(0.22);
export const SINK = secs(0.25);
/** How long a target that was hit keeps its place. Longer than any throw is late, so nobody sees the next one change its mind. */
export const FALL = secs(0.9);
const STUCK = secs(1.6);

const NEW_PLAYER: Player = { score: 0, streak: 0, best: 0, hits: 0, thrown: 0, readyAt: 0 };
const nobody: readonly null[] = Array.from({ length: MOST_SEATS }, () => null);

export function initialGame(config: Config): GameState {
  return { tick: 0, config, phase: 'idle', since: 0, game: 0, rng: 0, players: nobody, stars: [], targets: [], made: 0, nextAt: 0, events: [] };
}

export const fieldOf = (s: GameState): Field => FIELDS[s.config.shape];
export const playing = (s: GameState): boolean => s.phase !== 'idle';
/** A game has been played to the end and its result is up. */
export const finished = (s: GameState): boolean => s.phase === 'idle' && s.players.some(Boolean);
export const seatsIn = (s: GameState): Seat[] => s.players.flatMap((p, seat) => (p ? [seat] : []));

/** Ticks until time is up. */
export function ticksLeft(s: GameState): number {
  const all = secs(s.config.seconds);
  return s.phase === 'ready' ? all : s.phase === 'playing' ? all - (s.tick - s.since) : 0;
}
export const inRush = (s: GameState): boolean => s.phase === 'over' || (s.phase === 'playing' && ticksLeft(s) <= secs(RUSH_SECONDS));

/** Three hits in a row make every hit worth one more, and six two more, until a miss. */
export const bonus = (streak: number): number => Math.min(2, Math.floor(streak / 3));

export const placeAt = (t: Target, tick: number): { x: number; y: number } => ({ x: t.x + (t.vx * (tick - t.born)) / TICKS_PER_SECOND, y: t.y });

export function stepGame(prev: GameState, inputs: readonly Input[]): GameState {
  let s = prev;
  for (const i of inputs) s = applyInput(s, i);
  s = { ...s, tick: s.tick + 1 };
  if (s.phase === 'idle') return s;
  const passed = s.tick - s.since;
  if (s.phase === 'ready') {
    if (passed >= READY) s = emit({ ...s, phase: 'playing', since: s.tick, nextAt: s.tick }, 'go');
    else if (passed % secs(1) === 1) s = emit(s, 'count', null, passed);
    return s;
  }
  s = land(s);
  if (s.phase === 'playing') {
    if (ticksLeft(s) === secs(RUSH_SECONDS)) s = emit(s, 'rush');
    s = ticksLeft(s) <= 0 ? emit({ ...s, phase: 'over', since: s.tick }, 'end') : spawn(s);
  } else if (passed > OVER) return { ...s, phase: 'idle', stars: [], targets: [] };
  const targets = s.targets.filter((t) => s.tick <= (t.hit ? t.hit.at + FALL : t.until + SINK));
  return targets.length < s.targets.length ? { ...s, targets } : s;
}

function emit(s: GameState, kind: GameEvent['kind'], seat: Seat | null = null, detail: string | number = ''): GameState {
  return { ...s, events: [...s.events.slice(-79), { id: `${s.game}:${kind}:${detail}`, kind, seat }] };
}

const clean = (s: GameState, config: Config): GameState => ({ ...initialGame(config), tick: s.tick, game: s.game });
const change = (s: GameState, seat: Seat, to: Partial<Player>): GameState => ({ ...s, players: s.players.map((p, n) => (n === seat && p ? { ...p, ...to } : p)) });

function applyInput(s: GameState, i: Input): GameState {
  switch (i.k) {
    case 'start':
      return { ...clean(s, s.config), phase: 'ready', since: s.tick, game: s.game + 1, rng: i.seed, players: nobody.map((_, n) => (i.seats.includes(n) ? NEW_PLAYER : null)) };
    case 'stop':
      return clean(s, s.config);
    case 'config':
      return clean(s, i.config);
    case 'join':
      return playing(s) && s.players[i.seat] === null ? { ...s, players: s.players.map((p, n) => (n === i.seat ? NEW_PLAYER : p)) } : s;
    case 'throw': {
      const p = s.players[i.seat];
      if (!p || s.phase !== 'playing' || s.tick < p.readyAt) return s;
      const { w, h } = fieldOf(s);
      const id = `${i.seat}.${p.thrown}`;
      const star: Star = { id, seat: i.seat, x: i.x * w, y: i.y * h, from: s.tick, lands: s.tick + flightTicks(i.power), landed: null };
      return emit({ ...change(s, i.seat, { thrown: p.thrown + 1, readyAt: s.tick + RELOAD }), stars: [...s.stars, star] }, 'throw', i.seat, id);
    }
  }
}

/** What a star that lands here has hit. Runners pass in front of everything else. */
function struck(s: GameState, star: Star): Target | null {
  const under = s.targets.filter((t) => {
    if (s.tick < t.born + RISE || s.tick > t.until) return false;
    const { x, y } = placeAt(t, s.tick);
    return Math.hypot(star.x - x, star.y - y) <= SIZE[t.kind] + EDGE;
  });
  const front = (t: Target) => (t.hit ? 0 : 2) + (t.kind === 'ninja' ? 1 : 0);
  return under.sort((a, b) => front(b) - front(a) || a.id - b.id)[0] ?? null;
}

function worth(kind: Kind, off: number): number {
  switch (kind) {
    case 'round':
      return RINGS.find((r) => off <= r.reach)?.points ?? 1;
    case 'ninja':
      return 3;
    case 'daruma':
      return 5;
    case 'cat':
      return CAT;
  }
}

function land(s: GameState): GameState {
  const gone = (star: Star) => star.landed !== null && s.tick - star.lands > STUCK;
  if (s.stars.some(gone)) s = { ...s, stars: s.stars.filter((star) => !gone(star)) };
  for (const star of s.stars) {
    if (star.landed || star.lands > s.tick) continue;
    const target = struck(s, star);
    const put = (landed: 'wall' | 'beaten') => ({ ...s, stars: s.stars.map((x) => (x === star ? { ...x, landed } : x)) });
    const p = s.players[star.seat]!;
    if (!target) s = emit(change(put('wall'), star.seat, { streak: 0 }), 'wall', star.seat, star.id);
    // Somebody was quicker. That is no miss.
    else if (target.hit) s = emit(put('beaten'), 'beaten', star.seat, star.id);
    else s = score({ ...s, stars: s.stars.filter((x) => x !== star) }, star, target, p);
  }
  return s;
}

function score(s: GameState, star: Star, target: Target, p: Player): GameState {
  const { x, y } = placeAt(target, s.tick);
  const [dx, dy] = [star.x - x, star.y - y];
  const base = worth(target.kind, Math.hypot(dx, dy) / SIZE[target.kind]);
  const cat = target.kind === 'cat';
  const streak = cat ? 0 : p.streak + 1;
  const points = cat ? base : (base + bonus(streak)) * (inRush(s) ? 2 : 1);
  const targets = s.targets.map((t) => (t === target ? { ...t, hit: { seat: star.seat, at: s.tick, points, dx, dy } } : t));
  const next = change({ ...s, targets }, star.seat, { score: Math.max(0, p.score + points), streak, best: Math.max(p.best, streak), hits: p.hits + (cat ? 0 : 1) });
  const kind = target.kind === 'cat' || target.kind === 'daruma' ? target.kind : target.kind === 'round' && base === RINGS[0].points ? 'bullseye' : 'hit';
  return emit(next, kind, star.seat, star.id);
}

/** Brings up another target when there are too few for this many people. */
function spawn(s: GameState): GameState {
  const people = seatsIn(s).length;
  const rush = inRush(s);
  if (s.tick < s.nextAt || s.targets.length >= Math.min(11, people + 4) + (rush ? 1 : 0)) return s;
  let { rng } = s;
  const roll = () => {
    const { value, next } = random(rng);
    rng = next;
    return value;
  };
  const field = fieldOf(s);
  const taken = new Set(s.targets.map((t) => t.place));
  const free = field.places.flatMap((_, n) => (taken.has(n) ? [] : [n]));
  const tracks = field.tracks.flatMap((_, n) => (taken.has(-1 - n) ? [] : [n]));
  const cats = s.targets.filter((t) => t.kind === 'cat').length;

  const luck = roll();
  let kind: Kind = luck < 0.13 ? 'cat' : luck < 0.36 ? 'ninja' : luck < (rush ? 0.6 : 0.48) ? 'daruma' : 'round';
  if ((kind === 'cat' && cats > people / 4) || (kind === 'ninja' && !tracks.length)) kind = 'round';
  const pick = (from: readonly number[]) => from[Math.floor(roll() * from.length)]!;
  const base = { id: s.made, kind, born: s.tick, hit: null };
  let target: Target;
  if (kind === 'ninja') {
    const track = pick(tracks);
    const way = roll() < 0.5 ? 1 : -1;
    const speed = 2.4 + roll() * 1.8;
    const edge = field.w + 1;
    target = { ...base, place: -1 - track, x: -way * edge, y: field.tracks[track]!, vx: way * speed, until: s.tick + secs((2 * edge) / speed) };
  } else {
    const place = pick(free);
    const { x, y } = field.places[place]!;
    const life = kind === 'daruma' ? 2 : kind === 'cat' ? 3.5 : 4 + roll() * 2;
    target = { ...base, place, x, y, vx: 0, until: s.tick + secs(life) };
  }
  const gap = (0.2 + roll() * 0.5) / (1 + people / 4);
  return { ...s, rng, made: s.made + 1, targets: [...s.targets, target], nextAt: s.tick + secs(gap) };
}

/** Whoever has the most points, best first. Nobody wins with none. */
export function leaders(s: GameState): Seat[] {
  const most = Math.max(1, ...s.players.map((p) => p?.score ?? 0));
  return s.players.flatMap((p, seat) => (p?.score === most ? [seat] : []));
}
