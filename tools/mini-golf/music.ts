/** A marimba going round like the windmill, with a ukulele and a tick-tock. */
import { bars, bass, strum, times, type Score } from '../../src/motion/score.ts';

const [C, A7, D7, G7, F, E7] = ['C4+E4+G4', 'C#4+E4+G4', 'C4+D4+F#4', 'B3+D4+F4', 'C4+F4+A4', 'B3+D4+G#4'];
const REST = '. . . . . . . .';
const tune = bars('E5 - G5 . . E5 . C5', 'C#5 - E5 . . A4 . .', 'D5 - F#5 . . D5 . A4', 'B4 - D5 . . G4 . .', 'E5 - G5 . . E5 . C5', 'C#5 D5 E5 . G5 . E5 .', 'F#5 . D5 . F5 . B4 .', 'C5 . . . . . . .');
const uke = '. . x . . . x x?';
const around = bars(strum(uke, C, A7, D7, G7, C, A7), '. . C4+D4+F#4 . . . B3+D4+F4 .', strum(uke, C));
const roots = bass('R . . . F . . .', 'C3 G2', 'A2 E3', 'D3 A2', 'G2 D3', 'C3 G2', 'A2 E3', 'D3 G2', 'C3 G2');

export const TUNE: Score = {
  bpm: 116, bar: 4, level: 0.85,
  parts: [
    { voice: 'marimba', volume: 0.55, pan: -0.1, step: 0.5, notes: bars(
      tune,
      'A5 . F5 . C5 . F5 .', 'G5 . E5 . C5 . . .', 'F5 . D5 . B4 . D5 .', 'E5 . . G5 . . . .', 'A5 . F5 . C5 . F5 .', 'G#5 . E5 . B4 . E5 .', 'A5 . E5 . F#5 . D5 .', 'G5 . . . . G5 F5 D5',
      tune,
    ) },
    // The second time round somebody hums along, a third or so below.
    { voice: 'whistle', volume: 0.13, pan: 0.2, step: 0.5, notes: bars(times(16, REST), 'C5 - E5 - . C5 - -', 'A4 - C#5 - - - . .', 'A4 - D5 - . A4 - -', 'G4 - B4 - - - . .', 'C5 - E5 - . C5 - -', 'A4 - C#5 - E5 - C#5 .', 'D5 - A4 - D5 - G4 .', 'E4 - - - . . . .') },
    { voice: 'ukulele', volume: 0.3, pan: 0.35, step: 0.5, notes: bars(around, strum(uke, F, C, G7, C, F, E7), '. . C4+E4+A4 . . . C4+D4+F#4 .', strum(uke, G7), around) },
    { voice: 'pizzicato', volume: 0.6, step: 0.5, notes: bars(roots, bass('R . . . F . . .', 'F2 C3', 'C3 G2', 'G2 D3', 'C3 G2', 'F2 C3', 'E2 B2', 'A2 D3', 'G2 G2'), roots) },
    { voice: 'templeblock', volume: 0.25, pan: -0.4, step: 0.5, notes: times(24, 'x . . . x . . .') },
    { voice: 'woodblock', volume: 0.25, pan: -0.4, step: 0.5, notes: times(24, '. . x . . . x .') },
  ],
};
