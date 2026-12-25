/** The band in the pit: a leaping dance for recorder, lute and a small drum, in an old mode. */
import { bars, strum, times, type Score } from '../../src/motion/score.ts';

const [DM, C, AM, F, G] = ['D3+A3+D4', 'C3+G3+C4', 'A2+E3+A3', 'F3+C4+F4', 'G3+D4+G4'];
const REST = '. . . . . .';
const lute = (...chords: string[]) => strum('x! . x? x . x?', ...chords);
const first = bars('D5 - E5 F5 - E5', 'D5 - A4 D5 - .', 'E5 - F5 G5 - E5', 'C5 - E5 C5 - .', 'D5 - E5 F5 - G5', 'A5 - G5 F5 - E5', 'D5 - E5 C5 - E5', 'D5 - . D5 - .');
const second = bars('A5 - A5 A5 G5 F5', 'G5 - G5 G5 - .', 'F5 - F5 F5 E5 D5', 'E5 - C5 A4 - .', 'A5 - A5 A5 G5 F5', 'G5 - E5 C5 - E5', 'F5 E5 D5 E5 - C5', 'D5 - . D5 - .');
const under = bars(lute(DM, DM, C, C, DM, F, AM, DM), lute(DM, DM, C, C, DM, F, AM, DM));
const over = lute(F, C, DM, AM, F, C, DM, DM);

export const TUNE: Score = {
  bpm: 162, bar: 3, level: 0.95,
  parts: [
    { voice: 'recorder', volume: 0.24, pan: 0.15, step: 0.5, notes: bars(first, first, second, second, times(8, REST), first) },
    { voice: 'lute', volume: 0.3, pan: -0.25, step: 0.5, notes: bars(under, over, over, lute(G, F, C, DM, G, F, AM, DM), lute(DM, DM, C, C, DM, F, AM, DM)) },
    { voice: 'lute', volume: 0.65, pan: -0.05, step: 0.5, notes: bars(times(32, REST), 'D5 B4 G4 B4 - D5', 'C5 A4 F4 A4 - C5', 'E5 C5 G4 C5 - E5', 'F5 - E5 D5 - .', 'D5 B4 G4 B4 - D5', 'C5 A4 F4 A4 - C5', 'E5 - C5 B4 - C5', 'D5 - - - - .', times(8, REST)) },
    { voice: 'tabor', volume: 0.35, pan: 0.05, step: 0.5, notes: bars(times(16, 'x! . x? x . x?'), times(8, 'x! . x? x x? x?', 'x . x? x . .'), times(8, 'x . . x? . .'), times(8, 'x! . x? x . x?')) },
    { voice: 'jingle', volume: 0.3, pan: 0.4, step: 0.5, notes: bars(times(16, REST), times(16, 'x . . x . x?'), times(8, REST), times(8, 'x . . x . x?')) },
  ],
};
