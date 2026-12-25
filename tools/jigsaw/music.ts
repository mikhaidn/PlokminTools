/** A rainy afternoon and a big table: a slow waltz for a soft piano and a music box. */
import { bars, times, type Score } from '../../src/motion/score.ts';

const REST = '. . . . . .';
const D = 'D3 - F#3+A3 - F#3+A3 -';
const FM = 'C#3 - F#3+A3 - F#3+A3 -';
const G = 'G2 - G3+B3 - G3+B3 -';
const BM = 'B2 - F#3+B3 - F#3+B3 -';
const EM = 'E2 - G3+B3 - G3+B3 -';
const A7 = 'A2 - G3+C#4 - G3+C#4 -';
const A = 'A2 - E3+C#4 - E3+C#4 -';
const open = bars('F#5 - - - E5 D5', 'C#5 - - - A4 -', 'B4 - D5 - G5 -', 'F#5 - - - - -');

export const TUNE: Score = {
  bpm: 92, bar: 3, level: 0.7,
  parts: [
    { voice: 'piano', volume: 0.36, pan: 0.1, step: 0.5, notes: bars(
      open, 'F#5 - - - E5 D5', 'E5 - - - B4 -', 'C#5 - E5 - G5 -', 'E5 - - - - -',
      times(8, REST),
      open, 'F#5 - - - E5 D5', 'G5 - E5 - C#5 -', 'D5 - - - - -', '. . . . A4 D5',
    ) },
    { voice: 'musicbox', volume: 0.26, pan: -0.2, step: 0.5, notes: bars(
      times(3, REST), '. . A5 - D6 -', times(3, REST), '. . C#6 - A5 -',
      'G5 - - - F#5 E5', 'E5 - - - C#5 -', 'F#5 - - - E5 C#5', 'D5 - - - - -', 'B4 - D5 - G5 -', 'F#5 - E5 - B4 -', 'C#5 - D5 - E5 -', 'A4 - - - - -',
      times(3, REST), '. . A5 - D6 -', times(2, REST), '. . F#5 - A5 -', 'D6 - - - . .',
    ) },
    { voice: 'piano', volume: 0.24, pan: -0.1, step: 0.5, notes: bars(D, FM, G, D, BM, EM, A7, A7, G, A, FM, BM, G, EM, A7, A7, D, FM, G, D, BM, 'E2 - G3+B3 - A2+G3 -', D, D) },
  ],
};
