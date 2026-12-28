/** A walk with the dog before breakfast: whistling, a ukulele, and paws on the path. */
import { bars, bass, strum, times, type Score } from '../../src/motion/score.ts';

const [G, C, D7, EM, AM] = ['B3+D4+G4', 'C4+E4+G4', 'C4+D4+F#4', 'B3+E4+G4', 'C4+E4+A4'];
const REST = '. . . . . . . .';
const comp = (...chords: string[]) => strum('x? . x x? . x? x .', ...chords);
const walk = (...roots: string[]) => bass('R - . R F - . F?', ...roots);
const first = bars('D5 - B4 D5 G5 - - .', 'E5 - C5 E5 G5 - E5 .', 'D5 - B4 G4 A4 - B4 -', 'A4 - - - . . . .', 'D5 - B4 D5 G5 - - .', 'E5 - G5 E5 D5 - B4 .', 'C5 B4 A4 - D5 - F#4 -', 'G4 - - - . . . .');
const second = bars('E5 - - G5 F#5 - E5 -', 'B4 - - - . . . .', 'C5 - - E5 D5 - C5 -', 'A4 - - - . . D5 -', 'E5 - - G5 F#5 - E5 -', 'D5 - B4 - G4 - . .', 'A4 - C5 - E5 - D5 C5', 'D5 - - - F#5 - - .');
const under = [G, C, G, D7, G, C, D7, G];
const over = [EM, EM, AM, D7, EM, G, AM, D7];
const low = walk('G2 D3', 'C3 G2', 'G2 D3', 'D3 A2', 'G2 D3', 'C3 G2', 'D3 A2', 'G2 D3');
const high = walk('E3 B2', 'E3 B2', 'A2 E3', 'D3 A2', 'E3 B2', 'G2 D3', 'A2 E3', 'D3 A2');

export const TUNE: Score = {
  bpm: 112, bar: 4, swing: 0.58, level: 0.8,
  parts: [
    { voice: 'whistle', volume: 0.2, pan: -0.15, step: 0.5, notes: bars(first, times(8, REST), second, first) },
    { voice: 'twang', volume: 0.3, pan: 0.25, step: 0.5, notes: bars(times(8, REST), first, times(8, REST), times(8, REST)) },
    { voice: 'ukulele', volume: 0.3, pan: 0.35, step: 0.5, notes: bars(comp(...under), comp(...under), comp(...over), comp(...under)) },
    { voice: 'bass', volume: 0.45, step: 0.5, notes: bars(low, low, high, low) },
    { voice: 'brush', volume: 0.13, pan: -0.3, step: 0.5, notes: times(32, 'x? . x . x? . x x?') },
    { voice: 'woodblock', volume: 0.1, pan: 0.45, step: 0.5, notes: bars(times(16, REST), times(16, '. . . x? . . x? .')) },
  ],
};
