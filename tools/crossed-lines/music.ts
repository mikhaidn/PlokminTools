/** What you hear while your call is put through: a small cha-cha on an electric piano. */
import { bars, bass, strum, times, type Score } from '../../src/motion/score.ts';

const REST = '. . . . . . . .';
const [BB, GM, CM, F7, EB, EBM, BF, G7] = ['A3+D4+F4', 'Bb3+D4+F4', 'Bb3+Eb4+G4', 'A3+Eb4+G4', 'G3+Bb3+C4', 'Gb3+Bb3+C4', 'F3+Bb3+D4', 'F3+B3+D4'];
const tune = bars('D5 - . D5 F5 - D5 -', 'Bb4 - - - . . Bb4 C5', 'Eb5 - . Eb5 G5 - Eb5 -', 'C5 - - - . . C5 D5', 'F5 - . F5 A5 - F5 -', 'D5 - - Bb4 - - D5 -', 'Eb5 - C5 - A4 - C5 -', 'Bb4 - . . F4 A4 Bb4 .');
const comp = '. . x . . . x x';
const under = bars(strum(comp, BB, GM, CM, F7, BB, GM), '. . Bb3+Eb4+G4 . . . A3+Eb4+G4 .', strum('x . . . x x x .', BF));
const roots = bass('R - . F - . R .', 'Bb2 F2', 'G2 D3', 'C3 G2', 'F2 C3', 'Bb2 F2', 'G2 D3', 'C3 F2', 'Bb2 F2');

export const TUNE: Score = {
  bpm: 114, bar: 4, level: 0.7,
  parts: [
    { voice: 'electric', volume: 0.42, pan: 0.1, step: 0.5, notes: bars(tune, times(8, REST), tune) },
    { voice: 'vibes', volume: 0.36, pan: -0.15, step: 0.5, notes: bars(times(8, REST), 'G5 - - F5 - - Eb5 -', 'Gb5 - - Eb5 - - C5 -', 'D5 - - F5 - - Bb4 -', 'D5 - - B4 - - G4 -', 'C5 - Eb5 - G5 - Eb5 -', 'D5 - C5 - Bb4 - C5 -', 'A4 - C5 - Eb5 - D5 -', 'C5 - - - . . F4 A4', times(8, REST)) },
    { voice: 'organ', volume: 0.14, pan: -0.35, step: 0.5, notes: bars(under, strum(comp, EB, EBM, BF, G7, CM, CM, F7, F7), under) },
    { voice: 'bass', volume: 0.6, step: 0.5, notes: bars(roots, bass('R - . F - . R .', 'Eb2 Bb2', 'Eb2 Bb2', 'F2 Bb2', 'G2 D3', 'C3 G2', 'C3 G2', 'F2 C3', 'F2 C3'), roots) },
    { voice: 'cowbell', volume: 0.14, pan: 0.3, step: 1, notes: times(24, 'x x? x x?') },
    { voice: 'shaker', volume: 0.1, pan: 0.4, step: 0.5, notes: times(24, 'x . x x? x . x x') },
  ],
};
