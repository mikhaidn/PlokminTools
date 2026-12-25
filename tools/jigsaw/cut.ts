/** The table, the board on it, and how a picture is cut into pieces. Pure; everything is in table units. */
import { random } from '../../src/motion/random.ts';

export const TABLE = { w: 1600, h: 900 } as const;
/** The strip at the top of the big screen where the words are. */
export const WORDS = 52;
/** Where the finished picture goes. */
export const BOARD = { x: 425, y: 72, w: 750, h: 500 } as const;
/** The lobby shows its code at the bottom right of the big screen, so no piece goes there. */
export const CORNER = { x: 1425, y: 650 } as const;

export const SIZES = [24, 48, 96] as const;
export type Size = (typeof SIZES)[number];
const GRID: Record<Size, readonly [cols: number, rows: number]> = { 24: [6, 4], 48: [8, 6], 96: [12, 8] };

export interface Grid {
  cols: number;
  rows: number;
  /** One piece without its tabs. */
  w: number;
  h: number;
}
export function gridOf(size: Size): Grid {
  const [cols, rows] = GRID[size];
  return { cols, rows, w: BOARD.w / cols, h: BOARD.h / rows };
}

/** The top left corner of a piece when it lies where it belongs. Pieces count from the top left, row by row. */
export function homeOf(size: Size, piece: number): { x: number; y: number } {
  const { cols, w, h } = gridOf(size);
  return { x: BOARD.x + (piece % cols) * w, y: BOARD.y + Math.floor(piece / cols) * h };
}

export function neighbours(size: Size, piece: number): number[] {
  const { cols, rows } = gridOf(size);
  const [c, r] = [piece % cols, Math.floor(piece / cols)];
  return [c > 0 && piece - 1, c < cols - 1 && piece + 1, r > 0 && piece - cols, r < rows - 1 && piece + cols].filter((n) => n !== false);
}

/** Numbers from 0 to 1, the same ones on every device for the same seed. */
export function dice(seed: number): () => number {
  let state = seed;
  return () => {
    const { value, next } = random(state);
    state = next;
    return value;
  };
}

type Point = readonly [x: number, y: number];
/** Where it starts, and then three points for every curve: two that pull, and where it ends. */
export type Outline = readonly Point[];

/** How far a tab may stick out, as a part of the piece's shorter side. */
export const TAB = 0.3;

/** One cut, from 0 to 1 along it and to either side, before it is laid on the picture. */
function cut(roll: () => number): Point[] {
  const side = roll() < 0.5 ? -1 : 1;
  const wobble = () => (roll() - 0.5) * 0.07;
  const [a, b, c, d, e] = [wobble(), wobble(), wobble(), wobble(), wobble()];
  const t = 0.095;
  const points: Point[] = [
    [0, 0], [0.2, a], [0.5 + b + d, -t + c],
    [0.5 - t + b, t + c], [0.5 - 2 * t + b - d, 3 * t + c], [0.5 + 2 * t + b - d, 3 * t + c],
    [0.5 + t + b, t + c], [0.5 + b + d, -t + c], [0.8, e],
    [1, 0],
  ];
  return points.map(([along, off]) => [along, off * side]);
}
const straight: Point[] = Array.from({ length: 10 }, (_, i) => [i / 9, 0]);

/** The outline of every piece where it belongs. Two neighbours share the very same points. */
export function cutPicture(size: Size, seed: number): Outline[] {
  const { cols, rows, w, h } = gridOf(size);
  const roll = dice(seed);
  const short = Math.min(w, h);
  const across = Array.from({ length: rows + 1 }, (_, r) =>
    Array.from({ length: cols }, (_, c) => (r === 0 || r === rows ? straight : cut(roll)).map(([t, n]): Point => [BOARD.x + (c + t) * w, BOARD.y + r * h + n * short])),
  );
  const down = Array.from({ length: rows }, (_, r) =>
    Array.from({ length: cols + 1 }, (_, c) => (c === 0 || c === cols ? straight : cut(roll)).map(([t, n]): Point => [BOARD.x + c * w + n * short, BOARD.y + (r + t) * h])),
  );
  return Array.from({ length: size }, (_, piece) => {
    const [c, r] = [piece % cols, Math.floor(piece / cols)];
    const [top, right, bottom, left] = [across[r]![c]!, down[r]![c + 1]!, across[r + 1]![c]!, down[r]![c]!];
    return [...top, ...right.slice(1), ...bottom.toReversed().slice(1), ...left.toReversed().slice(1)];
  });
}
