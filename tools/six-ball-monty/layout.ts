/** Where the tables stand, and where things are on one. Lengths on a table are in balls. Pure. */
import { HIGH, ROW, WIDE } from './rack.ts';

export const RAIL = 0.8;
/** The name, and the next three. */
export const HEAD = 2.5;
/** Between the line and the far rail, where the next piece comes in. */
export const ROOM = 2.7;
/** From the near cushion to the line. */
export const FIELD = 1 + (HIGH - 1) * ROW;
export const TABLE_W = WIDE + 2 * RAIL;
export const TABLE_H = HEAD + 2 * RAIL + ROOM + FIELD;
/** Between two tables, and to the edge. */
const GAP = 0.9;

/** In pixels: the upper left corner, and how big a ball is. */
export interface Place {
  left: number;
  top: number;
  u: number;
}

/** The middle of a ball, on the table. */
export const across = (x: number): number => RAIL + 0.5 + x / 2;
export const down = (row: number): number => HEAD + RAIL + ROOM + FIELD - 0.5 - row * ROW;

/** The lobby keeps the lower right corner to itself: this much of the width. */
const CORNER = 0.105;

/** `n` tables of the same size, as big as they fit. */
export function hall(w: number, h: number, n: number, inLobby = false): Place[] {
  const wide = inLobby ? w * (1 - CORNER) : w;
  let best = { u: 0, columns: 1, rows: 1 };
  for (let rows = 1; rows <= n; rows++) {
    const columns = Math.ceil(n / rows);
    const u = Math.min(wide / (columns * (TABLE_W + GAP) + GAP), h / (rows * (TABLE_H + GAP) + GAP));
    if (u > best.u) best = { u, columns, rows };
  }
  const { u, columns, rows } = best;
  const widest = (columns * (TABLE_W + GAP) - GAP) * u;
  // In the middle of everything if it fits there, and otherwise of what the lobby leaves.
  const middle = Math.min(w / 2, Math.max(wide - GAP * u - widest / 2, widest / 2));
  const top = (h - (rows * (TABLE_H + GAP) - GAP) * u) / 2;
  return Array.from({ length: n }, (_, i) => {
    const row = Math.floor(i / columns);
    const here = Math.min(columns, n - row * columns);
    return { u, left: middle + ((i % columns) - here / 2) * (TABLE_W + GAP) * u + (GAP * u) / 2, top: top + row * (TABLE_H + GAP) * u };
  });
}

/** One table to play on by touch, and the others small: above it on an upright screen, beside it otherwise. */
export function upClose(w: number, h: number, n: number, mine: number): Place[] {
  if (n < 2) return hall(w, h, n);
  const upright = h > w;
  const others = hall(upright ? w : w * 0.4, upright ? h * 0.2 : h, n - 1);
  const [own] = hall(upright ? w : w * 0.6, upright ? h * 0.8 : h, 1);
  const places = others.map((p) => (upright ? p : { ...p, left: p.left + w * 0.6 }));
  places.splice(mine, 0, { ...own!, top: own!.top + (upright ? h * 0.2 : 0) });
  return places;
}
