/**
 * The duel as a pure function: (state, inputs) -> state, 120 times a second. Both players act
 * at once. No clocks, no Math.random, no mutation, so rollback can replay any stretch of it.
 *
 * A cut lands TRAVEL ticks after the blade was fastest. That gap is when the other player can
 * still get a guard up, and it is longer than a swing usually takes to arrive from a phone, so
 * who was first is normally settled before anyone sees a cut land.
 */
import { random } from '../../src/motion/random.ts';
import { blocks, CUTS, guardAgainst, GUARDS, type Cut, type Guard } from './blade.ts';
import { MS_PER_TICK, other, type Config, type GameEvent, type Input, type Level, type Player } from './rules.ts';

/** From fastest moment to landing. */
export const TRAVEL = 26;
/** Cuts made this close together meet in the middle. */
export const CLASH = 10;
/** How long a blocked attacker can neither cut nor guard. */
export const OPEN = 96;
/** Both step back after a clash. */
const APART = 50;
const POINT = 250;
export const WIN_AT = 2;

export interface MadeCut {
  cut: Cut;
  /** The tick it was filed under, and the exact moment within it. */
  at: number;
  peak: number;
  power: number;
  /** Still on its way. */
  live: boolean;
}

export interface Fighter {
  guard: Guard | null;
  /** The latest cut, kept after it lands so it can be drawn. */
  cut: MadeCut | null;
  /** Can't cut or guard before this tick. */
  openUntil: number;
}

/** How the latest exchange went. `by` made the cut; `gap` is how much later the other one cut, in ms. */
export interface Exchange {
  kind: 'hit' | 'block' | 'clash';
  by: Player;
  cut: Cut;
  at: number;
  gap: number | null;
}

export interface DuelState {
  game: 'duel';
  tick: number;
  config: Config;
  rng: number;
  phase: 'idle' | 'ready' | 'fight' | 'point';
  since: number;
  /** When "begin" is called; unpredictable, so nobody can cut on a count. */
  beginAt: number;
  number: number;
  fighters: readonly [Fighter, Fighter];
  score: readonly [number, number];
  last: Exchange | null;
  /** What the practice opponent is up to. */
  bot: { next: number; raised: { cut: Cut; at: number; ready: number } | null };
  events: readonly GameEvent[];
}

interface Temper {
  /** Ticks between one idea and the next: at least, and up to this much more. */
  pause: number;
  spread: number;
  /** How long the sword is raised before it cuts. */
  raise: number;
  /** Chance of guarding against a cut, and of striking back after a block. */
  read: number;
  punish: number;
}

export const TEMPER: Record<Level, Temper> = {
  calm: { pause: 170, spread: 150, raise: 84, read: 0.25, punish: 0.3 },
  keen: { pause: 100, spread: 120, raise: 58, read: 0.45, punish: 0.65 },
  fierce: { pause: 60, spread: 80, raise: 38, read: 0.62, punish: 0.9 },
};
/** The practice opponent sees a cut coming this long after it starts to fall. */
const REACT = 13;

const FRESH: Fighter = { guard: null, cut: null, openUntil: 0 };
const NO_PLAN: DuelState['bot'] = { next: 0, raised: null };

export function initialDuel(rng: number, config: Config): DuelState {
  return { game: 'duel', tick: 0, config, rng, phase: 'idle', since: 0, beginAt: 0, number: 0, fighters: [FRESH, FRESH], score: [0, 0], last: null, bot: NO_PLAN, events: [] };
}

export const matchOver = (s: Pick<DuelState, 'score'>) => Math.max(...s.score) >= WIN_AT;
export const isOpen = (s: DuelState, p: Player) => s.tick < s.fighters[p].openUntil;

const emit = (s: DuelState, kind: GameEvent['kind'], player: Player = 0): DuelState => ({ ...s, events: [...s.events.slice(-9), { id: `${s.number}:${s.tick}:${kind}:${player}`, kind, player }] });

const withFighter = (s: DuelState, p: Player, change: Partial<Fighter>): DuelState => {
  const next = { ...s.fighters[p], ...change };
  return { ...s, fighters: p === 0 ? [next, s.fighters[1]] : [s.fighters[0], next] };
};

export function stepDuel(prev: DuelState, inputs: readonly Input[]): DuelState {
  let s = prev;
  for (const i of inputs) s = applyInput(s, i);
  s = { ...s, tick: s.tick + 1 };
  switch (s.phase) {
    case 'idle':
      return s;
    case 'ready':
      return s.tick >= s.beginAt ? emit({ ...s, phase: 'fight', since: s.tick, bot: { ...NO_PLAN, next: s.tick + TEMPER[s.config.level].pause } }, 'begin') : s;
    case 'fight':
      return land(s.config.mode === 'practice' ? think(s) : s);
    case 'point':
      if (s.tick - s.since < POINT) return s;
      return matchOver(s) ? { ...s, phase: 'idle', since: s.tick } : ready(s);
  }
}

function applyInput(s: DuelState, i: Input): DuelState {
  switch (i.k) {
    case 'start':
      return ready({ ...s, number: 0, score: [0, 0] });
    case 'stop':
      return { ...s, phase: 'idle', since: s.tick, score: [0, 0], last: null };
    case 'cut':
      return cut(s, i.player, i.cut, i.power, i.peak);
    case 'guard':
      return withFighter(s, i.player, { guard: i.guard });
    case 'config':
      return s;
  }
}

/** Swords keep whatever guard they are in: the phones only speak up when it changes. */
function ready(s: DuelState): DuelState {
  const r = random(s.rng);
  const bot = s.config.mode === 'practice';
  const fresh = (f: Fighter, p: Player): Fighter => ({ ...FRESH, guard: p === 1 && bot ? null : f.guard });
  return emit(
    { ...s, phase: 'ready', since: s.tick, beginAt: s.tick + 150 + Math.floor(r.value * 130), rng: r.next, number: s.number + 1, fighters: [fresh(s.fighters[0], 0), fresh(s.fighters[1], 1)], last: null, bot: NO_PLAN },
    'ready',
  );
}

function cut(s: DuelState, player: Player, way: Cut, power: number, peak: number): DuelState {
  const me = s.fighters[player];
  const rival = other(player);
  const theirs = s.fighters[rival].cut;
  if (s.phase !== 'fight' || isOpen(s, player) || me.cut?.live) return s;
  const made: MadeCut = { cut: way, at: s.tick, peak, power, live: true };
  const n = emit(withFighter(s, player, { cut: made }), 'cut', player);
  if (!theirs?.live || s.tick - theirs.at > CLASH) return n;

  const apart = { openUntil: s.tick + APART };
  const [first, second] = theirs.peak <= peak ? [rival, player] : [player, rival];
  const met = withFighter(withFighter(n, player, { cut: { ...made, live: false }, ...apart }), rival, { cut: { ...theirs, live: false }, ...apart });
  return emit({ ...met, last: { kind: 'clash', by: first, cut: met.fighters[first].cut!.cut, at: s.tick, gap: Math.abs(met.fighters[second].cut!.peak - met.fighters[first].cut!.peak) * MS_PER_TICK } }, 'clash', first);
}

/** Lands whichever cut is due. Two can never be due together: they would have clashed. */
function land(s: DuelState): DuelState {
  for (const by of [0, 1] as const) {
    const mine = s.fighters[by].cut;
    if (!mine?.live || s.tick < mine.at + TRAVEL) continue;
    const rival = other(by);
    const them = s.fighters[rival];
    const landed = withFighter(s, by, { cut: { ...mine, live: false } });
    const exchange = { by, cut: mine.cut, at: s.tick };
    // Someone in the middle of a cut has no guard, whatever they held before it.
    if (!them.cut?.live && !isOpen(s, rival) && blocks(them.guard, mine.cut)) {
      const open = withFighter(landed, by, { openUntil: s.tick + OPEN });
      return emit(punish({ ...open, last: { ...exchange, kind: 'block', gap: null } }, rival), 'block', rival);
    }
    const gap = them.cut?.live ? (them.cut.peak - mine.peak) * MS_PER_TICK : null;
    const score: [number, number] = by === 0 ? [s.score[0] + 1, s.score[1]] : [s.score[0], s.score[1] + 1];
    const beaten = them.cut ? withFighter(landed, rival, { cut: { ...them.cut, live: false } }) : landed;
    return emit({ ...beaten, phase: 'point', since: s.tick, score, last: { ...exchange, kind: 'hit', gap }, bot: NO_PLAN }, 'hit', by);
  }
  return s;
}

// ---------- The practice opponent, always player 2 ----------

const BOT: Player = 1;

/** Having blocked a cut, it may raise its sword at once, quicker than usual. */
function punish(s: DuelState, blocker: Player): DuelState {
  if (s.config.mode !== 'practice' || blocker !== BOT) return s;
  const { punish: chance, raise } = TEMPER[s.config.level];
  const r = random(s.rng);
  const way = random(r.next);
  if (r.value >= chance) return { ...s, rng: way.next };
  return { ...s, rng: way.next, bot: { ...s.bot, raised: { cut: pick(CUTS, way.value), at: s.tick, ready: s.tick + Math.min(48, raise) } } };
}

const pick = <T>(from: readonly T[], value: number): T => from[Math.floor(value * from.length)]!;

function think(s: DuelState): DuelState {
  const temper = TEMPER[s.config.level];
  const { bot } = s;
  const me = s.fighters[BOT];
  const incoming = s.fighters[0].cut;
  if (isOpen(s, BOT)) return { ...s, bot: { ...NO_PLAN, next: Math.max(bot.next, me.openUntil + 30) } };
  if (me.cut?.live) return s;

  if (incoming?.live && s.tick === incoming.at + REACT) {
    // Caught with its sword raised, it is half as likely to get a guard up in time.
    const r = random(s.rng);
    const seen = { ...s, rng: r.next };
    if (r.value < temper.read * (bot.raised ? 0.5 : 1)) return { ...withFighter(seen, BOT, { guard: guardAgainst(incoming.cut) }), bot: { ...bot, raised: null } };
    if (!bot.raised) return seen;
    s = seen;
  }
  if (bot.raised) {
    if (s.tick < bot.raised.ready) return s;
    const r = random(s.rng);
    const next = s.tick + TRAVEL + temper.pause + Math.floor(r.value * temper.spread);
    return cut({ ...withFighter(s, BOT, { guard: null }), rng: r.next, bot: { ...NO_PLAN, next } }, BOT, bot.raised.cut, 0.6, s.tick);
  }
  if (s.tick < bot.next || incoming?.live) return s;

  const what = random(s.rng);
  const which = random(what.next);
  const when = random(which.next);
  const next = s.tick + temper.pause + Math.floor(when.value * temper.spread);
  if (what.value < 0.6) {
    const raised = { cut: pick(CUTS, which.value), at: s.tick, ready: s.tick + temper.raise };
    return emit({ ...withFighter(s, BOT, { guard: null }), rng: when.next, bot: { ...NO_PLAN, next, raised } }, 'raise', BOT);
  }
  return { ...withFighter(s, BOT, { guard: pick([...GUARDS, null], which.value) }), rng: when.next, bot: { ...NO_PLAN, next } };
}
