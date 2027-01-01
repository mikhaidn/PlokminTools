/** The one in between: logs, planks and trees, with a shelf under most of it. */
import { beam, box, piece, round, type Mountain } from './mountain.ts';

export const TIMBER: Mountain = {
  id: 'timber',
  name: 'Timber Hill',
  about: 'Medium. Mostly something to land on.',
  top: { left: 9.4, y: 18 },
  line: { x: -4.2, gap: 0.5 },
  chill: [4, 15],
  snowLine: 11,
  bounds: { left: -9, right: 19, low: -1.3, high: 22 },
  pieces: [
    piece('turf', 'land', [-40, -14], [50, -14], [50, 0], [-4.8, 0], [-5.6, 0.3], [-6.3, 1], [-6.8, 2.4], [-7.1, 4.4], [-40, 4.4]),
    piece('rock', 'land', [-40, -2], [-9.5, 1.6], [-7.02, 3.6], [-7.3, 7], [-7, 10.5], [-40, 10.5]),
    // A pile of logs.
    round(1, 0.44, 0.46),
    round(1.92, 0.44, 0.46),
    round(2.84, 0.44, 0.46),
    round(1.46, 1.23, 0.46),
    round(2.38, 1.23, 0.46),
    piece('turf', 'land', [5.2, -1], [50, -1], [50, 1.7], [9.2, 1.75], [5.7, 1.95], [5.35, 1.8], [5.2, 1.5]),
    piece('rock', 'land', [9, 0], [50, 0], [50, 3.6], [13.6, 3.65], [9.5, 3.9], [9.15, 3.7], [9, 3.4]),
    // A branch of the big fir, and a ledge up to the wide shelf on the right.
    beam('branch', [10.5, 5.6], [9, 5.85], 0.17),
    piece('rock', 'land', [13.5, 4.5], [13.5, 5.62], [12.7, 5.55], [12.35, 5.45], [12.25, 5.25], [12.6, 4.95]),
    piece('rock', 'land', [13.4, 2], [50, 2], [50, 7.5], [17, 7.55], [14, 7.75], [13.6, 7.6], [13.4, 7.2]),
    // Planks back to the left.
    box('wood', 'chair', 10.3, 8.75, 12.7, 9),
    box('wood', 'chair', 6.3, 9.55, 8.9, 9.8),
    // A shelf under them, so that it isn't all lost.
    piece('rock', 'land', [5.1, 6], [6.1, 5.3], [8.1, 5.6], [8.7, 6.35], [8.55, 6.6], [6.9, 6.55], [5.2, 6.65], [4.95, 6.4]),
    piece('snow', 'land', [-40, 8.8], [-5, 8.6], [0, 9.1], [3.9, 9.9], [4.6, 10.4], [4.55, 10.65], [4.2, 10.7], [-40, 10.5]),
    // A cabin.
    box('wood', 'hut', -2.6, 10.4, 1.2, 12.1),
    piece('snow', 'roof', [-3, 12], [1.6, 12], [1.6, 12.15], [-0.7, 13.1], [-3, 12.15]),
    box('rock', 'hut', -2.3, 12.1, -1.75, 13.5),
    piece('rock', 'land', [-40, 9], [-7.1, 9], [-6.8, 14], [-7.3, 18], [-7.6, 60], [-40, 60]),
    // And over its roof to the top.
    box('wood', 'chair', 2.5, 14.1, 4.7, 14.35),
    piece('snow', 'land', [5.9, 15.2], [7.2, 14.3], [9.8, 14.5], [9.8, 15.9], [6.5, 15.85], [6, 15.7]),
    piece('snow', 'land', [8.9, 14.6], [13, 12.4], [50, 9], [50, 18], [9.3, 18], [9, 17.85], [8.85, 17.5]),
    piece('rock', 'land', [14.6, 13.5], [15.1, 11], [50, 7], [50, 60], [18, 60], [17, 24], [16.3, 21], [15.4, 19.5]),
  ],
  way: [
    { at: [-2.6, 0.82], name: 'the meadow' },
    { at: [4.3, 0.82], name: 'over the logs' },
    { at: [7.3, 2.7], name: 'the bank' },
    { at: [11, 4.6], name: 'under the fir' },
    { at: [15, 8.5], name: 'the right shelf' },
    { at: [11.5, 9.8], name: 'the first plank' },
    { at: [7.5, 10.6], name: 'the second plank' },
    { at: [2.8, 11.5], name: 'the clearing' },
    { at: [3.6, 15.15], name: 'above the cabin' },
    { at: [7.4, 16.7], name: 'the last step' },
    { at: [10.5, 18.8], name: 'the top' },
  ],
  scenery: {
    firs: [[-5, 0.1, 3.4], [-3.4, -0.1, 2.4], [4.3, -0.1, 3.2], [8.2, 1.7, 2.6], [15.9, 7.5, 3.4], [-4.6, 10.4, 2.6], [3.4, 10.6, 1.9]],
    trunks: [[10.6, 3.7, 6.5]],
    flowers: [[-4.4, 0.4, -0.02], [3.4, 5, -0.02], [5.8, 8.8, 1.84]],
    needles: [{ at: [9.2, 5.84], to: [10.3, 5.66] }],
    ropes: [[[10.6, 9], [10.6, 14]], [[12.4, 9], [12.4, 13]], [[6.6, 9.8], [6.6, 15]], [[8.6, 9.8], [8.6, 14.6]]],
    // A lookout.
    mast: { x: 3.6, from: 10.65, y: 14.1 },
    station: { x: -2.6, y: 10.68, smoke: [-2.02, 13.5] },
    icicles: [[6.1, 15.06], [7.15, 14.33]],
    flag: 13.6,
    seat: 11.7,
  },
};
