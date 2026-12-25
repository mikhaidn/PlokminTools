/** Nothing is biting yet, and nobody minds: a guitar on the pier, and somebody whistling through a flute. */
import { bars, times, type Score } from '../../src/motion/score.ts';

const G = 'G2 D3 G3 B3 D4 B3 G3 D3';
const D_F = 'F#2 D3 A3 D4 F#4 D4 A3 D3';
const EM = 'E2 B2 G3 B3 D4 B3 G3 B2';
const CMAJ = 'C3 G3 B3 E4 G4 E4 B3 G3';
const BM = 'B2 F#3 A3 D4 F#4 D4 A3 F#3';
const C = 'C3 G3 C4 E4 G4 E4 C4 G3';
const D_SUS = 'D3 A3 D4 G4 D3 A3 D4 F#4';
const G_B = 'B2 G3 B3 D4 G4 D4 B3 G3';
const AM = 'A2 E3 G3 C4 E4 C4 G3 E3';
const D = 'D3 A3 D4 F#4 A4 F#4 D4 A3';

export const TUNE: Score = {
  bpm: 78, bar: 4, level: 0.75,
  parts: [
    { voice: 'guitar', volume: 0.5, pan: -0.15, step: 0.5, notes: bars(G, D_F, EM, CMAJ, G, BM, C, D_SUS, C, G_B, AM, D, C, G_B, 'A2 E3 G3 C4 D3 A3 C4 F#4', G, G, D_F, EM, 'C3 G3 B3 E4 D3 A3 D4 F#4') },
    { voice: 'flute', volume: 0.2, pan: 0.15, step: 0.5, notes: bars(
      'D5 - - - - - B4 D5', 'A4 - - - - - - .', 'G4 - - - B4 - D5 -', 'E5 - - - D5 - - .', 'D5 - - - - - G5 -', 'F#5 - - - D5 - - -', 'E5 - - - D5 - C5 -', 'D5 - - - - - . .',
      'E5 - - - - - G5 -', 'D5 - - - B4 - - .', 'C5 - - - E5 - - -', 'D5 - A4 - - - - .', 'E5 - - - G5 - E5 -', 'D5 - - - B4 - G4 -', 'A4 - - - F#4 - A4 -', 'G4 - - - - - - .',
      times(4, '. . . . . . . .'),
    ) },
    { voice: 'pad', volume: 0.16, pan: 0.1, step: 2, notes: bars('G3+D4 -', 'F#3+D4 -', 'G3+B3 -', 'G3+E4 -', 'G3+D4 -', 'F#3+D4 -', 'G3+E4 -', 'G3+D4 F#3+D4', 'G3+E4 -', 'G3+D4 -', 'G3+C4 -', 'F#3+A3 -', 'G3+E4 -', 'G3+D4 -', 'G3+C4 F#3+C4', 'G3+D4 -', 'G3+D4 -', 'F#3+D4 -', 'G3+B3 -', 'G3+E4 F#3+D4') },
  ],
};
