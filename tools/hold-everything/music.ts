/** What the radio on the windowsill plays: a bossa nova that isn't worried about anything. Somebody should be. */
import { bars, strum, times, type Score } from '../../src/motion/score.ts';

const REST = '. . . . . . . .';
const [FM, D7, GM, C7, AM, BB, E0] = ['A3+C4+E4', 'F#3+C4+E4', 'F3+Bb3+D4', 'E3+Bb3+D4', 'G3+C4+E4', 'A3+D4+F4', 'G3+Bb3+C#4'];
const comp = 'x . x? . . x . x?';
const verse = bars('C5 - - A4 . G4 A4 .', 'C5 - - - . . A4 .', 'Bb4 - - G4 . F4 G4 .', 'Bb4 - - - . . . .', 'C5 - - A4 . G4 A4 .', 'D5 - C5 - A4 - . .', 'Bb4 - A4 - G4 - E4 -', 'F4 - - - . . . .');
const bridge = bars('D5 - - F5 . E5 D5 .', 'C#5 - - - . . . .', 'C5 - - E5 . D5 C5 .', 'A4 - - - . . . .', 'D5 - - F5 . E5 D5 .', 'C#5 - E5 - G5 - . .', 'F5 - D5 - Bb4 - G4 -', 'E4 - G4 - Bb4 - C5 -');
const A = [FM, D7, GM, C7, FM, D7, GM, FM] as const;
const B = [BB, E0, AM, D7, BB, E0, GM, C7] as const;
const bass = bars('F2 . . C3 C3? . . .', 'D2 . . A2 A2? . . .', 'G2 . . D3 D3? . . .', 'C2 . . G2 G2? . . .', 'F2 . . C3 C3? . . .', 'D2 . . A2 A2? . . .', 'G2 . . D3 C3? . . .', 'F2 . . C3 F2? . . .');
const bassB = bars('Bb2 . . F2 F2? . . .', 'E2 . . Bb2 Bb2? . . .', 'A2 . . E2 E2? . . .', 'D2 . . A2 A2? . . .', 'Bb2 . . F2 F2? . . .', 'E2 . . Bb2 Bb2? . . .', 'G2 . . D3 D3? . . .', 'C2 . . G2 C3? . . .');

export const TUNE: Score = {
  bpm: 126, bar: 4, level: 0.6,
  parts: [
    { voice: 'vibes', volume: 0.34, pan: 0.2, step: 0.5, notes: bars(verse, times(8, REST), bridge, verse) },
    { voice: 'organ', volume: 0.16, pan: -0.25, step: 0.5, notes: bars(times(8, REST), verse, times(8, REST), times(8, REST)) },
    { voice: 'electric', volume: 0.26, pan: -0.1, step: 0.5, notes: bars(strum(comp, ...A), strum(comp, ...A), strum(comp, ...B), strum(comp, ...A)) },
    { voice: 'bass', volume: 0.5, step: 0.5, notes: bars(bass, bass, bassB, bass) },
    { voice: 'templeblock', volume: 0.12, pan: 0.35, step: 0.5, notes: times(16, 'x . . x . . x .', '. . x . x . . .') },
    { voice: 'brush', volume: 0.16, pan: -0.3, step: 0.5, notes: times(32, 'x? x x? x x? x x? x') },
  ],
};
