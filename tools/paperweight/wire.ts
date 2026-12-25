/** What the screen and a phone say to each other. A phone hears only what its own player may see. Pure. */
import { readChange, type Ink, type InkChange } from '../../src/drawing/ink.ts';
import type { Seat } from '../../src/motion/seats.ts';
import { boutOn, canStart, cornerOf, here, LONGEST_TITLE, playerAt, resting, ROUNDS, titleFor, voters, waitingFor, winnerOf, type Beat, type Corner, type State } from './game.ts';

interface Timed {
  turn: number;
  /** Milliseconds, or null without a clock. */
  left: number | null;
}
interface Work extends Timed {
  done: boolean;
  /** What this player had already written, for a phone that comes back. */
  mine: string;
  /** Who everyone is waiting for. */
  waiting: string[];
}
export interface Write extends Work {
  k: 'write';
  /** A title from the box to take instead of your own. */
  offer: string;
}
export interface Draw extends Work {
  k: 'draw';
  title: string;
  round: number;
  rounds: number;
}
export interface Ring extends Timed {
  k: 'ring';
  beat: Beat;
  title: string;
  final: boolean;
  /** Null where nobody turned up. */
  names: (string | null)[];
  /** The corner this player's fighter is in, or null for somebody who votes. */
  corner: Corner | null;
  vote: Corner | null;
  /** Null until it is over, or when both are still standing. */
  winner: Corner | null;
}
export interface Lobby {
  k: 'lobby';
  ready: boolean;
  /** A game has just ended. */
  again: boolean;
  names: string[];
}
/** `late` joined while the others were drawing. */
export type View = Write | Draw | Ring | Lobby | { k: 'late' };
/** `mine` is the drawing this phone had started; a corner is one to vote for. */
export type InkFor = { k: 'ink'; turn: number; which: 'mine' | Corner } & InkChange;
export type ToPhone = View | InkFor;

export type FromPhone =
  | ({ k: 'ink'; turn: number } & InkChange)
  | { k: 'words'; turn: number; text: string }
  | { k: 'done'; turn: number; done: boolean }
  | { k: 'vote'; turn: number; corner: Corner }
  | { k: 'start' };

export function viewFor(s: State, seat: Seat): View {
  if (resting(s)) return { k: 'lobby', ready: canStart(s), again: s.phase === 'end', names: here(s).map((n) => s.people[n]!.name) };
  const timed: Timed = { turn: s.turn, left: s.ends === null ? null : Math.max(0, s.ends - s.now) };
  const player = playerAt(s, seat);
  const bout = boutOn(s);
  if (bout) {
    return {
      k: 'ring', ...timed, beat: s.beat, title: bout.title.words, final: bout.final,
      // Before the entrance, nobody knows who has turned up.
      names: bout.corners.map((f) => (s.beat === 'title' ? '' : (f?.name ?? null))),
      corner: player < 0 ? null : cornerOf(bout, player),
      vote: bout.votes[seat] ?? null,
      winner: s.beat === 'result' ? winnerOf(bout) : null,
    };
  }
  if (player < 0) return { k: 'late' };
  const draft = s.drafts[player]!;
  const work: Work = { ...timed, done: draft.done, mine: draft.words, waiting: waitingFor(s).map((n) => s.people[n]?.name ?? '') };
  if (s.phase === 'write') return { k: 'write', ...work, offer: s.offers[player]! };
  return { k: 'draw', ...work, title: s.titles[titleFor(player, s.round, s.players.length)]!.words, round: s.round, rounds: ROUNDS };
}

/** The two drawings, for a phone that has to choose between them. */
export function choiceFor(s: State, seat: Seat): Ink[] {
  const bout = boutOn(s);
  return bout && s.beat === 'vote' && voters(s).includes(seat) ? bout.corners.map((f) => f?.ink ?? []) : [];
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const count = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0;
const isCorner = (v: unknown): v is Corner => v === 0 || v === 1;

/** A phone is somebody else's device, so nothing is taken on trust. */
export function readFromPhone(m: unknown): FromPhone | null {
  if (!isObject(m)) return null;
  if (m.k === 'start') return { k: 'start' };
  const { turn } = m;
  if (!count(turn)) return null;
  switch (m.k) {
    case 'ink': {
      const ink = readChange(m);
      return ink && { k: 'ink', turn, ...ink };
    }
    case 'words':
      return typeof m.text === 'string' ? { k: 'words', turn, text: m.text.replace(/[\p{Cc}\s]+/gu, ' ').slice(0, LONGEST_TITLE) } : null;
    case 'done':
      return typeof m.done === 'boolean' ? { k: 'done', turn, done: m.done } : null;
    case 'vote':
      return isCorner(m.corner) ? { k: 'vote', turn, corner: m.corner } : null;
    default:
      return null;
  }
}

const WORK = ['turn', 'left', 'done', 'mine', 'waiting'];
const VIEWS: Record<View['k'], readonly string[]> = {
  write: [...WORK, 'offer'],
  draw: [...WORK, 'title', 'round', 'rounds'],
  ring: ['turn', 'left', 'beat', 'title', 'final', 'names', 'corner', 'vote', 'winner'],
  lobby: ['ready', 'again', 'names'],
  late: [],
};
/** The screen is the one this phone chose, but it may be running an older or newer version of the page. */
export function readFromScreen(m: unknown): ToPhone | null {
  if (!isObject(m)) return null;
  if (m.k === 'ink') {
    const ink = readChange(m);
    return ink && count(m.turn) && (m.which === 'mine' || isCorner(m.which)) ? { k: 'ink', turn: m.turn, which: m.which, ...ink } : null;
  }
  const fields = typeof m.k === 'string' && Object.hasOwn(VIEWS, m.k) ? VIEWS[m.k as View['k']] : null;
  return fields?.every((f) => f in m) ? (m as unknown as View) : null;
}
