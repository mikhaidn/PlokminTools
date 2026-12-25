/** A sunny afternoon at the club: a bossa on nylon strings, with vibes. */
import { bars, bass, strum, times, type Score } from '../../src/motion/score.ts';

const [F, GM, C, DM, BB, BBM, AM, D] = ['A3+C4+D4', 'Bb3+D4+F4', 'Bb3+D4+E4', 'A3+C4+F4', 'A3+D4+F4', 'G3+Db4+F4', 'G3+C4+E4', 'F#3+C4+E4'];
const first = bars('C5 - - A4 - - C5 -', 'E5 - - C5 - - - -', 'D5 - - Bb4 - - D5 -', 'C5 - - - . . G4 A4', 'C5 - - A4 - - F5 -', 'E5 - D5 C5 - - A4 -');
const roots = ['F2 C3', 'F2 C3', 'G2 D3', 'C2 G2', 'F2 C3', 'D2 A2', 'G2 C3', 'F2 C3'];
const twice = (a: string, b: string, ...chords: string[]) => bars(...chords.map((chord, i) => strum(i % 2 ? b : a, chord)));
const comp = (...chords: string[]) => twice('x - . x - . x .', '. . x - . x . .', ...chords);

export const TUNE: Score = {
  bpm: 132, bar: 4,
  parts: [
    { voice: 'vibes', volume: 0.5, pan: 0.15, step: 0.5, notes: bars(
      first, 'Bb4 - D5 - E5 - D5 -', 'F5 - - - . . . .',
      first, 'D5 - Bb4 - G4 - E4 -', 'F4 - - A4 C5 - - -',
      times(8, '. . . . . . . .'),
      first, 'D5 - Bb4 - G4 - E4 -', 'F4 - - - - - . .',
    ) },
    { voice: 'flute', volume: 0.26, pan: -0.15, step: 0.5, notes: bars(
      times(16, '. . . . . . . .'),
      'D5 - - - F5 - A5 -', 'G5 - - F5 - - Db5 -', 'E5 - - - C5 - E5 -', 'F#5 - - E5 - - D5 -', 'D5 - - - Bb4 - D5 -', 'F5 - - D5 - - - -', 'E5 - - D5 - - Bb4 -', 'G4 - A4 - Bb4 - C5 .',
      times(8, '. . . . . . . .'),
    ) },
    { voice: 'guitar', volume: 0.3, pan: -0.35, step: 0.5, notes: bars(
      times(2, comp(F, F, GM, C, F, DM), 'Bb3+D4+F4 - . Bb3+D4+F4 Bb3+D4+E4 - Bb3+D4+E4 .', strum('. . x - . x . .', F)),
      comp(BB, BBM, AM, D, GM, GM, C, C),
      comp(F, F, GM, C, F, DM), 'Bb3+D4+F4 - . Bb3+D4+F4 Bb3+D4+E4 - Bb3+D4+E4 .', strum('. . x - . x . .', F),
    ) },
    { voice: 'bass', volume: 0.62, step: 0.5, notes: bars(
      times(2, bass('R - - F F - - R', ...roots)),
      bass('R - - F F - - R', 'Bb2 F2', 'Bb2 F2', 'A2 E2', 'D2 A2', 'G2 D3', 'G2 D3', 'C2 G2', 'C2 G2'),
      bass('R - - F F - - R', ...roots),
    ) },
    { voice: 'shaker', volume: 0.1, pan: 0.4, step: 0.5, notes: times(32, 'x x? x? x x? x? x x?') },
    { voice: 'rim', volume: 0.35, pan: 0.3, step: 0.5, notes: times(16, 'x . . x . . x .', '. . x . . x . .') },
  ],
};
