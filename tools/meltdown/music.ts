/** Uphill in the snow: a stubborn little march for plucked bass, recorder and bells, with a hammer that is never quite on time. */
import { bars, times, type Score } from '../../src/motion/score.ts';

const REST = '. . . . . . . .';
const [D, GM, A7, BB, F, C] = [
  'D2! . F3+A3? . A2 . F3+A3? .', 'G2! . G3+Bb3? . D2 . G3+Bb3? .', 'A2! . G3+C#4? . E2 . G3+C#4? .',
  'Bb2! . F3+Bb3? . F2 . F3+Bb3? .', 'F2! . F3+A3? . C3 . F3+A3? .', 'C3! . E3+G3? . G2 . E3+G3? .',
];
const climb = bars('D5 - F5 . D5 E5 F5 .', 'G5 - Bb5 . G5 - D5 .', 'E5 - G5 . E5 F5 G5 .', 'A5 - - - F5 - D5 .');
const slip = bars('D5 - F5 . D5 E5 F5 .', 'G5 - Bb5 . A5 G5 F5 .', 'E5 - C#5 . A4 B4 C#5 .', 'D5 - - - - . . .');

export const TUNE: Score = {
  bpm: 116, bar: 4,
  parts: [
    { voice: 'recorder', volume: 0.2, pan: 0.15, step: 0.5, notes: bars(times(2, REST), climb, slip, times(8, REST), climb, slip, times(2, REST)) },
    { voice: 'musicbox', volume: 0.24, pan: -0.25, step: 0.5, notes: bars(
      times(10, REST),
      'F5 - A5 - C6 - A5 -', 'Bb5 - - A5 G5 - - .', 'E5 - G5 - C6 - G5 -', 'A5 - - G5 F5 - - .', 'D5 - F5 - Bb5 - F5 -', 'G5 - - F5 D5 - - .', 'E5 - A5 - C#6 - A5 -', 'E5 - - - A5 - - .',
      times(4, REST), 'A5 . D6 . . . . .', REST, 'G5 . C#6 . . . . .', 'D6 - - - . . . .', 'D6 . A5 . F5 . A5 .', 'D5 - - - . . . .',
    ) },
    { voice: 'pizzicato', volume: 0.6, step: 0.5, notes: bars(D, D, D, GM, A7, D, D, GM, A7, D, F, BB, C, F, BB, GM, A7, A7, D, GM, A7, D, D, GM, A7, D, D, D) },
    { voice: 'tabor', volume: 0.3, pan: -0.1, step: 0.5, notes: times(28, 'x . x? . x . x? x?') },
    { voice: 'jingle', volume: 0.12, pan: 0.35, step: 0.5, notes: times(28, '. . x . . . x .') },
    { voice: 'anvil', volume: 0.1, pan: -0.4, step: 0.5, notes: times(7, REST, '. . . . . . . x', REST, '. . . x . . . .') },
  ],
};
