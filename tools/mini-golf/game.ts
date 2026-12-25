/**
 * The game: whose turn it is, every ball on the hole, and the card. Up to eight people take turns,
 * one putt each, or all play the hole at the same time. Pure: `stepGame` makes a new state and
 * never changes the old one, so a putt that arrives late can be put where it belongs.
 */
import { ballAt, putt, rollBall, speedOf, type Ball, type Bump } from './ball.ts';
import { facing, HOLES, type Hole, type P2 } from './course.ts';

export const TICKS_PER_SECOND = 120;
export const MS_PER_TICK = 1000 / TICKS_PER_SECOND;

export const MODES = ['turns', 'together'] as const;
export type Mode = (typeof MODES)[number];
export const LENGTHS = [3, 6, 9] as const;
export const PLAYERS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

/** After this many putts somebody picks up the ball and writes down one more. */
export const MOST_PUTTS = 6;
/** Radians that a full aim to the side is worth, and one step of turning around. */
export const AIM_FULL = (40 * Math.PI) / 180;
export const TURN = (30 * Math.PI) / 180;

export interface Config {
  mode: Mode;
  players: (typeof PLAYERS)[number];
  holes: (typeof LENGTHS)[number];
  /** Which hole of the course comes first, counting from 0. */
  from: number;
}

export type Input =
  | { k: 'start' }
  | { k: 'stop' }
  | { k: 'config'; config: Config }
  /** Don't wait any longer: whoever is still playing this hole picks up, or only the one whose turn it is. */
  | { k: 'skip' }
  /** Look and aim further round, one step left (-1) or right (1). */
  | { k: 'turn'; who: number; way: number }
  /** Aimed, and may take hold of the putter. */
  | { k: 'set'; who: number }
  /** The putter goes down to the ball, on this line. */
  | { k: 'grip'; who: number; aim: number }
  /** It rests behind the ball and may swing. */
  | { k: 'rest'; who: number }
  | { k: 'drop'; who: number }
  | { k: 'putt'; who: number; power: number; aim: number };

export interface GameEvent {
  /** The same event keeps its id when history is replayed, so it is heard once. */
  id: string;
  kind: 'putt' | Bump['kind'] | 'holed' | 'picked' | 'hole' | 'end';
  who: number;
  force: number;
}

export type Result = 'holed' | 'short' | 'water' | 'picked';

export interface Golfer {
  ball: Ball;
  /** `read` is the moment after a putt, to see how it went. */
  phase: 'ready' | 'rolling' | 'read' | 'done';
  since: number;
  /** On this hole, with a water penalty in it. */
  putts: number;
  /** Which way is ahead for them, in radians. */
  heading: number;
  aimed: boolean;
  held: { aim: number } | null;
  resting: boolean;
  /** The last thing they did was let go of the putter. */
  dropped: boolean;
  /** Where the last putt was made, and the way it went. */
  from: P2;
  result: Result | null;
}

export interface GameState {
  tick: number;
  config: Config;
  /** `intro` shows the hole, `card` the scores after it. */
  phase: 'idle' | 'intro' | 'playing' | 'card';
  since: number;
  /** Games started, to tell events of one from the next. */
  game: number;
  /** How many holes have been played before this one. */
  hole: number;
  /** Whose turn it is, when taking turns. */
  up: number;
  golfers: readonly Golfer[];
  /** What everybody wrote down, hole by hole. */
  cards: readonly (readonly number[])[];
  events: readonly GameEvent[];
}

export const INTRO = 3.4 * TICKS_PER_SECOND;
export const CARD = 5 * TICKS_PER_SECOND;
const READ: Record<Result, number> = { holed: 2 * TICKS_PER_SECOND, short: 0.9 * TICKS_PER_SECOND, water: 1.5 * TICKS_PER_SECOND, picked: 1.8 * TICKS_PER_SECOND };
/** No ball rolls for longer than this. */
const LONGEST = 20 * TICKS_PER_SECOND;

export const holeNumber = (s: GameState, played = s.hole): number => (s.config.from + played) % HOLES.length;
export const holeOf = (s: GameState): Hole => HOLES[holeNumber(s)]!;
export const secondsOf = (tick: number): number => tick / TICKS_PER_SECOND;
export const finished = (s: GameState): boolean => s.cards.every((c) => c.length === s.config.holes);
export const totalOf = (s: GameState, who: number): number => s.cards[who]!.reduce((a, b) => a + b, 0);
/** Compared with par, over the holes somebody has finished. */
export const overPar = (s: GameState, who: number): number => s.cards[who]!.reduce((sum, n, i) => sum + n - HOLES[holeNumber(s, i)]!.par, 0);
/** Whether somebody may putt now. */
export const mayPutt = (s: GameState, who: number): boolean => s.phase === 'playing' && s.golfers[who]?.phase === 'ready' && (s.config.mode === 'together' || s.up === who);

const golferAt = (hole: Hole, since: number): Golfer => ({ ball: ballAt(hole.tee), phase: 'ready', since, putts: 0, heading: facing(hole, hole.tee), aimed: false, held: null, resting: false, dropped: false, from: hole.tee, result: null });

export function initialGame(config: Config): GameState {
  const players = Array.from({ length: config.players }, (_, i) => i);
  const hole = HOLES[config.from % HOLES.length]!;
  return { tick: 0, config, phase: 'idle', since: 0, game: 0, hole: 0, up: 0, golfers: players.map(() => golferAt(hole, 0)), cards: players.map(() => []), events: [] };
}

const clean = (s: GameState, config: Config): GameState => ({ ...initialGame(config), tick: s.tick, since: s.tick, game: s.game });
const setGolfer = (s: GameState, who: number, change: Partial<Golfer>): GameState => ({ ...s, golfers: s.golfers.map((g, i) => (i === who ? { ...g, ...change } : g)) });

function emit(s: GameState, kind: GameEvent['kind'], who: number, force = 0, detail: string | number = ''): GameState {
  return { ...s, events: [...s.events.slice(-79), { id: `${s.game}:${s.hole}:${who}:${s.golfers[who]!.putts}:${kind}:${detail}`, kind, who, force }] };
}

export function stepGame(prev: GameState, inputs: readonly Input[]): GameState {
  let s = prev;
  for (const i of inputs) s = applyInput(s, i);
  s = { ...s, tick: s.tick + 1 };
  const waited = s.tick - s.since;
  if (s.phase === 'intro') return waited < INTRO ? s : { ...s, phase: 'playing', since: s.tick };
  if (s.phase === 'card') return waited < CARD ? s : nextHole(s);
  if (s.phase !== 'playing') return s;
  s.golfers.forEach((_, who) => (s = stepOne(s, who)));
  if (!s.golfers.every((g) => g.phase === 'done')) return s;
  // The last card needs no waiting: the final result says it all.
  if (finished(s)) return emit({ ...s, phase: 'idle', since: s.tick }, 'end', 0);
  return emit({ ...s, phase: 'card', since: s.tick }, 'hole', 0);
}

/** On to the next hole. Whoever has the fewest putts so far goes first. */
function nextHole(s: GameState): GameState {
  const next = { ...s, hole: s.hole + 1, phase: 'intro' as const, since: s.tick };
  const totals = s.golfers.map((_, who) => totalOf(s, who));
  return { ...next, up: totals.indexOf(Math.min(...totals)), golfers: s.golfers.map(() => golferAt(holeOf(next), s.tick)) };
}

function applyInput(s: GameState, i: Input): GameState {
  switch (i.k) {
    case 'start':
      return { ...clean(s, s.config), phase: 'intro', game: s.game + 1 };
    case 'stop':
      return clean(s, s.config);
    case 'config':
      return clean(s, i.config);
    case 'skip':
      if (s.phase !== 'playing') return s;
      return s.golfers.reduce((all, _, who) => (mayPutt(s, who) ? pickUp(all, who) : all), s);
  }
  if (!mayPutt(s, i.who)) return s;
  const golfer = s.golfers[i.who]!;
  switch (i.k) {
    case 'turn':
      return setGolfer(s, i.who, { heading: golfer.heading + Math.sign(i.way) * TURN });
    case 'set':
      return setGolfer(s, i.who, { aimed: true, dropped: false });
    case 'grip':
      return setGolfer(s, i.who, { held: { aim: i.aim }, dropped: false });
    case 'rest':
      return setGolfer(s, i.who, { resting: true });
    case 'drop':
      return setGolfer(s, i.who, { aimed: false, held: null, resting: false, dropped: true });
    case 'putt': {
      const heading = golfer.heading + i.aim * AIM_FULL;
      const { x, z } = golfer.ball;
      return emit(setGolfer(s, i.who, { phase: 'rolling', since: s.tick, putts: golfer.putts + 1, heading, aimed: false, held: null, resting: false, dropped: false, from: [x, z], ball: putt(golfer.ball, i.power, heading), result: null }), 'putt', i.who, i.power);
    }
  }
}

function stepOne(s: GameState, who: number): GameState {
  const g = s.golfers[who]!;
  if (g.phase === 'read') {
    const { ball } = rollBall(g.ball, holeOf(s), 0, 1 / TICKS_PER_SECOND);
    const next = ball.drop === g.ball.drop ? s : setGolfer(s, who, { ball });
    return s.tick - g.since < READ[g.result!] ? next : carryOn(next, who);
  }
  if (g.phase !== 'rolling') return s;
  const { ball, bumps } = rollBall(g.ball, holeOf(s), secondsOf(s.tick), 1 / TICKS_PER_SECOND);
  let next = setGolfer(s, who, { ball });
  for (const { kind, force, hits } of bumps) next = emit(next, kind, who, force, hits);
  if (ball.state === 'in') return write(emit(next, 'holed', who), who, 'holed');
  if (ball.state === 'wet') {
    next = setGolfer(next, who, { putts: g.putts + 1 });
    return next.golfers[who]!.putts >= MOST_PUTTS ? pickUp(next, who) : read(next, who, 'water');
  }
  if (ball.state !== 'still' && s.tick - g.since < LONGEST) return next;
  return g.putts >= MOST_PUTTS ? pickUp(next, who) : read(next, who, 'short');
}

const read = (s: GameState, who: number, result: Result): GameState => setGolfer(s, who, { phase: 'read', since: s.tick, result });

/** The hole is over for somebody. */
function write(s: GameState, who: number, result: 'holed' | 'picked'): GameState {
  const putts = result === 'picked' ? MOST_PUTTS + 1 : s.golfers[who]!.putts;
  return read({ ...s, cards: s.cards.map((c, i) => (i === who ? [...c, putts] : c)) }, who, result);
}

const pickUp = (s: GameState, who: number): GameState => write(emit(s, 'picked', who), who, 'picked');

/** The result has been seen: the ball lies ready again, and it is somebody's turn. */
function carryOn(s: GameState, who: number): GameState {
  const g = s.golfers[who]!;
  const hole = holeOf(s);
  if (g.result === 'holed' || g.result === 'picked') s = setGolfer(s, who, { phase: 'done', since: s.tick });
  else {
    const at: P2 = g.result === 'water' ? g.from : [g.ball.x, g.ball.z];
    s = setGolfer(s, who, { phase: 'ready', since: s.tick, ball: ballAt(at), heading: facing(hole, at) });
  }
  if (s.config.mode === 'together') return s;
  const order = s.golfers.map((_, i) => (who + 1 + i) % s.golfers.length);
  const up = order.find((i) => s.golfers[i]!.phase !== 'done');
  return up === undefined ? s : setGolfer({ ...s, up }, up, { since: s.tick });
}

/** How fast the fastest ball rolls, in metres a second, for the sound of it. */
export const loudest = (s: GameState): number => s.golfers.reduce((top, g) => (g.phase === 'rolling' && g.ball.drop === 0 ? Math.max(top, speedOf(g.ball)) : top), 0);
