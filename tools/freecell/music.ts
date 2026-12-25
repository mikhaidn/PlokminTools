/** The Parlor's own piano, playing a rag for nobody in particular, and slowly. */
import { bars, type Score } from '../../src/motion/score.ts';

const left = (root: string, chord: string, fifth: string) => `${root} . ${chord} . ${fifth} . ${chord} .`;
const G = left('G2', 'G3+B3+D4', 'D3');
const E7 = left('E2', 'G#3+B3+D4', 'B2');
const A7 = left('A2', 'G3+C#4+E4', 'E3');
const D7 = left('D3', 'F#3+C4', 'A2');
const C = left('C3', 'G3+C4+E4', 'G2');
const DIM = left('C#3', 'G3+Bb3+E4', 'G2');
const G_D = left('D3', 'G3+B3+D4', 'G2');
const LAST = 'G2 . G3+B3+D4 . G2 . . .';
const tune = bars('. B4 D5 G5 - D5 B4 -', 'D5 - - B4 - - - .', '. B4 D5 G#5 - D5 B4 -', 'E5 - - - . . . .', '. C#5 E5 A5 - E5 C#5 -');

export const TUNE: Score = {
  bpm: 126, bar: 4, swing: 0.54, level: 0.7,
  parts: [
    { voice: 'piano', volume: 0.42, pan: 0.12, step: 0.5, notes: bars(
      tune, 'D5 - F#5 A5 - F#5 - D5', 'B4 - D5 G5 - D5 B4 -', 'A4 - - C5 - - F#4 .',
      tune, 'C5 - A4 F#4 - A4 C5 -', 'B4 - D5 G4 - - - -', 'G4 . . . . . . .',
      'E5 - G5 E5 - C5 - E5', 'E5 - G5 E5 - C#5 - Bb4', 'D5 - G5 D5 - B4 - D5', 'E5 - - G#4 - - B4 -', 'C#5 - E5 G5 - E5 C#5 -', 'C5 - A4 C5 - F#4 A4 -', 'G4 - - B4 - - D5 -', 'G5 - - - D5 - . .',
    ) },
    { voice: 'piano', volume: 0.28, pan: -0.12, step: 0.5, notes: bars(G, G, E7, E7, A7, D7, G, D7, G, G, E7, E7, A7, D7, G, LAST, C, DIM, G_D, E7, A7, D7, G, LAST) },
  ],
};
