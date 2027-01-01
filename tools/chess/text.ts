/** What the big screen and the phones say. Pure. */
import type { End } from './match.ts';
import { inCheck, type Kind, type Piece, sideOf, kindOf, type Side } from './rules.ts';
import type { View } from './view.ts';

export const KINDS: Readonly<Record<Kind, string>> = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
export const SIDES: Readonly<Record<Side, string>> = { w: 'White', b: 'Black' };
/** "white pawn". */
export const pieceText = (p: Piece): string => `${SIDES[sideOf(p)].toLowerCase()} ${KINDS[kindOf(p)]}`;

/** "4:05", and "9.4" once every second counts. */
export function clockText(ms: number): string {
  if (ms < 10_000) return (Math.ceil(ms / 100) / 10).toFixed(1);
  const s = Math.ceil(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export interface Said {
  title: string;
  detail: string;
}

/** How it ended. `you` is the side of whoever reads it, or null for everybody else. */
export function endText(end: End, name: (side: Side) => string, you: Side | null): Said {
  const { why, winner } = end;
  if (winner) {
    const loser = winner === 'w' ? 'b' : 'w';
    const they = (side: Side) => (side === you ? 'You' : name(side));
    const how = why === 'mate' ? 'Checkmate' : why === 'time' ? `${they(loser)} ran out of time` : `${they(loser)} resigned`;
    return { title: winner === you ? 'You win' : `${name(winner)} wins`, detail: how };
  }
  const how: Partial<Record<End['why'], string>> = {
    stalemate: 'Stalemate: no move left, and no check',
    repeated: 'The same position for the third time',
    quiet: 'Fifty moves without a pawn or a capture',
    few: 'Too few pieces left for a checkmate',
    agreed: 'Agreed by both',
    time: 'Out of time, but nothing left to win with',
  };
  return { title: 'It’s a draw', detail: how[why] ?? '' };
}

/** The line that says what is going on. */
export function nowText(v: View, you: Side | null): Said {
  const { turn } = v.position;
  const name = (side: Side) => v.players[side].name;
  if (v.end) return endText(v.end, name, you);
  const check = inCheck(v.position);
  const away = (['w', 'b'] as const).find((s) => !v.players[s].here);
  const detail = v.offer && v.offer !== you ? `${name(v.offer)} offers a draw` : v.offer ? 'You offered a draw' : away && away !== you ? `${name(away)}’s phone is asleep` : '';
  if (turn === you) return { title: check ? 'You’re in check' : 'Your move', detail };
  return { title: check ? `${name(turn)} is in check` : `${name(turn)} to move`, detail };
}

/** "1 watching", or nothing. */
export const watchingText = (n: number): string => (n ? `${n} watching` : '');

/** Moves in pairs, as they are written down. */
export const pairs = (moves: readonly string[]): { n: number; w: string; b: string }[] =>
  Array.from({ length: Math.ceil(moves.length / 2) }, (_, i) => ({ n: i + 1, w: moves[2 * i]!, b: moves[2 * i + 1] ?? '' }));
