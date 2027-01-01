/**
 * The rules. Everyone starts a line; each line goes from player to player, turning words into a
 * drawing and a drawing back into words, and always ends on words. Pure: (state, event, now) ->
 * state. It knows seats, not phones, and never draws anything.
 */
import { random } from '../../src/motion/random.ts';
import { MOST_SEATS, type Seat } from '../../src/motion/seats.ts';
import { IDEAS } from './ideas.ts';
import { change, isBlank, type Ink, type InkChange } from '../../src/drawing/ink.ts';

/** A phone each, or one device that goes around. */
export const WAYS = ['each', 'around'] as const;
/** Whether players choose the first words, their own or the box's, or are simply dealt them. */
export const STARTS = ['write', 'deal'] as const;
export const PACES = ['quick', 'normal', 'slow', 'off'] as const;
export const STAMPS = ['ha', 'love', 'what'] as const;
export type Way = (typeof WAYS)[number];
export type Start = (typeof STARTS)[number];
export type Pace = (typeof PACES)[number];
export type Stamp = (typeof STAMPS)[number];
export type Kind = 'write' | 'draw' | 'guess';

export const FEWEST = 2;
export const LONGEST_WORDS = 80;
/** With fewer players than this nobody draws more than once or twice, so they go again. */
const ENOUGH = 5;
const ROUNDS = 3;

const SECONDS: Record<Exclude<Pace, 'off'>, Record<Kind, number>> = {
  quick: { write: 30, draw: 50, guess: 25 },
  normal: { write: 45, draw: 90, guess: 40 },
  slow: { write: 90, draw: 180, guess: 80 },
};
/** The last strokes may still be on their way when time is up. */
const GRACE_MS = 1200;
/** Nobody waits longer than this for a phone that has gone. */
const AWAY_MS = 15_000;
/** Between games, a phone gone this long gives up its seat. */
const LEFT_MS = 25_000;
/** A longer gap between ticks means the screen itself was asleep. */
const ASLEEP_MS = 3000;

export interface Config {
  way: Way;
  start: Start;
  pace: Pace;
  /** How many share one device. */
  people: number;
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
/** A round that has been shown. Each one has its own order of players, which `by` and the stamps go by. */
export interface Round {
  players: readonly Player[];
  lines: readonly (readonly Page[])[];
}
export type Content = { words: string } | { ink: Ink };
export type Page = Content & {
  /** Which player made it, or null for words from the box. */
  by: number | null;
  /** One from each player who liked it, by player. */
  stamps: Readonly<Record<number, Stamp>>;
};
export interface Draft {
  words: string;
  ink: Ink;
  done: boolean;
}
export interface State {
  config: Config;
  phase: 'idle' | 'play' | 'reveal' | 'end';
  /** Everyone with a phone, by seat. */
  people: readonly (Person | null)[];
  /** How many rounds this game has. */
  rounds: number;
  /** The rounds before this one. */
  past: readonly Round[];
  /** Who is in this round. Line n starts with player n. */
  players: readonly Player[];
  lines: readonly (readonly Page[])[];
  /** The words from the box each line could start with, while its first player chooses. */
  offers: readonly string[];
  /** Whoever chose the words also draws them, because there are too few people to hand them on first. */
  own: boolean;
  step: number;
  steps: number;
  /** Goes up with every step and never repeats, so a late message can't land in the wrong turn. */
  turn: number;
  /** When this step is over, or null without a clock. */
  ends: number | null;
  /** What each player has made so far in this step. */
  drafts: readonly Draft[];
  /** The page being shown in the reveal. */
  showing: { line: number; page: number };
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
  | ({ k: 'ink'; player: number; turn: number } & InkChange)
  | { k: 'words'; player: number; turn: number; text: string }
  | { k: 'done'; player: number; turn: number; done: boolean }
  /** `seen` is the page the tap was meant for, so two taps don't skip one. */
  | { k: 'next'; seen?: number }
  | { k: 'stamp'; player: number; seen: number; stamp: Stamp }
  /** Ends this step with whatever there is. */
  | { k: 'hurry' }
  | { k: 'stop' }
  | { k: 'tick' };

const blank: Draft = { words: '', ink: [], done: false };

export function initial(config: Config, now: number): State {
  return { config, phase: 'idle', people: Array.from({ length: MOST_SEATS }, () => null), rounds: 1, past: [], players: [], lines: [], offers: [], own: false, step: 0, steps: 0, turn: 0, ends: null, drafts: [], showing: { line: 0, page: 0 }, dealt: [], seed: 0, now };
}

// ---------- Who does what ----------

/** 0, 1, -1, 2, -2, …: every step moves a line by a different amount, so you rarely draw for the same person twice. */
export const hop = (step: number) => (step % 2 ? (step + 1) / 2 : -step / 2);
const wrap = (n: number, size: number) => ((n % size) + size) % size;

/** Which player has this line at this step. */
export function holder(s: State, line: number, step = s.step): number {
  const moves = s.own ? Math.max(0, step - 1) : step;
  return s.config.way === 'around' ? moves : wrap(line + hop(moves), s.players.length);
}
/** Which line this player has now, or null. */
export function lineOf(s: State, player: number): number | null {
  if (s.phase !== 'play') return null;
  const line = s.lines.findIndex((_, n) => holder(s, n) === player);
  return line < 0 ? null : line;
}
/** Always the other way round from the last page, even when someone left theirs empty. */
export function kindOf(line: readonly Page[]): Kind {
  const last = line.at(-1);
  return !last ? 'write' : 'words' in last ? 'draw' : 'guess';
}

/** Whoever is here with a phone and a name, by seat. */
export const here = (s: State): Seat[] => s.people.flatMap((p, seat) => (p && p.gone === null ? [seat] : []));
const isHere = (s: State, player: number) => s.config.way === 'around' || s.people[s.players[player]!.seat]?.gone === null;
export const howMany = (s: State) => (s.config.way === 'around' ? s.config.people : here(s).length);
export const canStart = (s: State) => (s.phase === 'idle' || s.phase === 'end') && howMany(s) >= FEWEST;

/** On one device it costs nothing to offer the choice: the box is a tap away. */
export const startFor = ({ way, start }: Config): Start => (way === 'around' ? 'write' : start);
/** Two would otherwise guess at their own words, and an even number around one device would leave somebody out. */
export const drawsOwn = (config: Config, players: number) => startFor(config) === 'write' && players % 2 === 0 && (config.way === 'around' || players === 2);
/** As many turns as there are players, less one if that would end on a drawing. Drawing your own words is a turn more. */
export function stepsFor(config: Config, players: number): number {
  if (drawsOwn(config, players)) return players + 1;
  return (startFor(config) === 'write') === (players % 2 === 1) ? players : players - 1;
}

export const roundsFor = (players: number) => (players < ENOUGH ? ROUNDS : 1);
/** Who plays the next round: everyone here, and whoever has only just dropped out. */
const staying = (s: State): Seat[] => s.people.flatMap((p, seat) => (p && (p.gone === null || (s.now - p.gone <= LEFT_MS && s.players.some((q) => q.seat === seat))) ? [seat] : []));
/** Whether this is the last round, by plan or because there is hardly anyone left. */
export const lastRound = (s: State) => s.past.length + 1 >= s.rounds || (s.config.way === 'each' && staying(s).length < FEWEST);
/** Every round so far, this one included. */
export const allRounds = (s: State): Round[] => [...s.past, { players: s.players, lines: s.lines }];

/** Players whose page this step is still waiting for. */
export function waitingFor(s: State): number[] {
  if (s.phase !== 'play') return [];
  return s.lines.map((_, n) => holder(s, n)).filter((p) => !s.drafts[p]!.done);
}

// ---------- The reveal ----------

export const pageShown = (s: State) => s.showing.line * (MOST_SEATS + 2) + s.showing.page;
export const lineIsOver = (s: State) => s.showing.page >= s.lines[s.showing.line]!.length - 1;
/** Whoever started the line turns its pages. Null when they are gone, and anyone may. */
export function presenter(s: State): number | null {
  return s.phase === 'reveal' && isHere(s, s.showing.line) ? s.showing.line : null;
}

const plain = (text: string) =>
  text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\b(an?|the)\b/g, '')
    .replace(/\s+/g, '');
export const wordsAt = (line: readonly Page[], at: number): string => {
  const page = line.at(at);
  return page && 'words' in page ? page.words : '';
};
/** Whether the last words are the first ones, give or take a "the" or a comma. */
export const gotThrough = (line: readonly Page[]) => line.length > 1 && plain(wordsAt(line, 0)) !== '' && plain(wordsAt(line, 0)) === plain(wordsAt(line, -1));

/** The page with the most stamps in the whole game, first come first served. */
export function favourite(s: State): { round: number; line: number; page: number; stamps: number } | null {
  let best: { round: number; line: number; page: number; stamps: number } | null = null;
  allRounds(s).forEach(({ lines }, round) =>
    lines.forEach((pages, line) =>
      pages.forEach((p, page) => {
        const stamps = Object.keys(p.stamps).length;
        if (stamps > (best?.stamps ?? 0)) best = { round, line, page, stamps };
      }),
    ),
  );
  return best;
}

/** Seats to give up: between games, or never in this one. */
export function abandoned(s: State): Seat[] {
  const playing = s.phase === 'play' || s.phase === 'reveal';
  return s.people.flatMap((p, seat) => (p?.gone != null && s.now - p.gone > LEFT_MS && !(playing && s.players.some((q) => q.seat === seat)) ? [seat] : []));
}

// ---------- Turning over ----------

export const secondsFor = (kind: Kind, pace: Pace) => (pace === 'off' ? null : SECONDS[pace][kind]);

function begin(s: State): State {
  const limits = s.lines.map((line) => secondsFor(kindOf(line), s.config.way === 'around' ? 'off' : s.config.pace) ?? 0);
  const limit = Math.max(...limits);
  return { ...s, turn: s.turn + 1, ends: limit ? s.now + limit * 1000 : null, drafts: s.players.map(() => blank) };
}

function draw(s: State): { idea: number; state: State } {
  const { value, next } = random(s.seed);
  const dealt = s.dealt.length > IDEAS.length / 2 ? [] : s.dealt;
  const left = IDEAS.flatMap((_, i) => (dealt.includes(i) ? [] : [i]));
  const idea = left[Math.floor(value * left.length)]!;
  return { idea, state: { ...s, seed: next, dealt: [...dealt, idea] } };
}

const fromBox = (words: string): Page => ({ words, by: null, stamps: {} });

function start(s: State, seed: number): State {
  return canStart(s) ? deal({ ...s, seed, past: [], rounds: roundsFor(howMany(s)) }, here(s)) : s;
}
const nextRound = (s: State): State => (lastRound(s) ? { ...s, phase: 'end' } : deal({ ...s, past: allRounds(s) }, staying(s)));

/** Starts a round. `seats` are the phones that play it, if everyone has their own. */
function deal(s: State, seats: readonly Seat[]): State {
  const { way, people } = s.config;
  let state = s;
  let players: Player[];
  if (way === 'around') {
    // Somebody else starts each round.
    players = Array.from({ length: people }, (_, i) => (i + s.past.length) % people).map((seat) => ({ seat, name: `Player ${seat + 1}` }));
  } else {
    players = seats.map((seat) => ({ seat, name: s.people[seat]!.name }));
    // A new order each round, so lines take new ways round.
    for (let i = players.length - 1; i > 0; i--) {
      const { value, next } = random(state.seed);
      state = { ...state, seed: next };
      const j = Math.floor(value * (i + 1));
      [players[i], players[j]] = [players[j]!, players[i]!];
    }
  }
  const offers = Array.from({ length: way === 'around' ? 1 : players.length }, () => {
    const card = draw(state);
    state = card.state;
    return IDEAS[card.idea]!;
  });
  const lines = offers.map((words) => (startFor(s.config) === 'write' ? [] : [fromBox(words)]));
  return begin({ ...state, phase: 'play', players, lines, offers, own: drawsOwn(s.config, players.length), step: 0, steps: stepsFor(s.config, players.length), showing: { line: 0, page: 0 } });
}

/** Puts everyone's page on their line and hands the lines on. */
function turnOver(s: State): State {
  const lines = s.lines.map((line, n): readonly Page[] => {
    const by = holder(s, n);
    const { ink } = s.drafts[by]!;
    const words = s.drafts[by]!.words.trim();
    if (kindOf(line) === 'draw') return isBlank(ink) ? line : [...line, { ink, by, stamps: {} }];
    // A line has to start somewhere, so whoever chose nothing gets the box's words too.
    if (!line.length && (!words || words === s.offers[n])) return [fromBox(s.offers[n]!)];
    return words ? [...line, { words, by, stamps: {} }] : line;
  });
  if (s.step + 1 < s.steps) return begin({ ...s, lines, step: s.step + 1 });
  return { ...s, lines, phase: 'reveal', turn: s.turn + 1, ends: null, drafts: [], showing: { line: 0, page: 0 } };
}

function settle(s: State): State {
  if (s.phase !== 'play') return s;
  const waiting = waitingFor(s);
  const lost = (p: number) => {
    const gone = s.config.way === 'each' ? (s.people[s.players[p]!.seat]?.gone ?? null) : null;
    return gone !== null && s.now - gone > AWAY_MS;
  };
  const allIn = waiting.every(lost) && s.players.some((_, p) => isHere(s, p));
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
      return s.phase === 'idle' || s.phase === 'end' ? { ...s, phase: 'idle', config: { ...s.config, ...event.change } } : s;
    case 'start':
      return start(s, event.seed);
    case 'ink':
    case 'words':
    case 'done': {
      const draft = s.drafts[event.player];
      const line = lineOf(s, event.player);
      if (!draft || line === null || event.turn !== s.turn) return s;
      const drawing = kindOf(s.lines[line]!) === 'draw';
      const next = event.k === 'done' ? { ...draft, done: event.done } : event.k === 'ink' ? { ...draft, ink: drawing ? change(draft.ink, event) : draft.ink } : { ...draft, words: event.text.slice(0, LONGEST_WORDS) };
      return settle({ ...s, drafts: put(s.drafts, event.player, next) });
    }
    case 'next': {
      if (s.phase !== 'reveal' || (event.seen !== undefined && event.seen !== pageShown(s))) return s;
      const { line, page } = s.showing;
      if (!lineIsOver(s)) return { ...s, showing: { line, page: page + 1 } };
      return line + 1 < s.lines.length ? { ...s, showing: { line: line + 1, page: 0 } } : nextRound(s);
    }
    case 'stamp': {
      const { line, page } = s.showing;
      const on = s.lines[line]?.[page];
      if (s.phase !== 'reveal' || event.seen !== pageShown(s) || !on || on.by === event.player || !s.players[event.player]) return s;
      return { ...s, lines: put(s.lines, line, put(s.lines[line]!, page, { ...on, stamps: { ...on.stamps, [event.player]: event.stamp } })) };
    }
    case 'hurry':
      return s.phase === 'play' ? turnOver(s) : s;
    case 'stop':
      return { ...s, phase: 'idle', ends: null };
    case 'tick': {
      // The clock waits while the screen sleeps or every phone has dropped out.
      const gap = now - before.now;
      const paused = gap > ASLEEP_MS || !s.players.some((_, p) => isHere(s, p));
      return settle(paused && s.ends !== null ? { ...s, ends: s.ends + gap } : s);
    }
  }
}
