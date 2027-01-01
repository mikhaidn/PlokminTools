/**
 * What a mountain is made of. Everything that can be touched is a shape, so what you see is what the hammer
 * gets. y is metres above the meadow.
 */
import { groundOf, type Ground, type P, type Shape, type Stuff } from './ground.ts';
import { STANDING } from './swing.ts';

/** What a shape is drawn as. */
export type Look = 'land' | 'log' | 'chair' | 'hut' | 'roof' | 'ice' | 'mast' | 'basket' | 'branch';
export interface Piece extends Shape {
  look: Look;
}

/** What can't be touched. It is behind him, or too small to matter. */
export interface Scenery {
  /** x, the foot, and how tall. */
  firs?: readonly (readonly [x: number, y: number, tall: number])[];
  /** Trees whose branches can be climbed. The same numbers. */
  trunks?: readonly (readonly [x: number, y: number, tall: number])[];
  /** From here to there, on ground this high. */
  flowers?: readonly (readonly [from: number, to: number, y: number])[];
  /** Hanging from a branch. */
  needles?: readonly { at: P; to: P }[];
  lift?: { cable: readonly [P, P]; chairs: readonly P[] };
  /** A door and a window, for a hut whose lower left corner is here, and the top of its chimney. */
  station?: { x: number; y: number; smoke: P };
  mast?: { x: number; from: number; y: number };
  balloon?: { at: P; tied: P };
  /** Along the underside of something, from left to right. */
  icicles?: readonly P[];
  /** What holds something up. */
  ropes?: readonly (readonly [P, P])[];
  /** Where the flag at the top is, and the chair. */
  flag: number;
  seat: number;
}

export interface Mountain {
  id: string;
  name: string;
  about: string;
  pieces: readonly Piece[];
  /** Stand still here, to the right of `left`, and that was it. */
  top: { left: number; y: number };
  /** Where people begin in a race, side by side. */
  line: { x: number; gap: number };
  /** The air goes from warm to cold between these heights. */
  chill: readonly [number, number];
  /** Above this it snows, and he stops dripping well below. */
  snowLine: number;
  /** All there is to see. */
  bounds: { left: number; right: number; low: number; high: number };
  /** Places to stand on the way, for the solver. The first is the start. */
  way: readonly { at: P; name: string }[];
  scenery: Scenery;
}

/** Alone it is the first place on the way up, to the last digit: the solver's way begins there. */
export function startOf({ line, way }: Mountain, seat: number | null = null): { x: number; y: number } {
  const [x, y] = way[0]!.at;
  return seat === null ? { x, y } : { x: line.x + (seat % 8) * line.gap, y: STANDING };
}

const grounds = new WeakMap<Mountain, Ground>();
export function groundFor(m: Mountain): Ground {
  if (!grounds.has(m)) grounds.set(m, groundOf(m.pieces));
  return grounds.get(m)!;
}

// ---------- Shapes ----------

export const piece = (stuff: Stuff, look: Look, ...points: P[]): Piece => ({ stuff, look, points });
export const box = (stuff: Stuff, look: Look, x0: number, y0: number, x1: number, y1: number): Piece => piece(stuff, look, [x0, y0], [x1, y0], [x1, y1], [x0, y1]);

/** A round beam from one end to the other. */
export function beam(look: Look, [ax, ay]: P, [bx, by]: P, r: number): Piece {
  const a = Math.atan2(by - ay, bx - ax);
  const end = (x: number, y: number, from: number): P[] => [0, 1, 2, 3, 4].map((i) => [x + Math.cos(from + (i * Math.PI) / 4) * r, y + Math.sin(from + (i * Math.PI) / 4) * r]);
  return piece('wood', look, ...end(bx, by, a - Math.PI / 2), ...end(ax, ay, a + Math.PI / 2));
}

/** A log, seen from its end. */
export const round = (x: number, y: number, r: number): Piece =>
  piece('wood', 'log', ...Array.from({ length: 14 }, (_, i): P => [x + Math.cos((i * Math.PI) / 7) * r, y + Math.sin((i * Math.PI) / 7) * r]));
