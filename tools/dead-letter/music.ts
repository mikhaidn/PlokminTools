/** A harmonium in the next room, playing a waltz it only half remembers. Quiet, because people are talking. */
import { bars, strum, times, type Score } from '../../src/motion/score.ts';

const REST = '. . . . . .';
const [Am, E7, Dm, F, C, B0] = ['C4+E4+A4', 'B3+D4+G#4', 'D4+F4+A4', 'C4+F4+A4', 'C4+E4+G4', 'B3+D4+F4'];
const sway = '. . x - x? -';
const tune = bars('E5 - - - C5 -', 'D5 - B4 - G#4 -', 'A4 - - - . .', 'F5 - E5 - D5 -', 'E5 - - - C5 -', 'D5 - C5 - B4 -', 'A4 - - - - -', REST);
const reply = bars('A5 - - - F5 -', 'E5 - C5 - A4 -', 'F5 - D5 - B4 -', 'E5 - - - . .', 'A5 - - - F5 -', 'E5 - D5 - C5 -', 'B4 - G#4 - B4 -', 'A4 - - - . .');
const first = [Am, E7, Am, Dm, Am, E7, Am, E7] as const;
const second = [Dm, C, B0, E7, F, C, E7, Am] as const;

export const TUNE: Score = {
  bpm: 92, bar: 3, level: 0.5,
  parts: [
    { voice: 'organ', volume: 0.26, pan: -0.15, step: 0.5, notes: bars(times(8, REST), tune, reply) },
    { voice: 'vibes', volume: 0.3, pan: 0.25, step: 0.5, notes: bars(tune, times(8, REST), times(8, REST)) },
    { voice: 'electric', volume: 0.24, pan: 0.1, step: 0.5, notes: bars(strum(sway, ...first), strum(sway, ...first), strum(sway, ...second)) },
    { voice: 'bass', volume: 0.42, step: 1, notes: bars('A2 . .', 'E2 . .', 'A2 . .', 'D3 . .', 'A2 . .', 'E2 . .', 'A2 . .', 'E2 . .', 'A2 . .', 'E2 . .', 'A2 . .', 'D3 . .', 'A2 . .', 'E2 . .', 'A2 . .', 'E2 . .', 'D3 . .', 'C3 . .', 'B2 . .', 'E2 . .', 'F2 . .', 'C3 . .', 'E2 . .', 'A2 . .') },
  ],
};
