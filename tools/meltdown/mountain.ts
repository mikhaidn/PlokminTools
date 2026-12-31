/**
 * The mountain, from the meadow to the top. Everything that can be touched is a shape in here, so what you
 * see is what the hammer gets. y is metres above the meadow.
 */
import { groundOf, type P, type Shape, type Stuff } from './ground.ts';

/** What a shape is drawn as. Rock and snow by height, if nothing is said. */
export type Look = 'land' | 'log' | 'chair' | 'hut' | 'roof' | 'ice' | 'mast' | 'basket' | 'branch';
export interface Piece extends Shape {
  look: Look;
}

const piece = (stuff: Stuff, look: Look, ...points: P[]): Piece => ({ stuff, look, points });

/** A round beam from one end to the other. */
function beam(look: Look, [ax, ay]: P, [bx, by]: P, r: number): Piece {
  const a = Math.atan2(by - ay, bx - ax);
  const end = (x: number, y: number, from: number): P[] => [0, 1, 2, 3, 4].map((i) => [x + Math.cos(from + (i * Math.PI) / 4) * r, y + Math.sin(from + (i * Math.PI) / 4) * r]);
  return piece('wood', look, ...end(bx, by, a - Math.PI / 2), ...end(ax, ay, a + Math.PI / 2));
}

const box = (stuff: Stuff, look: Look, x0: number, y0: number, x1: number, y1: number): Piece => piece(stuff, look, [x0, y0], [x1, y0], [x1, y1], [x0, y1]);

/** The seat of a chair on the lift, by the middle of its top. */
const chair = (x: number, y: number): Piece => box('wood', 'chair', x - 0.75, y - 0.2, x + 0.75, y);

export const START: P = [-2.6, 0.82];
/** Get here and stand still. */
export const SUMMIT = { left: 9.6, y: 28 };
/** Above this it is cold enough for him. */
export const SNOW_LINE = 14;
/** The cable of the lift: chairs hang from it, on its way from the wall to the weather station. */
export const CABLE: readonly [P, P] = [[13, 12.35], [-0.9, 18.35]];
/** What the weather station has in the air: a mast, and a balloon with a basket. */
export const MAST = { x: -1.6, y: 23.3 };
export const BALLOON: P = [3.5, 24.6];
export const CHAIRS: readonly P[] = [[8.7, 12.1], [5.7, 13.4]];

export const PIECES: readonly Piece[] = [
  // A boulder, stuck in the meadow.
  piece('rock', 'land', [3.9, -0.5], [6.4, -0.5], [6.1, 0.55], [5.5, 1.05], [4.6, 1], [4.1, 0.55]),
  // The meadow, and the crag to the left of it.
  piece('turf', 'land', [-40, -6], [40, -6], [40, 0], [2.4, 0], [1.2, -0.12], [-0.6, -0.1], [-1.6, 0], [-4.6, 0], [-5.4, 0.25], [-6.2, 0.9], [-6.8, 2.2], [-7.1, 4.4], [-40, 4.4]),
  piece('rock', 'land', [-40, -2], [-9.5, 1.6], [-7.02, 3.6], [-7.3, 7], [-7, 10], [-7.3, 13.6], [-40, 13.6]),
  // The way up on the right.
  beam('log', [0.5, 0.3], [2.1, 0.36], 0.42),
  piece('turf', 'land', [7.5, -1], [40, -1], [40, 2.3], [10, 2.3], [8.6, 2.15], [7.7, 2.1], [7.45, 1.8]),
  piece('rock', 'land', [10.1, 1.4], [40, -9], [40, 4.5], [13, 4.5], [11.4, 4.4], [10.3, 4.35], [10, 4.1]),
  piece('rock', 'land', [13, 4], [40, 4], [40, 25], [13.3, 25], [12.8, 20], [13.2, 16], [12.7, 13], [13.1, 9.4], [12.8, 8]),
  piece('rock', 'land', [13.1, 5.6], [13.1, 6.72], [12.4, 6.65], [11.8, 6.55], [11.65, 6.35], [12.1, 6]),
  beam('branch', [13.4, 8.6], [11.4, 9.15], 0.15),
  piece('rock', 'land', [13.1, 10.7], [13.1, 11.76], [12.2, 11.7], [11.6, 11.65], [11.5, 11.4], [12.2, 10.9]),
  // The lift.
  ...CHAIRS.map(([x, y]) => chair(x, y)),
  // The shoulder: the first snow, and the last place that is easy to stand on.
  piece('snow', 'land', [-40, 13], [-6, 12.6], [-2, 13.2], [2.4, 14], [3.4, 14.7], [3.5, 14.95], [3.2, 15.05], [1, 15], [-40, 15]),
  // The weather station.
  box('wood', 'hut', -3.2, 14.8, 0.6, 16.9),
  piece('snow', 'roof', [-3.6, 16.8], [1, 16.8], [1, 17], [-1.3, 18.3], [-3.6, 17]),
  box('rock', 'hut', -2.75, 17, -2.2, 18.7),
  // Along the crag again.
  piece('rock', 'land', [-40, 14], [-7.3, 14], [-6.9, 17], [-7.3, 20], [-7, 24], [-7.6, 60], [-40, 60]),
  piece('snow', 'land', [-40, 19.2], [-6.4, 19.4], [-5.1, 20.2], [-5, 20.45], [-5.3, 20.6], [-40, 20.6]),
  piece('ice', 'ice', [-40, 22.2], [-6.3, 22.3], [-5.6, 22.7], [-5.5, 22.9], [-5.8, 23], [-40, 23.1]),
  // The mast of the weather station, and its balloon.
  box('wood', 'mast', -2.9, 23.3, -0.3, 23.6),
  box('wood', 'basket', 2.4, 24.3, 4.6, 24.6),
  // The top.
  piece('ice', 'ice', [7.2, 25], [9.8, 25], [9.8, 26.9], [9.2, 26.8], [7.6, 25.7]),
  piece('snow', 'land', [6.9, 24.9], [8.4, 24.7], [8.4, 25.3], [7.7, 25.75], [7.1, 25.7], [6.75, 25.4]),
  piece('snow', 'land', [8, 24.8], [12, 23], [40, 22], [40, 28], [9.8, 28], [9.35, 27.85], [9.3, 27.1], [9.3, 25.3]),
  // Where the picture ends.
  piece('rock', 'land', [15.2, 26.5], [40, 20], [40, 60], [18, 60], [17, 34], [16.6, 31], [15.7, 29.6]),
];

export const GROUND = groundOf(PIECES);

/** Places to stand on the way, for the solver and for telling how far he is. */
export const WAY: readonly { at: P; name: string }[] = [
  { at: START, name: 'the meadow' },
  { at: [3.1, 0.8], name: 'past the log' },
  { at: [8.7, 3], name: 'the first step' },
  { at: [11, 5.2], name: 'the second step' },
  { at: [12.2, 7.4], name: 'the nose' },
  { at: [12.2, 12.5], name: 'above the branch' },
  { at: [8.7, 12.9], name: 'the first chair' },
  { at: [5.7, 14.2], name: 'the second chair' },
  { at: [2.4, 15.8], name: 'the shoulder' },
  { at: [-5, 15.8], name: 'behind the weather station' },
  { at: [-5.7, 21.4], name: 'the shelf' },
  { at: [-6.2, 23.85], name: 'the icy shelf' },
  { at: [-1.6, 24.4], name: 'the mast' },
  { at: [3.5, 25.4], name: 'the balloon' },
  { at: [11, 28.8], name: 'the top' },
];
