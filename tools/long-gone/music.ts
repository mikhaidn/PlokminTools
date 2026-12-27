/** An evening at the ballpark: a lazy banjo waltz that walks round the bases, with handclaps. */
import { bars, bass, strum, times, type Score } from '../../src/motion/score.ts';

const [F, BB, C7, DM, G7] = ['A3+C4+F4', 'Bb3+D4+F4', 'Bb3+C4+E4', 'A3+D4+F4', 'B3+D4+F4'];
const REST = '. . . . . .';
const comp = (...chords: string[]) => strum('. . x . x? .', ...chords);
const walk = (...roots: string[]) => bass('R - F - F? -', ...roots);
const first = bars('C5 - A4 C5 F5 -', 'D5 - C5 A4 F4 -', 'G4 - A4 Bb4 D5 -', 'C5 - - - . .', 'C5 - A4 C5 F5 -', 'G5 - F5 D5 Bb4 -', 'C5 - E4 G4 Bb4 A4', 'F4 - - - . .');
const second = bars('A4 - D5 - F5 -', 'E5 - D5 - A4 -', 'B4 - D5 - F5 -', 'E5 - C5 - . .', 'A4 - C5 - F5 -', 'D5 - Bb4 - G4 -', 'E4 G4 Bb4 C5 E5 G5', 'F5 - - - . .');
const under = [F, F, BB, F, F, BB, C7, F];
const over = [DM, DM, G7, C7, F, BB, C7, F];
const low = walk('F2 C3', 'F2 C3', 'Bb2 F2', 'F2 C3', 'F2 C3', 'Bb2 F2', 'C3 G2', 'F2 C3');
const high = walk('D3 A2', 'D3 A2', 'G2 D3', 'C3 G2', 'F2 C3', 'Bb2 F2', 'C3 G2', 'F2 C3');

export const TUNE: Score = {
  bpm: 140, bar: 3, swing: 0.6, level: 0.85,
  parts: [
    { voice: 'twang', volume: 0.42, pan: -0.15, step: 0.5, notes: bars(first, first, times(8, REST), first) },
    { voice: 'whistle', volume: 0.17, pan: 0.25, step: 0.5, notes: bars(times(8, REST), times(8, REST), second, first) },
    { voice: 'ukulele', volume: 0.3, pan: 0.35, step: 0.5, notes: bars(comp(...under), comp(...under), comp(...over), comp(...under)) },
    { voice: 'bass', volume: 0.5, step: 0.5, notes: bars(low, low, high, low) },
    { voice: 'brush', volume: 0.14, pan: -0.3, step: 0.5, notes: times(32, '. . x . x? .') },
    { voice: 'woodblock', volume: 0.12, pan: 0.45, step: 0.5, notes: bars(times(16, REST), times(16, 'x? . . . . x?')) },
  ],
};
