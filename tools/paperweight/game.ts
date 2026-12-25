/**
 * The rules. Everyone writes a title, everyone draws two fighters, each title is fought for by the
 * two people who drew for it, and whoever drew neither votes. The two best fighters meet once more,
 * for a title nobody drew for. Pure: (state, event, now) -> state. It knows seats, not phones.
 */
import { change, isBlank, type Ink, type InkChange } from '../../src/drawing/ink.ts';
import { random } from '../../src/motion/random.ts';
import { MOST_SEATS, type Seat } from '../../src/motion/seats.ts';
import { IDEAS } from './ideas.ts';

/** Whether players come up with the titles, or take the box's, or are simply dealt them. */
export const TITLES = ['write', 'deal'] as const;
export const PACES = ['quick', 'normal', 'slow', 'off'] as const;
export type Titles = (typeof TITLES)[number];
export type Pace = (typeof PACES)[number];
/** What happens in a bout, in this order. */
export type Beat = 'title' | 'entrance' | 'vote' | 'fight' | 'result';
/** Left or right. */
export type Corner = 0 | 1;

/** Two draw, somebody else has to judge. */
export const FEWEST = 3;
/** Fighters each player draws. With two, every title gets two fighters however many people play. */
export const ROUNDS = 2;
export const LONGEST_TITLE = 60;
export const LONGEST_FIGHTER = 24;

const SECONDS: Record<Exclude<Pace, 'off'>, Record<'write' | 'draw' | 'vote', number>> = {
  quick: { write: 30, draw: 60, vote: 15 },
  normal: { write: 45, draw: 90, vote: 25 },
  slow: { write: 90, draw: 180, vote: 45 },
};
const TITLE_MS = 4200;
export const ENTRANCE_MS = 5600;
const RESULT_MS = 7000;
/** The last one is worth looking at for longer. */
const FINAL_RESULT_MS = 11_000;
/** Before the first blow, from one to the next, and after the last. */
export const HIT = { first: 700, every: 850, after: 500 } as const;

/** The last strokes may still be on their way when time is up. */
const GRACE_MS = 1200;
/** Nobody waits longer than this for a phone that has gone. */
const AWAY_MS = 15_000;
/** Out of the game, a phone gone this long gives up its seat. */
const LEFT_MS = 25_000;
/** A longer gap between ticks means the screen itself was asleep. */
const ASLEEP_MS = 3000;

export interface Config {
  titles: Titles;
  pace: Pace;
}
export interface Person {
  name: string;
  /** Since when their phone has been gone, or null while it's here. */
  gone: number | null;
}
export interface Player {
  seat: Seat;
  name: string;
}
export interface Title {
  words: string;
  /** Which player wrote it, or null for one from the box. */
  by: number | null;
}
export interface Fighter {
  /** Which player drew it. */
  by: number;
  name: string;
  ink: Ink;
}
export interface Bout {
  title: Title;
  /** Null for somebody who handed in an empty page. */
  corners: readonly [Fighter | null, Fighter | null];
  votes: Readonly<Record<Seat, Corner>>;
  final: boolean;
  /** Who came into the final with the better record, and so wins a tie. */
  edge: Corner | null;
}
export interface Draft {
  /** A title, or a fighter's name. */
  words: string;
  ink: Ink;
  done: boolean;
}
export interface State {
  config: Config;
  phase: 'idle' | 'write' | 'draw' | 'bout' | 'end';
  /** Everyone with a phone, by seat. Whoever came in late has no fighters, but does have a vote. */
  people: readonly (Person | null)[];
  players: readonly Player[];
  /** Title n is written by player n. */
  titles: readonly Title[];
  /** What the box offers each writer. */
  offers: readonly string[];
  /** Which fighter everyone is drawing, from 0. */
  round: number;
  drafts: readonly Draft[];
  /** By round, then by player. */
  drawn: readonly (readonly (Fighter | null)[])[];
  bouts: readonly Bout[];
  /** Which bout is on. */
  at: number;
  beat: Beat;
  /** Goes up with every step and never repeats, so a late message can't land in the wrong turn. */
  turn: number;
  /** When this step began, and when it is over, or null without a clock. */
  since: number;
  ends: number | null;
  /** The players with the belt, at the end. */
  champions: readonly number[];
  /** Ideas already dealt, so they don't come round again too soon. */
  dealt: readonly number[];
  seed: number;
  now: number;
}

export type Event =
  | { k: 'join'; seat: Seat; name: string }
  | { k: 'leave'; seat: Seat }
  | { k: 'free'; seat: Seat }
  | { k: 'config'; change: Partial<Config> }
  | { k: 'start'; seed: number }
  | ({ k: 'ink'; seat: Seat; turn: number } & InkChange)
  | { k: 'words'; seat: Seat; turn: number; text: string }
  | { k: 'done'; seat: Seat; turn: number; done: boolean }
  | { k: 'vote'; seat: Seat; turn: number; corner: Corner }
  /** Ends this step with whatever there is. */
  | { k: 'hurry' }
  | { k: 'stop' }
  | { k: 'tick' };

const blank: Draft = { words: '', ink: [], done: false };

export function initial(config: Config, now: number): State {
  return { config, phase: 'idle', people: Array.from({ length: MOST_SEATS }, () => null), players: [], titles: [], offers: [], round: 0, drafts: [], drawn: [], bouts: [], at: 0, beat: 'title', turn: 0, since: now, ends: null, champions: [], dealt: [], seed: 0, now };
}

// ---------- Who does what ----------

/** Whoever is here with a phone and a name, by seat. */
export const here = (s: State): Seat[] => s.people.flatMap((p, seat) => (p && p.gone === null ? [seat] : []));
export const resting = (s: State) => s.phase === 'idle' || s.phase === 'end';
export const canStart = (s: State) => resting(s) && here(s).length >= FEWEST;
export const playerAt = (s: State, seat: Seat): number => s.players.findIndex((p) => p.seat === seat);
/** Which title this player draws for. Never their own, and each time against somebody else. */
export const titleFor = (player: number, round: number, players: number) => (player - 1 - round + players) % players;
export const boutOn = (s: State): Bout | null => (s.phase === 'bout' ? (s.bouts[s.at] ?? null) : null);
/** The corner a player's fighter is in, or null for everybody who may vote. */
export function cornerOf(bout: Bout, player: number): Corner | null {
  const corner = bout.corners.findIndex((f) => f?.by === player);
  return corner < 0 ? null : (corner as Corner);
}
export const isWalkover = (bout: Bout) => bout.corners.includes(null);

/** Everybody who drew neither of the two, players and latecomers alike. */
export function voters(s: State): Seat[] {
  const bout = boutOn(s);
  if (!bout) return [];
  return s.people.flatMap((p, seat) => {
    const player = playerAt(s, seat);
    return p && (player < 0 || cornerOf(bout, player) === null) ? [seat] : [];
  });
}

/** Seats this step is still waiting for. */
export function waitingFor(s: State): Seat[] {
  if (s.phase === 'write' || s.phase === 'draw') return s.players.filter((_, p) => !s.drafts[p]!.done).map((p) => p.seat);
  const bout = boutOn(s);
  return bout && s.beat === 'vote' ? voters(s).filter((seat) => bout.votes[seat] === undefined) : [];
}

/** Seats to give up: between games, or never in this one. */
export function abandoned(s: State): Seat[] {
  return s.people.flatMap((p, seat) => (p?.gone != null && s.now - p.gone > LEFT_MS && (resting(s) || playerAt(s, seat) < 0) ? [seat] : []));
}

// ---------- Votes and what comes of them ----------

export function tally(bout: Bout): [number, number] {
  const all = Object.values(bout.votes);
  return [all.filter((c) => c === 0).length, all.filter((c) => c === 1).length];
}

/** Null when both are still standing. */
export function winnerOf(bout: Bout): Corner | null {
  const [a, b] = bout.corners;
  if (!a || !b) return a ? 0 : b ? 1 : null;
  const [left, right] = tally(bout);
  return left > right ? 0 : right > left ? 1 : bout.edge;
}

export interface Blow {
  /** Whose blow it is. */
  corner: Corner;
  /** Whose vote it was. */
  seat: Seat;
}
/** Every vote is a blow. They go back and forth towards the end, and the winner's last one settles it. */
export function blows(bout: Bout): Blow[] {
  const by = ([0, 1] as const).map((corner) => Object.entries(bout.votes).flatMap(([seat, c]) => (c === corner ? [{ corner, seat: Number(seat) }] : [])));
  const order: Blow[] = [];
  for (let corner: number = winnerOf(bout) ?? 0; by[0]!.length + by[1]!.length; corner = 1 - corner) {
    const next = by[corner]!.pop();
    if (next) order.unshift(next);
  }
  return order;
}

/** Best first: by share of the votes, then by votes, then by all their artist got, then by lot. */
function ranked(s: State): Fighter[] {
  const earned = new Map<number, number>();
  let seed = s.seed;
  const all = s.bouts.flatMap((bout) => {
    const votes = tally(bout);
    const total = votes[0] + votes[1];
    return bout.corners.flatMap((fighter, corner) => {
      if (!fighter) return [];
      earned.set(fighter.by, (earned.get(fighter.by) ?? 0) + votes[corner]!);
      const lot = random(seed);
      seed = lot.next;
      // Nobody to beat proves nothing either way.
      return [{ fighter, share: total ? votes[corner]! / total : 0.5, votes: votes[corner]!, lot: lot.value }];
    });
  });
  return all.toSorted((a, b) => b.share - a.share || b.votes - a.votes || earned.get(b.fighter.by)! - earned.get(a.fighter.by)! || b.lot - a.lot).map((r) => r.fighter);
}

/** What a fighter got in the bouts before the final. */
export function recordOf(s: State, fighter: Fighter): { votes: number; of: number } {
  const bout = s.bouts.find((b) => !b.final && b.corners.includes(fighter));
  if (!bout) return { votes: 0, of: 0 };
  const votes = tally(bout);
  return { votes: votes[bout.corners.indexOf(fighter)]!, of: votes[0] + votes[1] };
}

// ---------- Turning over ----------

const secondsFor = (step: 'write' | 'draw' | 'vote', pace: Pace) => (pace === 'off' ? null : SECONDS[pace][step]);
export const drawSeconds = (pace: Pace) => secondsFor('draw', pace);

function step(s: State, ms: number | null): State {
  return { ...s, turn: s.turn + 1, since: s.now, ends: ms === null ? null : s.now + ms };
}
const timed = (s: State, what: 'write' | 'draw' | 'vote') => {
  const seconds = secondsFor(what, s.config.pace);
  return step(s, seconds && seconds * 1000);
};

function deal(s: State): { words: string; state: State } {
  const { value, next } = random(s.seed);
  const dealt = s.dealt.length > IDEAS.length / 2 ? [] : s.dealt;
  const left = IDEAS.flatMap((_, i) => (dealt.includes(i) ? [] : [i]));
  const idea = left[Math.floor(value * left.length)]!;
  return { words: IDEAS[idea]!, state: { ...s, seed: next, dealt: [...dealt, idea] } };
}

function start(s: State, seed: number): State {
  if (!canStart(s)) return s;
  let state: State = { ...s, seed };
  const players = here(s).map((seat) => ({ seat, name: s.people[seat]!.name }));
  // A new order each game, so you meet other people.
  for (let i = players.length - 1; i > 0; i--) {
    const { value, next } = random(state.seed);
    state = { ...state, seed: next };
    const j = Math.floor(value * (i + 1));
    [players[i], players[j]] = [players[j]!, players[i]!];
  }
  const offers = players.map(() => {
    const card = deal(state);
    state = card.state;
    return card.words;
  });
  state = { ...state, players, offers, titles: [], drawn: [], bouts: [], at: 0, round: 0, champions: [] };
  if (s.config.titles === 'deal') return draw({ ...state, titles: offers.map((words) => ({ words, by: null })) });
  return timed({ ...state, phase: 'write', drafts: players.map(() => blank) }, 'write');
}

const draw = (s: State): State => timed({ ...s, phase: 'draw', round: s.drawn.length, drafts: s.players.map(() => blank) }, 'draw');

const enter = (s: State, at: number): State => step({ ...s, phase: 'bout', at, beat: 'title' }, TITLE_MS);

/** The bout after this one, then the final, then the belt. */
function nextBout(s: State, at: number): State {
  if (at < s.bouts.length) return enter(s, at);
  const over = (champions: number[]) => step({ ...s, phase: 'end', champions }, null);
  const last = s.bouts.at(-1);
  if (!last) return over([]);
  if (last.final) {
    const winner = winnerOf(last);
    return over(last.corners.flatMap((f, corner) => (f && (winner === null || winner === corner) ? [f.by] : [])));
  }
  const [best, ...others] = ranked(s);
  const rival = others.find((f) => f.by !== best!.by);
  if (!rival) return over([best!.by]);
  const { words, state } = deal(s);
  const share = (f: Fighter) => {
    const { votes, of } = recordOf(s, f);
    return of ? votes / of : 0.5;
  };
  const final: Bout = { title: { words, by: null }, corners: [best!, rival], votes: {}, final: true, edge: share(best!) > share(rival) ? 0 : null };
  return enter({ ...state, bouts: [...s.bouts, final] }, at);
}

function turnOver(s: State): State {
  if (s.phase === 'write') {
    const titles = s.drafts.map(({ words }, by): Title => {
      const own = words.trim();
      return own && own !== s.offers[by] ? { words: own, by } : { words: s.offers[by]!, by: null };
    });
    return draw({ ...s, titles });
  }
  if (s.phase === 'draw') {
    const fighters = s.drafts.map(({ words, ink }, by): Fighter | null => (isBlank(ink) ? null : { by, name: words.trim() || 'No Name', ink }));
    const drawn = [...s.drawn, fighters];
    if (drawn.length < ROUNDS) return draw({ ...s, drawn });
    const n = s.players.length;
    const all = s.titles.map((title, t): Bout => {
      const fighter = (round: number) => drawn[round]![s.players.findIndex((_, p) => titleFor(p, round, n) === t)]!;
      return { title, corners: [fighter(0), fighter(1)], votes: {}, final: false, edge: null };
    });
    // Every other one first, so nobody is up twice in a row if it can be helped.
    const bouts = [...all.filter((_, i) => i % 2 === 0), ...all.filter((_, i) => i % 2)].filter((b) => b.corners.some(Boolean));
    return nextBout({ ...s, drawn, bouts, drafts: [] }, 0);
  }
  const bout = boutOn(s);
  if (!bout) return s;
  switch (s.beat) {
    case 'title':
      return step({ ...s, beat: 'entrance' }, ENTRANCE_MS);
    case 'entrance':
      return isWalkover(bout) ? result(s, bout) : timed({ ...s, beat: 'vote' }, 'vote');
    case 'vote': {
      const count = Object.keys(bout.votes).length;
      return count ? step({ ...s, beat: 'fight' }, HIT.first + HIT.every * count + HIT.after) : result(s, bout);
    }
    case 'fight':
      return result(s, bout);
    case 'result':
      return nextBout(s, s.at + 1);
  }
}
const result = (s: State, bout: Bout): State => step({ ...s, beat: 'result' }, bout.final ? FINAL_RESULT_MS : RESULT_MS);

/** Whether this step waits for people, rather than being something to watch. */
export const isWork = (s: State) => s.phase === 'write' || s.phase === 'draw' || (s.phase === 'bout' && s.beat === 'vote');

function settle(s: State): State {
  if (resting(s)) return s;
  if (!isWork(s)) return s.ends !== null && s.now >= s.ends ? turnOver(s) : s;
  const lost = (seat: Seat) => {
    const gone = s.people[seat]?.gone ?? null;
    return gone !== null && s.now - gone > AWAY_MS;
  };
  const allIn = waitingFor(s).every(lost) && here(s).length > 0;
  return allIn || (s.ends !== null && s.now > s.ends + GRACE_MS) ? turnOver(s) : s;
}

const put = <T>(list: readonly T[], i: number, value: T): T[] => list.map((v, n) => (n === i ? value : v));

export function reduce(before: State, event: Event, now: number): State {
  const s = { ...before, now };
  switch (event.k) {
    case 'join':
      return { ...s, people: put(s.people, event.seat, { name: event.name, gone: null }) };
    case 'leave': {
      const person = s.people[event.seat];
      return person ? { ...s, people: put(s.people, event.seat, { ...person, gone: now }) } : s;
    }
    case 'free':
      return { ...s, people: put(s.people, event.seat, null) };
    case 'config':
      return resting(s) ? { ...s, phase: 'idle', config: { ...s.config, ...event.change } } : s;
    case 'start':
      return start(s, event.seed);
    case 'ink':
    case 'words':
    case 'done': {
      const player = playerAt(s, event.seat);
      const draft = s.drafts[player];
      if (!draft || event.turn !== s.turn) return s;
      const next = event.k === 'done' ? { ...draft, done: event.done } : event.k === 'ink' ? { ...draft, ink: s.phase === 'draw' ? change(draft.ink, event) : draft.ink } : { ...draft, words: event.text.slice(0, s.phase === 'draw' ? LONGEST_FIGHTER : LONGEST_TITLE) };
      return settle({ ...s, drafts: put(s.drafts, player, next) });
    }
    case 'vote': {
      const bout = boutOn(s);
      if (!bout || s.beat !== 'vote' || event.turn !== s.turn || !voters(s).includes(event.seat)) return s;
      return settle({ ...s, bouts: put(s.bouts, s.at, { ...bout, votes: { ...bout.votes, [event.seat]: event.corner } }) });
    }
    case 'hurry':
      return turnOver(s);
    case 'stop':
      return { ...s, phase: 'idle', ends: null };
    case 'tick': {
      // The clock waits while the screen sleeps or every phone has dropped out.
      const gap = now - before.now;
      const paused = gap > ASLEEP_MS || !here(s).length;
      return settle(paused ? { ...s, since: s.since + gap, ends: s.ends && s.ends + gap } : s);
    }
  }
}
