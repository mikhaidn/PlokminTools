/** A night train in E minor: brushes for the rails, a bass that never gets off, and vibes at the window. */
import { bars, times, type Score } from '../../src/motion/score.ts';

const REST = '. . . . . . . .';
const [Em, C, Am, B7, G, D] = [
  'E2! . E2 G2 . E2 B2 E2', 'C2! . C2 E2 . C2 G2 C2', 'A2! . A2 C3 . A2 E2 A2', 'B2! . B2 D#3 . B2 F#2 B2', 'G2! . G2 B2 . G2 D2 G2', 'D2! . D2 F#2 . D2 A2 D2',
];
const verse = [Em, Em, C, C, Am, Am, B7, B7];
const lift = [G, D, C, Em, G, D, Am, B7];
const window = bars('. . E4 G4 B4 - A4 G4', 'F#4 - E4 - . . . .', '. . E4 G4 C5 - B4 G4', 'A4 - G4 - . . . .', '. . C4 E4 A4 - G4 E4', 'F#4 - E4 - C4 - . .', '. . D#4 F#4 B4 - A4 F#4', 'G4 - F#4 - D#4 - . .');
const open = bars('B4 - - D5 - - B4 -', 'A4 - - F#4 - - A4 -', 'G4 - - E4 - - G4 -', 'B4 - - - - - . .', 'D5 - - B4 - - D5 -', 'E5 - - D5 - - A4 -', 'C5 - B4 - A4 - G4 -', 'F#4 - - - B4 - - .');

export const TUNE: Score = {
  bpm: 148, bar: 4,
  parts: [
    { voice: 'bass', volume: 0.55, step: 0.5, notes: bars(...verse, ...verse, ...lift, ...verse) },
    { voice: 'vibes', volume: 0.3, pan: 0.2, step: 0.5, notes: bars(times(8, REST), window, open, window) },
    { voice: 'muted', volume: 0.2, pan: -0.3, step: 0.5, notes: bars(
      times(2, '. . E4+G4 . . E4+G4 . .'), times(2, '. . E4+G4 . . C4+G4 . .'), times(2, '. . E4+A4 . . C4+A4 . .'), times(2, '. . D#4+A4 . . F#4+A4 . .'),
      times(2, '. . E4+G4 . . E4+G4 . .'), times(2, '. . E4+G4 . . C4+G4 . .'), times(2, '. . E4+A4 . . C4+A4 . .'), times(2, '. . D#4+A4 . . F#4+A4 . .'),
      '. . D4+G4 . . B3+G4 . .', '. . D4+F#4 . . A3+F#4 . .', '. . E4+G4 . . C4+G4 . .', '. . E4+G4 . . B3+G4 . .', '. . D4+G4 . . B3+G4 . .', '. . D4+F#4 . . A3+F#4 . .', '. . C4+E4 . . A3+E4 . .', '. . D#4+A4 . . F#4+A4 . .',
      times(2, '. . E4+G4 . . E4+G4 . .'), times(2, '. . E4+G4 . . C4+G4 . .'), times(2, '. . E4+A4 . . C4+A4 . .'), times(2, '. . D#4+A4 . . F#4+A4 . .'),
    ) },
    { voice: 'flute', volume: 0.13, pan: 0.35, step: 0.5, notes: bars(times(16, REST), times(8, REST), 'B5 - - - - - G5 -', 'E5 - - - - - - .', 'C6 - - - - - B5 -', 'G5 - - - - - - .', 'A5 - - - - - E5 -', 'C5 - - - - - - .', 'F#5 - - - - - A5 -', 'B5 - - - - . . .') },
    { voice: 'brush', volume: 0.3, pan: 0.1, step: 0.25, notes: times(32, 'x! . x? x x! . x? x x! . x? x x! . x? x?') },
    { voice: 'kick', volume: 0.4, step: 0.5, notes: times(32, 'x . . . x . . x?') },
    { voice: 'rim', volume: 0.14, pan: -0.2, step: 0.5, notes: times(8, '. . x . . . x .', '. . x . . . x .', '. . x . . . x .', '. . x . . x x? x') },
  ],
};
