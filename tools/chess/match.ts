/** One game between two people: whose turn it is, their clocks, and how it ended. Pure: `now` is in milliseconds on the screen's clock. */
import type { Seat } from '../../src/motion/seats.ts';
import { allMoves, bare, inCheck, keyOf, other, play, START, tooFew, written, type Move, type Position, type Side } from './rules.ts';

export const MINUTES = [0, 3, 5, 10, 20] as const;
export type Minutes = (typeof MINUTES)[number];
/** Nobody has to claim these: the game is a draw by itself. */
const REPEATS = 3;
const QUIET_MOVES = 100;

export type Why = 'mate' | 'time' | 'resigned' | 'stalemate' | 'repeated' | 'quiet' | 'few' | 'agreed';
export interface End {
  why: Why;
  winner: Side | null;
}

export type Sides<T> = Readonly<Record<Side, T>>;
export interface Match {
  position: Position;
  /** As they are written down. */
  moves: readonly string[];
  last: Move | null;
  /** Every position so far, to notice one that keeps coming back. */
  seen: readonly string[];
  /** Whose seat plays which side, or null for somebody at the big screen itself. */
  seats: Sides<Seat | null>;
  /** What each has left, as of `since`. Null without a clock. */
  left: Sides<number> | null;
  /** When the clock of whoever's turn it is started, or null while none runs. White's first move is free. */
  since: number | null;
  /** Who would take a draw. */
  offer: Side | null;
  /** How many moves there were when each last offered one, so that nobody does it all the time. */
  offered: Sides<number>;
  end: End | null;
}

export type Event =
  | { k: 'move'; side: Side; move: Move }
  | { k: 'resign' | 'offer' | 'accept' | 'decline'; side: Side }
  /** Nobody did anything, but somebody's time may be up. */
  | { k: 'tick' }
  /** Everything stands still, or goes on. */
  | { k: 'hold' | 'go' };

export function begin(seats: Sides<Seat | null>, minutes: Minutes, position = START): Match {
  const time = minutes * 60_000;
  return { position, moves: [], last: null, seen: [keyOf(position)], seats, left: time ? { w: time, b: time } : null, since: null, offer: null, offered: { w: -2, b: -2 }, end: null };
}

/** What this side has left now. */
export function timeLeft(m: Match, side: Side, now: number): number | null {
  if (!m.left) return null;
  return Math.max(0, m.left[side] - (m.since !== null && m.position.turn === side ? now - m.since : 0));
}
const times = (m: Match, now: number): Match['left'] => m.left && { w: timeLeft(m, 'w', now)!, b: timeLeft(m, 'b', now)! };

const finish = (m: Match, why: Why, winner: Side | null, now: number): Match => ({ ...m, left: times(m, now), since: null, offer: null, end: { why, winner } });

/** How a position ends the game by itself. */
function endOf(p: Position, seen: readonly string[]): End | null {
  if (!allMoves(p).length) return inCheck(p) ? { why: 'mate', winner: other(p.turn) } : { why: 'stalemate', winner: null };
  if (tooFew(p.board)) return { why: 'few', winner: null };
  if (seen.filter((key) => key === seen.at(-1)).length >= REPEATS) return { why: 'repeated', winner: null };
  return p.quiet >= QUIET_MOVES ? { why: 'quiet', winner: null } : null;
}

/** A draw can be offered once per move of one's own. */
export const mayOffer = (m: Pick<Match, 'moves' | 'offered' | 'offer' | 'end'>, side: Side): boolean => !m.end && !m.offer && m.moves.length - m.offered[side] >= 2;

/** The same match again when nothing came of it. */
export function step(m: Match, e: Event, now: number): Match {
  if (m.end) return m;
  // Time that has run out counts before whatever came too late.
  const { turn } = m.position;
  if (timeLeft(m, turn, now) === 0) return finish(m, 'time', bare(m.position.board, other(turn)) ? null : other(turn), now);
  switch (e.k) {
    case 'tick':
      return m;
    case 'hold':
      return m.since === null ? m : { ...m, left: times(m, now), since: null };
    case 'go':
      return m.since !== null || !m.left || !m.moves.length ? m : { ...m, since: now };
    case 'resign':
      return finish(m, 'resigned', other(e.side), now);
    case 'offer':
      return mayOffer(m, e.side) ? { ...m, offer: e.side, offered: { ...m.offered, [e.side]: m.moves.length } } : m;
    case 'accept':
      return m.offer === other(e.side) ? finish(m, 'agreed', null, now) : m;
    case 'decline':
      return m.offer === other(e.side) ? { ...m, offer: null } : m;
    case 'move': {
      const position = e.side === turn ? play(m.position, e.move) : null;
      if (!position) return m;
      const seen = [...m.seen, keyOf(position)];
      const end = endOf(position, seen);
      return {
        ...m,
        position,
        seen,
        last: e.move,
        moves: [...m.moves, written(m.position, e.move)],
        left: times(m, now),
        since: m.left && !end ? now : null,
        // Going on with the game is an answer too.
        offer: m.offer === e.side ? m.offer : null,
        end,
      };
    }
  }
}
