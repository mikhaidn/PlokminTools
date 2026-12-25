/** League night, some time in the fifties: a twelve-bar shuffle for the organ, then for the guitar. */
import { bars, strum, times, type Score } from '../../src/motion/score.ts';

const [C, F, G] = ['G3+Bb3+E4', 'A3+C4+Eb4', 'B3+D4+F4'];
const twelve = [C, C, C, C, F, F, C, C, G, F, C, G] as const;
const REST = '. . . . . . . .';
const [c, c2, f, f2] = ['C2 E2 G2 A2', 'C3 A2 G2 E2', 'F2 A2 C3 D3', 'Eb3 D3 C3 A2'];

export const TUNE: Score = {
  bpm: 126, bar: 4, swing: 0.65,
  parts: [
    { voice: 'organ', volume: 0.34, pan: 0.15, step: 0.5, notes: bars(
      'G4 - A4 - C5 - - A4', 'G4 - - - . . E4 G4', 'G4 - A4 - C5 - - D5', 'E5 - C5 - Bb4 - - .',
      'A4 - C5 - D5 - - C5', 'A4 - - - . . A4 C5', 'G4 - A4 - C5 - - A4', 'G4 - E4 - C4 - - .',
      'D5 - - D5 B4 - D5 .', 'C5 - - C5 A4 - C5 .', 'G4 - E4 G4 C5 - - -', '. . . . G4 - B4 D5',
      times(12, REST),
    ) },
    { voice: 'organ', volume: 0.16, pan: 0.15, step: 0.5, notes: bars(times(12, REST), strum('. . . x . . x .', ...twelve)) },
    { voice: 'twang', volume: 0.3, pan: -0.25, step: 0.5, notes: bars(strum('. . x . . . x .', ...twelve), times(12, REST)) },
    { voice: 'twang', volume: 0.55, pan: -0.25, step: 0.5, notes: bars(
      times(12, REST),
      'C5 . Bb4 G4 . C5 . Eb5', 'E5 - C5 - . . . .', 'C5 . Bb4 G4 . C5 . Eb5', 'E5 - G5 - E5 C5 Bb4 -',
      'A4 . C5 D5 . F5 . Eb5', 'D5 - C5 - A4 - - .', 'C5 . Bb4 G4 . C5 . Eb5', 'E5 - C5 - . . G4 A4',
      'B4 - D5 - F5 - D5 B4', 'A4 - C5 - Eb5 - C5 A4', 'G4 - C5 - E5 - C5 -', 'D5 - B4 - G4 - . .',
    ) },
    { voice: 'bass', volume: 0.5, step: 1, notes: times(2, c, c2, c, 'C3 Bb2 G2 E2', f, f2, c, c2, 'G2 B2 D3 B2', 'F2 A2 C3 A2', c, 'G2 F2 E2 D2') },
    { voice: 'ride', volume: 0.3, pan: 0.35, step: 0.5, notes: times(24, 'x . x x? x . x x?') },
    { voice: 'brush', volume: 0.13, pan: -0.1, step: 0.5, notes: bars(times(11, '. . x . . . x .'), '. . x . . x x x?', times(11, '. . x . . . x .'), '. . x . x? x x x') },
    { voice: 'kick', volume: 0.3, step: 0.5, notes: bars(times(12, 'x . . . x . . .'), times(12, 'x . . . x . . x?')) },
  ],
};
