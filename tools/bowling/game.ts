/**
 * The game: who is up on which lane, the ball rolling, the pins, and the card. Up to eight
 * people bowl at once on a lane each, or take turns on one. Pure: `stepGame` makes a new state and
 * never changes the old one, so a ball that arrives late can be put where it belongs.
 */
import { atRest, isSplit, rack, standing, STEP, stepLane, STEPS, throwBall, type Ball, type Pin } from './pins.ts';
import { PINS, scoreCard, type Card } from './score.ts';

export const TICKS_PER_SECOND = 120;
export const MS_PER_TICK = 1000 / TICKS_PER_SECOND;

/** A lane each and no waiting, or one lane, taking turns if there are more of you. */
export const MODES = ['together', 'turns'] as const;
export type Mode = (typeof MODES)[number];
/** The usual one first. */
export const LENGTHS = [3, 1, 5, 10] as const;
export const PLAYERS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

export interface Config {
  mode: Mode;
  players: (typeof PLAYERS)[number];
  frames: (typeof LENGTHS)[number];
}

export type Input =
  | { k: 'start' }
  | { k: 'stop' }
  | { k: 'config'; config: Config }
  /** Whoever is up moves their feet, one step left (-1) or right (1). */
  | { k: 'step'; lane: number; way: number }
  /** Whoever is up is pointing at the pins and may swing. */
  | { k: 'set'; lane: number }
  /** The arm is going back with the ball, on this line. */
  | { k: 'grip'; lane: number; aim: number }
  /** They didn't throw it after all. */
  | { k: 'drop'; lane: number }
  | { k: 'bowl'; lane: number; power: number; aim: number; hook: number };

export interface GameEvent {
  /** The same event keeps its id when history is replayed, so it is heard once. */
  id: string;
  kind: 'roll' | 'pin' | 'gutter' | 'strike' | 'spare' | 'done' | 'end';
  lane: number;
}

/** What the last ball did. */
export interface Outcome {
  kind: 'strike' | 'spare' | 'split' | 'gutter' | 'pins';
  pins: number;
  /** Strikes in a row, this one included. */
  streak: number;
}

export interface Lane {
  /** Players on this lane, in order, and whose turn it is. */
  roster: readonly number[];
  up: number;
  phase: 'ready' | 'rolling' | 'clear' | 'done';
  since: number;
  /** Pointed, and may swing. */
  aimed: boolean;
  held: { aim: number; at: number } | null;
  /** The last thing they did was give up on a swing. */
  dropped: boolean;
  ball: Ball | null;
  pins: readonly Pin[];
  /** Pins this ball faced. */
  faced: number;
  speed: number;
  outcome: Outcome | null;
}

export interface GameState {
  tick: number;
  config: Config;
  phase: 'idle' | 'playing';
  /** Games started, to tell events of one from the next. */
  game: number;
  /** Every ball of every player. */
  rolls: readonly (readonly number[])[];
  /** Where every player stands: steps to the right of the middle. */
  steps: readonly number[];
  lanes: readonly Lane[];
  /** When the last lane finished. */
  overAt: number | null;
  events: readonly GameEvent[];
}

/** The pins and the ball never take longer than this to settle. */
const LONGEST = 9 * TICKS_PER_SECOND;
/** Reading the result, while the machine clears up. */
export const CLEAR = 1.9 * TICKS_PER_SECOND;
const ENDING = 1.2 * TICKS_PER_SECOND;

const newLane = (roster: readonly number[]): Lane => ({ roster, up: 0, phase: 'ready', since: 0, aimed: false, held: null, dropped: false, ball: null, pins: rack(), faced: PINS, speed: 0, outcome: null });

export function initialGame(config: Config): GameState {
  const players = Array.from({ length: config.players }, (_, i) => i);
  const lanes = config.mode === 'together' ? players.map((p) => [p]) : [players];
  return { tick: 0, config, phase: 'idle', game: 0, rolls: players.map(() => []), steps: players.map(() => 0), lanes: lanes.map(newLane), overAt: null, events: [] };
}

export const cardOf = (s: GameState, player: number): Card => scoreCard(s.rolls[player]!, s.config.frames);
/** Metres to the right of the middle that whoever is up on a lane bowls from. */
export const feetOf = (s: GameState, l: Lane): number => s.steps[playerUp(l)]! * STEP;
export const playerUp = (l: Lane): number => l.roster[l.up]!;
export const finished = (s: GameState): boolean => s.rolls.every((_, p) => !cardOf(s, p).next);

export function stepGame(prev: GameState, inputs: readonly Input[]): GameState {
  let s = prev;
  for (const i of inputs) s = applyInput(s, i);
  s = { ...s, tick: s.tick + 1 };
  if (s.phase !== 'playing') return s;
  s.lanes.forEach((_, n) => (s = stepOne(s, n)));
  if (s.overAt === null && s.lanes.every((l) => l.phase === 'done')) s = emit({ ...s, overAt: s.tick }, 'end', 0);
  if (s.overAt !== null && s.tick - s.overAt > ENDING) return { ...s, phase: 'idle' };
  return s;
}

const setLane = (s: GameState, n: number, change: Partial<Lane>): GameState => ({ ...s, lanes: s.lanes.map((l, i) => (i === n ? { ...l, ...change } : l)) });

function emit(s: GameState, kind: GameEvent['kind'], lane: number, detail: string | number = ''): GameState {
  const balls = s.lanes[lane]!.roster.reduce((sum, p) => sum + s.rolls[p]!.length, 0);
  return { ...s, events: [...s.events.slice(-79), { id: `${s.game}:${lane}:${balls}:${kind}:${detail}`, kind, lane }] };
}

const clean = (s: GameState, config: Config): GameState => ({ ...initialGame(config), tick: s.tick, game: s.game });

function applyInput(s: GameState, i: Input): GameState {
  switch (i.k) {
    case 'start':
      return { ...clean(s, s.config), phase: 'playing', game: s.game + 1 };
    case 'stop':
      return clean(s, s.config);
    case 'config':
      return clean(s, i.config);
  }
  const lane = s.lanes[i.lane];
  if (!lane || s.phase !== 'playing') return s;
  switch (i.k) {
    case 'step': {
      // On a shared lane, only once it is clear whose feet these are.
      if (lane.roster.length > 1 && lane.phase !== 'ready') return s;
      return { ...s, steps: s.steps.map((n, p) => (p === playerUp(lane) ? Math.min(STEPS, Math.max(-STEPS, n + Math.sign(i.way))) : n)) };
    }
    case 'set':
      return setLane(s, i.lane, { aimed: true, dropped: false });
    case 'grip':
      return lane.phase === 'done' ? s : setLane(s, i.lane, { held: { aim: i.aim, at: s.tick }, dropped: false });
    case 'drop':
      return setLane(s, i.lane, { aimed: false, held: null, dropped: lane.phase === 'ready' });
    case 'bowl': {
      if (lane.phase !== 'ready') return setLane(s, i.lane, { aimed: false, held: null });
      const ball = throwBall(i.power, i.aim, i.hook, feetOf(s, lane));
      return emit(setLane(s, i.lane, { phase: 'rolling', since: s.tick, aimed: false, held: null, dropped: false, ball, faced: lane.pins.length, speed: ball.vz, outcome: null }), 'roll', i.lane);
    }
  }
}

function stepOne(s: GameState, n: number): GameState {
  const lane = s.lanes[n]!;
  if (lane.phase === 'clear') return s.tick - lane.since < CLEAR ? s : nextBall(s, n);
  if (lane.phase !== 'rolling') return s;
  const { ball, pins } = stepLane(lane.ball, lane.pins, 1 / TICKS_PER_SECOND);
  let next = setLane(s, n, { ball, pins });
  if (ball!.gutter && !lane.ball!.gutter) next = emit(next, 'gutter', n);
  pins.forEach((p, i) => p.down && !lane.pins[i]!.down && (next = emit(next, 'pin', n, p.id)));
  return (ball!.gone && atRest(pins)) || s.tick - lane.since > LONGEST ? judge(next, n) : next;
}

/** Everything has come to rest: count, and write it down. */
function judge(s: GameState, n: number): GameState {
  const lane = s.lanes[n]!;
  const player = playerUp(lane);
  const left = standing(lane.pins);
  const pins = lane.faced - left.length;
  const first = cardOf(s, player).next!.fresh;
  const kind = !left.length ? (first ? 'strike' : 'spare') : !pins && lane.ball!.gutter ? 'gutter' : first && isSplit(left) ? 'split' : 'pins';
  if (kind === 'strike' || kind === 'spare') s = emit(s, kind, n);
  s = { ...s, rolls: s.rolls.map((r, p) => (p === player ? [...r, pins] : r)) };
  const marks = cardOf(s, player).frames.flatMap((f) => f.marks.filter(Boolean));
  const streak = marks.length - 1 - marks.findLastIndex((m) => m !== 'X');
  return setLane(s, n, { phase: 'clear', since: s.tick, outcome: { kind, pins, streak } });
}

/** Clears up for the next ball: the same player's second, or whoever is next. */
function nextBall(s: GameState, n: number): GameState {
  const lane = s.lanes[n]!;
  const left = (up: number) => cardOf(s, lane.roster[up]!).next;
  let { up } = lane;
  if (!left(up)?.ball) {
    const order = lane.roster.map((_, i) => (lane.up + 1 + i) % lane.roster.length);
    const found = order.find((i) => left(i));
    if (found === undefined) return emit(setLane(s, n, { phase: 'done', since: s.tick, held: null, ball: null }), 'done', n);
    up = found;
  }
  return setLane(s, n, { phase: 'ready', since: s.tick, up, ball: null, pins: left(up)!.fresh ? rack() : standing(lane.pins) });
}
