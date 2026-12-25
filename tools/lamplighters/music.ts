/** A slow waltz for an empty street: a music box, somebody whistling back, and a guitar under a window. */
import { bars, strum, type Score } from '../../src/motion/score.ts';

const [F, GM, C7, DM, BB, A7] = ['A3+C4+F4', 'Bb3+D4+G4', 'Bb3+C4+E4', 'A3+D4+F4', 'Bb3+D4+F4', 'G3+C#4+E4'];
const REST = '. . . . . .';
const rests = (n: number) => bars(...Array.from({ length: n }, () => REST));
const open = bars('C5 - - - A4 C5', 'F5 - - - E5 D5', 'D5 - - - Bb4 D5', 'G5 - - - F5 E5', 'A5 - - F5 C5 -', 'D5 - F5 - A4 -');
const ask = bars(open, 'Bb4 - D5 - G4 -', 'C5 - - - - .');
const answer = bars(open, 'Bb4 - G4 - E4 -', 'F4 - - - - .');
const middle = bars('D5 - - F5 Bb5 -', 'A5 - - F5 C5 -', 'Bb4 - D5 - G5 -', 'F5 - - - - .', 'D5 - - F5 Bb5 -', 'A5 - G5 - E5 -', 'F5 - E5 - D5 -', 'C5 - D5 - E5 -');
const home = [F, F, GM, C7, F, DM, GM, C7];

export const TUNE: Score = {
  bpm: 126, bar: 3, level: 0.8,
  parts: [
    { voice: 'musicbox', volume: 0.4, pan: 0.2, step: 0.5, notes: bars(ask, answer, rests(8), answer) },
    { voice: 'whistle', volume: 0.2, pan: -0.2, step: 0.5, notes: bars(rests(16), middle, rests(8)) },
    { voice: 'guitar', volume: 0.3, pan: -0.3, step: 1, notes: strum('. x x?', ...home, ...home.slice(0, 7), F, BB, F, GM, DM, BB, A7, DM, C7, ...home.slice(0, 7), F) },
    { voice: 'pizzicato', volume: 0.6, step: 1, notes: bars('F2 . .', 'C3 . .', 'G2 . .', 'C3 . .', 'F2 . .', 'D3 . .', 'G2 . .', 'C3 . C3?', 'F2 . .', 'C3 . .', 'G2 . .', 'C3 . .', 'F2 . .', 'D3 . .', 'C3 . .', 'F2 . F2?', 'Bb2 . .', 'A2 . .', 'G2 . .', 'D3 . .', 'Bb2 . .', 'A2 . .', 'D3 . .', 'C3 . C3?', 'F2 . .', 'C3 . .', 'G2 . .', 'C3 . .', 'F2 . .', 'D3 . .', 'C3 . .', 'F2 . .') },
    { voice: 'brush', volume: 0.08, pan: 0.1, step: 1, notes: Array.from({ length: 32 }, () => '. x? x').join(' | ') },
  ],
};
