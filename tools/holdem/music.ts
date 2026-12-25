/** After midnight, at the back: three people playing a slow blues in a minor key, with brushes. */
import { bars, strum, times, type Score } from '../../src/motion/score.ts';

const REST = '. . . . . . . .';
const [CM, FM, AB, G7] = ['Eb3+G3+Bb3', 'Ab3+C4+Eb4', 'Gb3+C4+Eb4', 'F3+B3+D4'];
const twelve = [CM, CM, CM, CM, FM, FM, CM, CM, AB, G7, CM, G7] as const;
const ask = '. . G4 - C5 - Eb5 -';

export const TUNE: Score = {
  bpm: 100, bar: 4, swing: 0.64, level: 0.75,
  parts: [
    { voice: 'vibes', volume: 0.44, pan: 0.2, step: 0.5, notes: bars(
      ask, 'D5 C5 - - . . . .', ask, 'F5 Eb5 - C5 - - . .', '. . Ab4 - C5 - Eb5 -', 'D5 C5 - - . . . .', ask, 'G5 - - F5 Eb5 - C5 -',
      'Eb5 - - C5 - - Ab4 -', 'B4 - - D5 - F5 - D5', 'C5 - - - . . . .', times(13, REST),
    ) },
    { voice: 'piano', volume: 0.36, pan: -0.1, step: 0.5, notes: bars(
      times(12, REST),
      'C5 - Bb4 G4 - - . .', '. . . . F4 G4 Bb4 -', 'C5 - Eb5 C5 - - . .', '. . Gb5 F5 Eb5 C5 Bb4 -', 'Ab4 - C5 Eb5 - - . .', '. . F5 Eb5 C5 Ab4 - -', 'G4 - Bb4 C5 - - . .', '. . Eb5 - D5 - C5 -',
      'C5 - - - Gb5 - Eb5 -', 'D5 - F5 - D5 - B4 -', 'Eb5 - C5 - G4 - - -', REST,
    ) },
    { voice: 'electric', volume: 0.17, pan: -0.3, step: 0.5, notes: times(2, strum('x - . x - - . .', ...twelve)) },
    { voice: 'bass', volume: 0.62, step: 1, notes: times(2, 'C2 Eb2 G2 Bb2', 'C3 Bb2 G2 Eb2', 'C2 Eb2 F2 G2', 'C3 Bb2 G2 E2', 'F2 Ab2 C3 D3', 'Eb3 C3 Ab2 F2', 'C2 Eb2 G2 Bb2', 'C3 Bb2 G2 Bb2', 'Ab2 C3 Eb3 C3', 'G2 B2 D3 B2', 'C3 G2 Eb2 C2', 'G2 F2 Eb2 D2') },
    { voice: 'ride', volume: 0.3, pan: 0.35, step: 0.5, notes: times(24, 'x . x x? x . x x?') },
    { voice: 'brush', volume: 0.1, pan: 0.05, step: 0.5, notes: times(24, 'x? . x . x? . x .') },
  ],
};
