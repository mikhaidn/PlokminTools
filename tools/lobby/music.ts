/** Before the first game and between two: an electric piano in no hurry, soft enough to talk over. */
import { bars, bass, strum, times, type Score } from '../../src/motion/score.ts';

const REST = '. . . . . . . .';
const [G, FM, EM, A, D, BM, E] = ['F#3+B3+D4', 'E3+A3+C#4', 'G3+B3+D4', 'G3+C#4+F#4', 'F#3+A3+E4', 'A3+D4+F#4', 'G#3+D4+F#4'];
const [comp, low] = ['x - - . . x - .', 'R - . R? . F - .'];
const chords = bars(strum(comp, G, FM, EM, A, G, FM), `${EM} - - . . ${A} - .`, strum(comp, D));
const roots = bars(bass(low, 'G2 D3', 'F#2 C#3', 'E2 B2', 'A2 E3', 'G2 D3', 'F#2 C#3'), 'E2 - . E2? . A2 - .', bass(low, 'D3 A2'));
const tune = bars('. . B4 D5 - - F#5 -', 'E5 - - C#5 - - - .', '. . B4 D5 - - E5 -', 'F#5 - E5 C#5 - - - .', '. . B4 D5 - - A5 -', 'F#5 - E5 - C#5 - A4 -', 'B4 - D5 - C#5 - E5 -', 'D5 - - - - - . .');

export const TUNE: Score = {
  bpm: 92, bar: 4, swing: 0.58, level: 0.6,
  parts: [
    { voice: 'electric', volume: 0.3, pan: -0.15, step: 0.5, notes: bars(chords, chords, strum(comp, BM, E, EM, A, BM, E, EM, A), chords) },
    { voice: 'vibes', volume: 0.36, pan: 0.2, step: 0.5, notes: bars(times(8, REST), tune, times(8, REST), tune) },
    { voice: 'flute', volume: 0.17, pan: 0.1, step: 0.5, notes: bars(
      times(16, REST),
      'D5 - - - C#5 - D5 -', 'B4 - - - - - G#4 .', 'G4 - B4 - D5 - E5 -', 'C#5 - - - - - . .', 'D5 - - - F#5 - D5 -', 'E5 - - D5 - - B4 -', 'G5 - - F#5 - - E5 -', 'C#5 - E5 - A4 - - .',
      times(8, REST),
    ) },
    { voice: 'bass', volume: 0.55, step: 0.5, notes: bars(roots, roots, bass(low, 'B2 F#2', 'E2 B2', 'E2 B2', 'A2 E2', 'B2 F#2', 'E2 B2', 'E2 B2', 'A2 E2'), roots) },
    { voice: 'kick', volume: 0.3, step: 0.5, notes: times(16, 'x . . x? . x . .', 'x . . . . x . x?') },
    { voice: 'brush', volume: 0.11, pan: -0.1, step: 0.5, notes: times(32, '. . x . . . x .') },
    { voice: 'shaker', volume: 0.1, pan: 0.35, step: 0.5, notes: times(32, 'x? x? x x? x? x? x x?') },
  ],
};
