/** What the screen and a phone say to each other. A phone hears only what its own player may see. Pure. */
import { canStart, here, kindOf, lastRound, LONGEST_WORDS, lineIsOver, lineOf, pageShown, presenter, STAMPS, waitingFor, type Kind, type Stamp, type State } from './game.ts';
import { readChange, type Ink, type InkChange } from '../../src/drawing/ink.ts';

export interface Task {
  k: 'task';
  turn: number;
  kind: Kind;
  step: number;
  steps: number;
  /** Whose page this is, "you" for your own words, or empty for words from the box. */
  from: string;
  /** The words to draw. A drawing to guess comes separately, as ink. */
  words: string;
  /** Words from the box to start with instead of your own, or empty. */
  offer: string;
  /** Milliseconds, or null without a clock. */
  left: number | null;
  done: boolean;
  /** What this player had already written, for a phone that comes back. */
  mine: string;
  /** Who everyone is waiting for. */
  waiting: string[];
}
export interface Lobby {
  k: 'lobby';
  ready: boolean;
  /** A game has just ended. */
  again: boolean;
  names: string[];
}
export interface Reveal {
  k: 'reveal';
  seen: number;
  /** Who started the line on the screen. */
  whose: string;
  /** This phone turns the pages. */
  turns: boolean;
  /** This player started the line. */
  yours: boolean;
  lineOver: boolean;
  /** This is the last line of the round, or of the whole game. */
  roundOver: boolean;
  gameOver: boolean;
  /** Null for your own page. */
  stamp: Stamp | 'none' | null;
}
/** Joined while a round was going on, or while one phone is going around. */
export type View = Task | Lobby | Reveal | { k: 'late' };
/** `given` is the drawing to guess, `mine` the one this phone had started. */
export type InkFor = { k: 'ink'; turn: number; which: 'given' | 'mine' } & InkChange;
export type ToPhone = View | InkFor;

export type FromPhone =
  | ({ k: 'ink'; turn: number } & InkChange)
  | { k: 'words'; turn: number; text: string }
  | { k: 'done'; turn: number; done: boolean }
  | { k: 'next'; seen: number }
  | { k: 'stamp'; seen: number; stamp: Stamp }
  | { k: 'start' };

export function taskFor(s: State, player: number): Task | null {
  const at = lineOf(s, player);
  if (at === null) return null;
  const line = s.lines[at]!;
  const last = line.at(-1);
  const draft = s.drafts[player]!;
  const kind = kindOf(line);
  return {
    k: 'task',
    turn: s.turn,
    kind,
    step: s.step,
    steps: s.steps,
    from: last?.by == null ? '' : last.by === player ? 'you' : s.players[last.by]!.name,
    words: last && 'words' in last ? last.words : '',
    offer: kind === 'write' ? s.offers[at]! : '',
    left: s.ends === null ? null : Math.max(0, s.ends - s.now),
    done: draft.done,
    mine: draft.words,
    waiting: waitingFor(s).map((p) => s.players[p]!.name),
  };
}

export function viewFor(s: State, seat: number): View {
  if (s.config.way === 'around') return { k: 'late' };
  if (s.phase === 'idle' || s.phase === 'end') return { k: 'lobby', ready: canStart(s), again: s.phase === 'end', names: here(s).map((n) => s.people[n]!.name) };
  const player = s.players.findIndex((p) => p.seat === seat);
  if (player < 0) return { k: 'late' };
  if (s.phase === 'play') return taskFor(s, player) ?? { k: 'late' };
  const { line, page } = s.showing;
  const on = s.lines[line]![page]!;
  const turner = presenter(s);
  const roundOver = line === s.lines.length - 1;
  return {
    k: 'reveal',
    seen: pageShown(s),
    whose: s.players[line]!.name,
    turns: turner === null || turner === player,
    yours: line === player,
    lineOver: lineIsOver(s),
    roundOver,
    gameOver: roundOver && lastRound(s),
    stamp: on.by === player ? null : (on.stamps[player] ?? 'none'),
  };
}

/** The drawing this player has to put into words. */
export function givenInk(s: State, player: number): Ink {
  const line = lineOf(s, player);
  const last = line === null ? undefined : s.lines[line]!.at(-1);
  return last && 'ink' in last ? last.ink : [];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;

/** A phone is somebody else's device, so nothing is taken on trust. */
export function readFromPhone(m: unknown): FromPhone | null {
  if (!isObject(m)) return null;
  switch (m.k) {
    case 'ink': {
      const ink = readChange(m);
      return ink && count(m.turn) ? { k: 'ink', turn: m.turn, ...ink } : null;
    }
    case 'words':
      return count(m.turn) && typeof m.text === 'string' ? { k: 'words', turn: m.turn, text: m.text.replace(/[\p{Cc}\s]+/gu, ' ').slice(0, LONGEST_WORDS) } : null;
    case 'done':
      return count(m.turn) && typeof m.done === 'boolean' ? { k: 'done', turn: m.turn, done: m.done } : null;
    case 'next':
      return count(m.seen) ? { k: 'next', seen: m.seen } : null;
    case 'stamp': {
      const stamp = STAMPS.find((s) => s === m.stamp);
      return stamp && count(m.seen) ? { k: 'stamp', seen: m.seen, stamp } : null;
    }
    case 'start':
      return { k: 'start' };
    default:
      return null;
  }
}

const VIEWS: Record<View['k'], readonly string[]> = {
  task: ['turn', 'kind', 'step', 'steps', 'from', 'words', 'offer', 'left', 'done', 'mine', 'waiting'],
  lobby: ['ready', 'again', 'names'],
  reveal: ['seen', 'whose', 'turns', 'yours', 'lineOver', 'roundOver', 'gameOver', 'stamp'],
  late: [],
};
/** The screen is the one this phone chose, but it may be running an older or newer version of the page. */
export function readFromScreen(m: unknown): ToPhone | null {
  if (!isObject(m)) return null;
  if (m.k === 'ink') {
    const ink = readChange(m);
    return ink && count(m.turn) && (m.which === 'given' || m.which === 'mine') ? { k: 'ink', turn: m.turn, which: m.which, ...ink } : null;
  }
  const fields = typeof m.k === 'string' && Object.hasOwn(VIEWS, m.k) ? VIEWS[m.k as View['k']] : null;
  return fields?.every((f) => f in m) ? (m as unknown as View) : null;
}

