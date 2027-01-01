/** Two people thinking, and a room that tries not to disturb them: soft vibes over a slow plucked bass. */
import { bars, times, type Score } from '../../src/motion/score.ts';

const REST = '. . . . . . . .';
const low = (root: string, fifth: string) => `${root} - - . ${fifth} - . .`;
const AM = low('A2', 'E3');
const F = low('F2', 'C3');
const C = low('C3', 'G2');
const G = low('G2', 'D3');
const DM = low('D3', 'A2');
const E = low('E2', 'B2');
const hold = (chord: string) => `. . ${chord} - - - . .`;
const [am, f, c, g, dm, e] = ['C4+E4+G4', 'C4+E4+A4', 'B3+E4+G4', 'B3+D4+A4', 'C4+F4+A4', 'B3+D4+G#4'].map(hold) as [string, string, string, string, string, string];

export const TUNE: Score = {
  bpm: 76, bar: 4, level: 0.6,
  parts: [
    { voice: 'vibes', volume: 0.3, pan: 0.15, step: 0.5, notes: bars(
      'E5 - - - D5 - C5 -', 'A4 - - - - - . .', 'G4 - C5 - E5 - D5 -', 'B4 - - - - - . .',
      'F5 - - - E5 - D5 -', 'C5 - - - A4 - . .', 'B4 - D5 - G#4 - B4 -', 'A4 - - - - - . .',
      times(2, REST), 'E5 - G5 - - - E5 -', 'D5 - - - - - . .',
      'A5 - - - G5 - F5 -', 'E5 - - - C5 - . .', 'D5 - C5 - B4 - G#4 -', 'A4 - - - - - . .',
    ) },
    { voice: 'electric', volume: 0.2, pan: -0.25, step: 0.5, notes: times(2, am, f, c, g, dm, f, e, am) },
    { voice: 'pizzicato', volume: 0.42, step: 0.5, notes: times(2, AM, F, C, G, DM, F, E, AM) },
    { voice: 'brush', volume: 0.08, pan: 0.3, step: 0.5, notes: times(16, '. . x . . . x x?') },
  ],
};
