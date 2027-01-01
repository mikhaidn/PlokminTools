/** A cartoon on its tiptoes: a walking bass, brushes, and a vibraphone that is up to something. */
import { bars, strum, times, type Score } from '../../src/motion/score.ts';

const REST = '. . . . . . . .';
/** One bar each of walking, a step to the beat. */
const [DM, DM2, GM, A7, BB, F, C7, E7] = ['D2! F2 G2 A2', 'D3! C3 A2 F2', 'G2! Bb2 A2 G2', 'A2! G2 E2 C#2', 'Bb2! A2 G2 F2', 'F2! A2 C3 A2', 'C3! Bb2 G2 E2', 'E2! G#2 B2 G#2'];
const sneak = bars('. . D5 . F5 . . G#5', 'A5 . . F5 D5 . . .', '. . D5 . G5 . . Bb5', 'A5 . G#5 . A5 - - .', '. . D5 . F5 . . G#5', 'A5 . . C6 A5 . F5 .', 'G5 . E5 . C#5 . E5 .', 'D5! . . . . . D4! .');
const chase = bars('Bb5 - A5 Bb5 D6 - Bb5 .', 'A5 - G5 A5 C6 - A5 .', 'G5 - F5 G5 Bb5 - G5 .', 'F5 - - . A4 C5 F5 .', 'G5 . G5 . Bb5 - G5 .', 'F5 . F5 . A5 - F5 .', 'E5 . G#5 . B5 . G#5 .', 'A5! . . A5? . . A5? .');
const walk = bars(DM, DM2, GM, A7, DM, DM2, A7, DM);
const run = bars(BB, F, GM, F, C7, F, E7, A7);
const stabs = bars(strum('. . . x . . . .', 'F3+A3+D4', 'F3+A3+D4', 'G3+Bb3+D4', 'G3+C#4+E4', 'F3+A3+D4', 'F3+A3+D4', 'G3+C#4+E4', 'F3+A3+D4'));

export const TUNE: Score = {
  bpm: 148, bar: 4, swing: 0.64, level: 0.8,
  parts: [
    { voice: 'vibes', volume: 0.42, pan: -0.15, step: 0.5, notes: bars(sneak, times(8, REST), chase, sneak) },
    { voice: 'muted', volume: 0.3, pan: 0.3, step: 0.5, notes: bars(times(8, REST), sneak, times(8, REST), sneak) },
    { voice: 'piano', volume: 0.22, pan: 0.15, step: 0.5, notes: bars(stabs, stabs, strum('x . . x . . x .', 'F3+Bb3+D4', 'F3+A3+C4', 'G3+Bb3+D4', 'F3+A3+C4', 'E3+Bb3+C4', 'F3+A3+C4', 'E3+G#3+D4', 'E3+G3+C#4'), stabs) },
    { voice: 'bass', volume: 0.62, step: 1, notes: bars(walk, walk, run, walk) },
    { voice: 'brush', volume: 0.2, pan: -0.3, step: 0.5, notes: times(32, 'x? . x . x? . x x?') },
    { voice: 'templeblock', volume: 0.14, pan: 0.4, step: 0.5, notes: times(8, REST, '. . . . . . x x?', REST, '. . . x . x x .') },
  ],
};
