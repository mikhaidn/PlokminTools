/** What the big screen tells a phone, and what a phone asks for. Everything is checked where it arrives. Pure. */
import { MOST_SEATS, type Seat } from '../../src/motion/seats.ts';
import { tidyName } from '../../src/motion/protocol.ts';
import { mayOffer, timeLeft, type End, type Match, type Sides, type Why } from './match.ts';
import { PROMOTIONS, type Move, type Position, type Side } from './rules.ts';

export interface Player {
  name: string;
  /** Null for somebody at the big screen itself. */
  seat: Seat | null;
  /** Their phone is connected, or they don't need one. */
  here: boolean;
}
export interface View {
  position: Position;
  /** How many there have been. A move says which one it is, so that none counts twice. */
  moves: number;
  last: Move | null;
  players: Sides<Player>;
  /** Milliseconds, when this was sent. */
  left: Sides<number> | null;
  /** Whether the clock of whoever's turn it is runs. */
  ticking: boolean;
  offer: Side | null;
  /** Who may offer a draw now. */
  may: Sides<boolean>;
  end: End | null;
  /** How many others are looking on. */
  watching: number;
}

export const viewOf = (m: Match, players: Sides<Player>, watching: number, now: number): View => ({
  position: m.position,
  moves: m.moves.length,
  last: m.last,
  players,
  left: m.left && { w: timeLeft(m, 'w', now)!, b: timeLeft(m, 'b', now)! },
  ticking: m.since !== null,
  offer: m.offer,
  may: { w: mayOffer(m, 'w'), b: mayOffer(m, 'b') },
  end: m.end,
  watching,
});

/** Which side this seat plays, or null for whoever watches. */
export const sideIn = (v: Pick<View, 'players'>, seat: Seat | null): Side | null => (seat === null ? null : v.players.w.seat === seat ? 'w' : v.players.b.seat === seat ? 'b' : null);

const side = (v: unknown): v is Side => v === 'w' || v === 'b';
const whole = (v: unknown, below: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < below;
type Raw = Record<string, unknown>;
const raw = (v: unknown): Raw | null => (typeof v === 'object' && v !== null ? (v as Raw) : null);
const both = <T>(v: unknown, read: (x: unknown) => T | null): Sides<T> | null => {
  const r = raw(v);
  const [w, b] = [r && read(r.w), r && read(r.b)];
  return w === null || b === null ? null : { w, b };
};

function readMove(v: unknown): Move | null {
  const m = raw(v);
  if (!m || !whole(m.from, 64) || !whole(m.to, 64)) return null;
  const into = PROMOTIONS.find((p) => p === m.into);
  return { from: m.from, to: m.to, ...(into && { into }) };
}

function readPosition(v: unknown): Position | null {
  const p = raw(v);
  if (!p || typeof p.board !== 'string' || !/^[.pnbrqkPNBRQK]{64}$/.test(p.board) || !side(p.turn)) return null;
  // Every rule looks for both kings.
  if (!p.board.includes('k') || !p.board.includes('K')) return null;
  if (typeof p.castling !== 'string' || !/^[KQkq]{0,4}$/.test(p.castling) || !(p.passed === null || whole(p.passed, 64)) || !whole(p.quiet, 10_000)) return null;
  return { board: p.board, turn: p.turn, castling: p.castling, passed: p.passed, quiet: p.quiet };
}

function readPlayer(v: unknown): Player | null {
  const p = raw(v);
  if (!p || typeof p.name !== 'string' || !(p.seat === null || whole(p.seat, MOST_SEATS))) return null;
  return { name: tidyName(p.name), seat: p.seat, here: p.here !== false };
}

const WHYS: readonly Why[] = ['mate', 'time', 'resigned', 'stalemate', 'repeated', 'quiet', 'few', 'agreed'];

export function readView(data: unknown): View | null {
  const v = raw(data);
  const position = readPosition(v?.position);
  const players = both(v?.players, readPlayer);
  if (!v || !position || !players || !whole(v.moves, 10_000)) return null;
  const end = raw(v.end);
  const why = WHYS.find((w) => w === end?.why);
  return {
    position,
    players,
    moves: v.moves,
    last: readMove(v.last),
    left: both(v.left, (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null)),
    ticking: v.ticking === true,
    offer: side(v.offer) ? v.offer : null,
    may: both(v.may, (x) => x === true) ?? { w: false, b: false },
    end: why ? { why, winner: side(end?.winner) ? end.winner : null } : null,
    watching: whole(v.watching, MOST_SEATS + 1) ? v.watching : 0,
  };
}

export type Ask =
  /** `after` is how many moves there were before it. */
  | { k: 'move'; after: number; move: Move }
  | { k: 'resign' | 'offer' | 'accept' | 'decline' };

export function readAsk(data: unknown): Ask | null {
  const a = raw(data);
  if (a?.k === 'resign' || a?.k === 'offer' || a?.k === 'accept' || a?.k === 'decline') return { k: a.k };
  const move = a?.k === 'move' ? readMove(a.move) : null;
  return move && whole(a!.after, 10_000) ? { k: 'move', after: a!.after, move } : null;
}
