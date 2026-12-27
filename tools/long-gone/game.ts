/**
 * The game: a scarecrow pitches, crows field, and every player gets the same pitches in a park of
 * their own. Pure: `stepGame` makes a new state and never changes the old one, so a swing that the
 * camera or a phone reported late still meets the ball that was there when it was made.
 */
import { random } from '../../src/motion/random.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { fly, RELEASE, ZONE, type Flight, type Outcome, type Spot } from './park.ts';

export const TICKS_PER_SECOND = 120;
export const MS_PER_TICK = 1000 / TICKS_PER_SECOND;
export const secs = (n: number) => Math.round(n * TICKS_PER_SECOND);

export const MOST_PLAYERS = 2;
export const PITCHES = [10, 15, 20] as const;
export const LEVELS = ['rookie', 'regular', 'star'] as const;
export type Level = (typeof LEVELS)[number];

export interface Config {
  pitches: (typeof PITCHES)[number];
  level: Level;
  /** 1, or more for a camera that needs a bigger bat. */
  reach: number;
}

/** How long a fastball takes, and how early or late a swing still touches the ball, in seconds. */
const LEVEL: Record<Level, { takes: number; touch: number }> = { rookie: { takes: 1.15, touch: 0.17 }, regular: { takes: 0.92, touch: 0.14 }, star: { takes: 0.74, touch: 0.11 } };

/** A wild one can't be reached. Whoever leaves it alone walks. */
export type Kind = 'straight' | 'curve' | 'slow' | 'wild';
const SLOWER: Record<Kind, number> = { straight: 1, curve: 1.15, slow: 1.42, wild: 1.1 };

export interface Pitch {
  n: number;
  kind: Kind;
  /** Ticks: the scarecrow starts to wind up, lets go, and it is over the plate. */
  since: number;
  thrown: number;
  arrives: number;
  /** Where it crosses the plate. */
  to: { x: number; y: number };
  /** How far it bends on its way, in metres. */
  bend: { x: number; y: number };
}

export interface Swing {
  /** 0 to 1. */
  power: number;
  /** -1 for a chop down to 1 for an uppercut. */
  lift: number;
  /** The shoulder it came from: 1 is right-handed. */
  side: 1 | -1;
}

export type Input =
  | { k: 'start'; players: number; seed: number }
  | { k: 'stop' }
  | { k: 'config'; config: Config }
  | ({ k: 'swing'; seat: Seat } & Swing);

export type Result = Exclude<Outcome, 'homer'> | 'homer' | 'strike' | 'looking' | 'walk';

/** What came of a pitch for one player. */
export interface Play {
  pitch: number;
  /** When they swung, or when it went past. */
  at: number;
  /** How late the swing was in milliseconds, early being less than 0. Null if there was none. */
  off: number | null;
  side: 1 | -1;
  flight: Flight | null;
  result: Result;
  /** When it counts. */
  settles: number;
  settled: boolean;
  /** Filled in as it counts. */
  runs: number;
  /** It was the third strike, or the third out. */
  struckOut: boolean;
  retired: boolean;
}

export interface Player {
  runs: number;
  hits: number;
  homers: number;
  /** Metres of the longest hit. */
  longest: number;
  strikes: number;
  outs: number;
  bases: readonly [boolean, boolean, boolean];
  play: Play | null;
  /** How late each swing at a pitch was. */
  offs: readonly number[];
}

export interface GameEvent {
  /** The same event keeps its id when history is replayed, so it is heard once. */
  id: string;
  kind: 'count' | 'windup' | 'pitch' | 'whiff' | 'crack' | 'tick' | 'mitt' | 'walk' | 'safe' | 'caught' | 'homer' | 'run' | 'retired' | 'last' | 'end';
  seat: Seat | null;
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
  pitch: Pitch | null;
  events: readonly GameEvent[];
}

const READY = secs(3);
const OVER = secs(1.6);
const WINDUP = secs(1.35);
/** Swings from this long before the ball is there count as one at it. Anything earlier is only getting ready. */
const TOO_EARLY = secs(0.45);
const TOO_LATE = secs(0.4);
/** Nothing is called before a slow camera and a slow TV have had time to report. */
const CALL = secs(0.62);
/** Between the last call and the next windup. */
const BREATH = secs(1.15);
/** A twitch before the ball is there isn't a swing. */
const TWITCH = 0.12;
const FT = 3.28084;

const NEW_PLAYER: Player = { runs: 0, hits: 0, homers: 0, longest: 0, strikes: 0, outs: 0, bases: [false, false, false], play: null, offs: [] };

export const initialGame = (config: Config): GameState => ({ tick: 0, config, phase: 'idle', since: 0, game: 0, rng: 0, players: [], pitch: null, events: [] });
export const playing = (s: GameState): boolean => s.phase !== 'idle';
/** A game has been played to the end and its result is up. */
export const finished = (s: GameState): boolean => s.phase === 'idle' && s.players.length > 0;
/** How early or late a swing still touches the ball, in seconds. */
export const touchFor = ({ level, reach }: Config): number => LEVEL[level].touch * reach;
export const feet = (metres: number): number => Math.round(metres * FT);

/** Where the pitch is at a tick. Past the plate it keeps going. */
export function pitchAt(p: Pitch, tick: number): Spot {
  const part = Math.max(0, (tick - p.thrown) / (p.arrives - p.thrown));
  // The bend is widest half way, and gone over the plate.
  const bow = part < 1 ? 4 * part * (1 - part) : 0;
  const mix = (a: number, b: number) => a + part * (b - a);
  return { x: mix(RELEASE.x, p.to.x) + bow * p.bend.x, y: Math.max(0.1, mix(RELEASE.y, p.to.y) + bow * p.bend.y), z: mix(RELEASE.z, 0.4) };
}

export function stepGame(prev: GameState, inputs: readonly Input[]): GameState {
  let s = prev;
  for (const i of inputs) s = applyInput(s, i);
  s = { ...s, tick: s.tick + 1 };
  if (s.phase === 'idle') return s;
  const passed = s.tick - s.since;
  if (s.phase === 'ready') {
    if (passed >= READY) return throwNext({ ...s, phase: 'playing', since: s.tick });
    return passed % secs(1) === 1 ? emit(s, 'count', null, passed) : s;
  }
  if (s.phase === 'over') return passed > OVER ? { ...s, phase: 'idle' } : s;

  const pitch = s.pitch!;
  if (s.tick === pitch.thrown) s = emit(s, 'pitch', null, pitch.n);
  s.players.forEach((_, seat) => (s = settle(s, seat)));
  const done = s.players.map((p) => (p.play?.pitch === pitch.n && p.play.settled ? p.play.settles : Infinity));
  if (s.tick < Math.max(...done) + BREATH) return s;
  return pitch.n + 1 < s.config.pitches ? throwNext(s) : emit({ ...s, phase: 'over', since: s.tick }, 'end');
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
    case 'swing':
      return swing(s, i);
  }
}

// ---------- The scarecrow ----------

/** The same pitch for everybody. */
function throwNext(s: GameState): GameState {
  let { rng } = s;
  const roll = (lo = 0, hi = 1) => {
    const { value, next } = random(rng);
    rng = next;
    return lo + (hi - lo) * value;
  };
  const n = s.pitch ? s.pitch.n + 1 : 0;
  const last = n === s.config.pitches - 1;
  // The first two are for getting the hang of it, and the last one is there to be hit.
  const luck = n < 2 || last ? 0 : roll();
  const kind: Kind = luck < 0.42 ? 'straight' : luck < 0.64 ? 'curve' : luck < 0.82 ? 'slow' : 'wild';
  const wide = roll() < 0.5 ? -1 : 1;
  const takes = LEVEL[s.config.level].takes * SLOWER[kind] * (n < 2 ? 1.15 : roll(0.94, 1.08));
  const thrown = s.tick + WINDUP;
  const pitch: Pitch = {
    n, kind, since: s.tick, thrown, arrives: thrown + secs(takes),
    to: kind === 'wild' ? { x: wide * roll(0.85, 1.1), y: roll(0.7, 1.5) } : { x: roll(-0.7, 0.7) * ZONE.w, y: ZONE.y + roll(-0.7, 0.7) * ZONE.h },
    bend: { x: kind === 'curve' ? wide * roll(0.35, 0.6) : 0, y: kind === 'curve' ? 0.45 : kind === 'slow' ? 0.8 : kind === 'wild' ? 0.3 : 0.12 },
  };
  s = emit({ ...s, rng, pitch }, 'windup', null, n);
  return last ? emit(s, 'last') : s;
}

// ---------- The bat ----------

function swing(s: GameState, i: Extract<Input, { k: 'swing' }>): GameState {
  const p = s.players[i.seat];
  const { pitch } = s;
  if (s.phase !== 'playing' || !p || !pitch || p.play?.pitch === pitch.n) return s;
  const off = s.tick - pitch.arrives;
  if (off < -TOO_EARLY || off > TOO_LATE) return s;
  const touch = secs(touchFor(s.config));
  if (off < -touch && i.power < TWITCH) return s;
  const ms = Math.round(off * MS_PER_TICK);
  const base = { pitch: pitch.n, at: s.tick, off: ms, side: i.side, settled: false, runs: 0, struckOut: false, retired: false };
  const offs = [...p.offs, ms];

  if (pitch.kind === 'wild' || Math.abs(off) > touch) {
    const play: Play = { ...base, flight: null, result: 'strike', settles: Math.max(s.tick + 1, pitch.arrives + secs(0.12)) };
    return emit(change(s, i.seat, { play, offs }), 'whiff', i.seat, pitch.n);
  }

  // A few numbers that belong to this pitch and this player, whatever else happens.
  let dice = s.rng ^ Math.imul(i.seat + 1, 0x9e3779b9);
  const roll = (lo: number, hi: number) => {
    const { value, next } = random(dice);
    dice = next;
    return lo + (hi - lo) * value;
  };
  const away = off / touch;
  const clean = 1 - Math.abs(away) ** 1.15;
  const flight = fly({
    speed: 20 + 27 * clean + 6 * i.power,
    // On the button it goes where it should. Otherwise it is popped up or beaten into the ground.
    launch: Math.min(60, Math.max(-12, 19 + 14 * i.lift + roll(-10, 10) + 16 * (1 - clean) * roll(-1, 1))),
    // Early pulls it round to the side somebody stands on, and late goes the other way.
    spray: i.side * away * 52 + roll(-9, 9),
  });
  const play: Play = { ...base, flight, result: flight.outcome, settles: s.tick + secs(flight.decided) };
  return emit(change(s, i.seat, { play, offs }), clean > 0.35 ? 'crack' : 'tick', i.seat, pitch.n);
}

/** Everybody goes on by as many bases. A walk only moves those who have to make room. */
function advance(bases: Player['bases'], by: number, walk: boolean): { bases: Player['bases']; runs: number } {
  if (walk) {
    const [one, two, three] = bases;
    return { bases: [true, one || two, (one && two) || three], runs: one && two && three ? 1 : 0 };
  }
  const after = [false, false, false];
  let runs = 0;
  [-1, ...bases.flatMap((on, n) => (on ? [n] : []))].forEach((from) => (from + by > 2 ? runs++ : (after[from + by] = true)));
  return { bases: after as unknown as Player['bases'], runs };
}

const BY: Partial<Record<Result, number>> = { single: 1, double: 2, triple: 3, homer: 4 };

/** Makes a play count once it is clear what it was. A pitch nobody swung at is called here. */
function settle(s: GameState, seat: Seat): GameState {
  const pitch = s.pitch!;
  let p = s.players[seat]!;
  if (p.play?.pitch !== pitch.n) {
    if (s.tick < pitch.arrives + CALL) return s;
    const play: Play = { pitch: pitch.n, at: pitch.arrives, off: null, side: 1, flight: null, result: pitch.kind === 'wild' ? 'walk' : 'looking', settles: s.tick, settled: false, runs: 0, struckOut: false, retired: false };
    p = { ...p, play };
  }
  let play = p.play!;
  if (play.settled || s.tick < play.settles) return s;
  const { result, flight } = play;
  const by = BY[result] ?? 0;

  let { strikes, outs, bases } = p;
  let runs = 0;
  if (by || result === 'walk') {
    ({ bases, runs } = advance(bases, by, result === 'walk'));
    strikes = 0;
  } else if (result === 'foul') strikes = Math.min(2, strikes + 1);
  else if (result === 'strike' || result === 'looking') strikes++;
  const struckOut = strikes > 2;
  if (struckOut || result === 'caught' || result === 'grounded') {
    outs++;
    strikes = 0;
  }
  const retired = outs > 2;
  if (retired) {
    outs = 0;
    bases = [false, false, false];
  }
  play = { ...play, settled: true, runs, struckOut, retired };
  s = change(s, seat, {
    strikes, outs, bases, play, runs: p.runs + runs,
    hits: p.hits + (by ? 1 : 0), homers: p.homers + (result === 'homer' ? 1 : 0), longest: by ? Math.max(p.longest, flight!.far) : p.longest,
  });
  const id = pitch.n;
  s = emit(s, result === 'homer' ? 'homer' : by ? 'safe' : result === 'walk' ? 'walk' : result === 'caught' || result === 'grounded' ? 'caught' : 'mitt', seat, id);
  if (runs && result !== 'homer') s = emit(s, 'run', seat, id);
  return retired ? emit(s, 'retired', seat, id) : s;
}

/** The most runs, and then the longest hit. Nobody wins without either. */
export function leaders(s: GameState): Seat[] {
  const worth = scores(s);
  const most = Math.max(...worth);
  return most > 0 ? worth.flatMap((w, seat) => (w === most ? [seat] : [])) : [];
}
/** Runs, with the longest hit in feet behind the point. */
export const scores = (s: GameState): number[] => s.players.map((p) => p.runs + feet(p.longest) / 10_000);
