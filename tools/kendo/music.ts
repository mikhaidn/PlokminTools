/** An empty hall before a bout: a koto, a breath of shakuhachi, and a drum a long way off. */
import { bars, times, type Score } from '../../src/motion/score.ts';

const REST = '. . . . . . . .';
const ask = bars('D4 - A4 - Bb4 A4 G4 -', 'Eb4 - D4 - - - . .', 'G4 - A4 - D5 - Bb4 A4', 'G4 - Eb4 - D4 - - -');
const answer = bars('A4 - Bb4 - D5 Eb5 D5 -', 'Bb4 - A4 - - - G4 A4', 'Bb4 A4 G4 - Eb4 - G4 -', 'A4 - - - . . . .');

export const TUNE: Score = {
  bpm: 76, bar: 4, level: 0.9,
  parts: [
    { voice: 'koto', volume: 0.7, pan: -0.2, step: 0.5, notes: bars(ask, answer, ask, 'D5 - . Bb4 A4 - G4 -', 'A4 - - - . . . .', 'G4 - A4 - Eb4 - G4 -', 'D4 - - - . . . .') },
    { voice: 'koto', volume: 0.5, pan: 0.25, step: 0.5, notes: bars(
      'D3 . . . . . A3 .', 'D3 . A3 . D4 . . .', 'G3 . . . . . D3 .', 'Eb3 . Bb3 . D3 . A3 .',
      'D3 . . . . . A3 .', 'G3 . . . D3 . . .', 'Eb3 . . . Bb3 . . .', 'A3 . D3 . A3 . D4 .',
      'D3 . . . . . A3 .', 'D3 . A3 . D4 . . .', 'G3 . . . . . D3 .', 'Eb3 . Bb3 . D3 . A3 .',
      'Bb3 . . . . . G3 .', 'A3 . D3 . . . . .', 'Eb3 . . . Bb3 . . .', 'D3 . A3 . D4 . . .',
    ) },
    { voice: 'shakuhachi', volume: 0.13, pan: 0.1, step: 0.5, notes: bars(
      times(4, REST),
      '. . . . D5 - - -', '- - - - - - . .', 'Eb5 - - - D5 - - -', 'A4 - - - - - . .',
      times(3, REST), '. . . . . . A4 Bb4',
      'D5 - - - - - Eb5 -', 'D5 - - - - - . .', 'Bb4 - - - A4 - G4 -', 'A4 - - - - - . .',
    ) },
    { voice: 'taiko', volume: 0.36, step: 0.5, notes: times(4, 'x . . . . . . .', '. . . . . . x? x?', 'x . . . . . . .', '. . . . x? . x .') },
    { voice: 'woodblock', volume: 0.25, pan: 0.45, step: 0.5, notes: times(4, REST, '. . . . x . . .', REST, '. . . . . . . x?') },
  ],
};
