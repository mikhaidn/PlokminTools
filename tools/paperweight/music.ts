/** The organ in the hall, between rounds: a shuffle with a walking bass that thinks rather a lot of itself. */
import { bars, strum, times, type Score } from '../../src/motion/score.ts';

const REST = '. . . . . . . .';
const [F7, BB7, C7, D7, G7, BB, BO] = ['A3+Eb4+F4', 'Ab3+D4+F4', 'Bb3+E4+G4', 'C4+F#4+A4', 'B3+F4+G4', 'Bb3+D4+F4', 'B3+D4+F4'];
const walk = bars('F2 A2 C3 D3', 'Eb3 D3 C3 A2', 'Bb2 D3 F3 G3', 'Ab3 F3 D3 B2', 'C3 E3 G3 E3', 'C3 Bb2 A2 G2', 'F2 A2 C3 A2', 'F2 C3 F2 E2');
const tune = bars('C5 - A4 C5 - A4 F4 .', 'C5 - D5 Eb5 - D5 C5 .', 'D5 - Bb4 D5 - F5 D5 .', 'Ab5 - F5 D5 - B4 Ab4 .', 'G4 - Bb4 C5 - E5 G5 .', 'E5 - C5 Bb4 - G4 E4 .', 'F4 - . F4 A4 - C5 -', 'F5! . . F5! . . . .');
const stabs = '. . x . . x . .';
const under = strum(stabs, F7, F7, BB7, BO, C7, C7, F7, F7);

export const TUNE: Score = {
  bpm: 126, bar: 4, swing: 0.66, level: 0.8,
  parts: [
    { voice: 'organ', volume: 0.3, pan: 0.12, step: 0.5, notes: bars(tune, times(8, REST), tune) },
    { voice: 'vibes', volume: 0.36, pan: -0.2, step: 0.5, notes: bars(times(8, REST), 'D5 - F5 Bb5 - F5 D5 .', 'D5 - F5 Ab5 - F5 D5 .', 'C5 - F5 A5 - F5 C5 .', 'C5 - D5 F#5 - A5 F#5 .', 'F5 - D5 B4 - G4 B4 .', 'D5 - F5 G5 - . F5 .', 'E5 - G5 Bb5 - G5 E5 .', 'C5 - . . E5! . G5! .', times(8, REST)) },
    { voice: 'electric', volume: 0.34, pan: -0.3, step: 0.5, notes: bars(under, strum(stabs, BB, BO, F7, D7, G7, G7, C7, C7), under) },
    { voice: 'bass', volume: 0.62, step: 1, notes: bars(walk, 'Bb2 D3 F3 D3', 'B2 D3 F3 D3', 'C3 F3 A3 F3', 'D3 F#3 A3 F#3', 'G2 B2 D3 F3', 'G3 F3 D3 B2', 'C3 E3 G3 Bb3', 'C3 G2 C3 E2', walk) },
    { voice: 'ride', volume: 0.12, pan: 0.35, step: 0.5, notes: times(24, 'x . x? x x . x? x') },
    { voice: 'brush', volume: 0.2, pan: 0.2, step: 1, notes: times(24, '. x . x') },
    { voice: 'kick', volume: 0.26, step: 1, notes: times(24, 'x . x? .') },
  ],
};
