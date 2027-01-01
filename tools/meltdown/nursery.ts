/** The easy one: wide steps, and a fall is never more than one of them. */
import { beam, piece, type Mountain } from './mountain.ts';

export const NURSERY: Mountain = {
  id: 'nursery',
  name: 'Nursery Slope',
  about: 'Easy. A slip costs you a step.',
  top: { left: 25.2, y: 10.4 },
  line: { x: -4.2, gap: 0.5 },
  chill: [1, 10],
  snowLine: 7,
  bounds: { left: -8, right: 31, low: -1.3, high: 15 },
  pieces: [
    piece('turf', 'land', [-40, -14], [50, -14], [50, -1], [8, -1], [7, 0.02], [0.4, 0], [-4.8, 0], [-5.6, 0.3], [-6.3, 1], [-6.8, 2.4], [-7.1, 4.4], [-40, 4.4]),
    piece('rock', 'land', [-40, -2], [-9.5, 1.6], [-7.02, 3.6], [-7.3, 7], [-7, 10], [-7.4, 14], [-7.8, 60], [-40, 60]),
    // Every step leans back a little, so that nobody rolls off it.
    piece('turf', 'land', [1.5, -14], [50, -14], [50, 0.5], [4.6, 0.62], [1.9, 0.72], [1.6, 0.6], [1.5, 0.4]),
    piece('turf', 'land', [5, -14], [50, -14], [50, 1.5], [8.8, 1.62], [5.4, 1.75], [5.1, 1.6], [5, 1.4]),
    // A dip with a log over it.
    piece('rock', 'land', [11.2, -14], [50, -14], [50, 2.8], [14.4, 2.85], [11.7, 3.05], [11.35, 2.9], [11.2, 2.6]),
    beam('log', [8.9, 2.02], [10.1, 2.02], 0.38),
    piece('rock', 'land', [14.5, 0], [50, 0], [50, 4.5], [18, 4.55], [15, 4.75], [14.65, 4.6], [14.5, 4.3]),
    // A branch to pull on, for whoever likes that better than the wall.
    beam('branch', [18.9, 6.05], [17.5, 6.3], 0.15),
    piece('rock', 'land', [18.3, 2], [50, 2], [50, 6.4], [21.4, 6.45], [18.9, 6.65], [18.5, 6.5], [18.3, 6.2]),
    // A slope up, just flat enough to stand on.
    piece('snow', 'land', [19.8, 5], [50, 5], [50, 8.2], [24.9, 8.25], [24, 8.2], [20.4, 6.65]),
    piece('snow', 'land', [24.9, 5], [50, 5], [50, 10.4], [25.5, 10.4], [25.05, 10.25], [24.9, 9.9]),
    piece('rock', 'land', [29.4, 9], [50, 4], [50, 60], [32, 60], [31, 16], [30.5, 13], [29.9, 11.8]),
  ],
  way: [
    { at: [-2.6, 0.82], name: 'the meadow' },
    { at: [3.2, 1.5], name: 'the first step' },
    { at: [7, 2.5], name: 'the second step' },
    { at: [12.9, 3.8], name: 'over the log' },
    { at: [16.3, 5.5], name: 'the wall' },
    { at: [19.7, 7.4], name: 'the branch' },
    { at: [24.3, 9.1], name: 'the snow' },
    { at: [26.6, 11.2], name: 'the top' },
  ],
  scenery: {
    firs: [[-5, 0.1, 3.2], [0.9, -0.1, 2.6], [4.2, 0.5, 3], [9.9, 1.4, 3.4], [13.7, 2.8, 2.8], [17.2, 4.5, 3.2], [22.6, 7.4, 2.4]],
    flowers: [[-4.4, 1.3, -0.06], [2.1, 4.8, 0.62], [5.6, 8.4, 1.66]],
    needles: [{ at: [17.6, 6.28], to: [18.3, 6.15] }],
    flag: 29,
    seat: 27.4,
  },
};
