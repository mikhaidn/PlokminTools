/** Tables for the tests, drawn as text. */
import { EIGHT, EMPTY, HIGH, spot, type Ball, type Board } from './rack.ts';
import { freshTable, type Table } from './table.ts';

let ids = 1;
/** Rows from the bottom up: a digit is a colour, 8 an eight-ball, a dot nothing. Odd rows have eight places. */
export function table(...rows: string[]): Board {
  const board: (Ball | null)[] = [...EMPTY];
  rows.forEach((row, r) => [...row.replaceAll(' ', '')].forEach((ch, k) => {
    if (ch !== '.') board[spot(2 * k + (r % 2), r)] = { id: ids++, c: ch === '8' ? EIGHT : Number(ch) };
  }));
  return board;
}

/** A table where everything has just come to rest. The next tick sees what is on it. */
export const settled = (board: Board, more: Partial<Table> = {}): Table => ({ ...freshTable(1), phase: 'rolling', clock: 2, piece: null, board, ...more });
export const TRIANGLE = table('000', '00', '.0');
export const LINE = table('000000');
export const HEXAGON = table('1002', '010', '.00');
/** One row more than there is room for, with nobody beside a ball of the same colour. */
export const FULL = table(...Array.from({ length: HIGH + 1 }, (_, r) => (r % 2 ? '34501234' : '012345012')));
export const HEAP = table('0000', '00');
