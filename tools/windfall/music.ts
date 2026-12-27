/** Washing in the wind: a fiddler's jig for whistle and twanging strings, with a drum that is in a hurry. */
import { bars, bass, strum, times, type Score } from '../../src/motion/score.ts';

const [G, C, D, EM, AM] = ['G3+B3+D4', 'G3+C4+E4', 'F#3+A3+D4', 'G3+B3+E4', 'A3+C4+E4'];
const REST = '. . . . . .';
const chop = (...chords: string[]) => strum('. . x . . x?', ...chords);
const first = bars('G4 B4 D5 G5 D5 B4', 'C5 E5 C5 B4 D5 B4', 'A4 B4 C5 D5 C5 A4', 'F#4 A4 D5 D5 - .', 'G4 B4 D5 G5 D5 B4', 'C5 E5 G5 E5 D5 C5', 'B4 D5 B4 A4 C5 A4', 'G4 - B4 G4 - .');
const second = bars('E5 - G5 F#5 - E5', 'D5 B4 D5 G5 - .', 'E5 - G5 F#5 - E5', 'D5 - A4 A4 - .', 'C5 E5 C5 B4 D5 B4', 'A4 C5 A4 G4 B4 G4', 'E4 G4 C5 B4 A4 F#4', 'G4 - - G4 - .');
const under = [G, C, AM, D, G, C, D, G];
const over = [EM, G, EM, D, C, AM, C, G];
const low = (...roots: string[]) => bass('R - . F - .', ...roots);

export const TUNE: Score = {
  bpm: 186, bar: 3,
  parts: [
    { voice: 'whistle', volume: 0.2, pan: 0.15, step: 0.5, notes: bars(first, first, second, second, times(8, REST), first) },
    { voice: 'twang', volume: 0.42, pan: -0.2, step: 0.5, notes: bars(times(16, REST), second, times(8, REST), first, first) },
    { voice: 'guitar', volume: 0.3, pan: -0.35, step: 0.5, notes: bars(chop(...under), chop(...under), chop(...over), chop(...over), chop(...under), chop(...under)) },
    { voice: 'bass', volume: 0.5, step: 0.5, notes: (() => {
      const a = low('G2 D3', 'C3 G2', 'A2 E3', 'D3 A2', 'G2 D3', 'C3 G2', 'D3 A2', 'G2 D3');
      const b = low('E2 B2', 'G2 D3', 'E2 B2', 'D3 A2', 'C3 G2', 'A2 E3', 'C3 D3', 'G2 D3');
      return bars(a, a, b, b, a, a);
    })() },
    { voice: 'tabor', volume: 0.32, pan: 0.05, step: 0.5, notes: bars(times(16, 'x! x? x? x x? x?'), times(16, 'x! . x x? x x?'), times(8, 'x! x? x? x x? x?'), times(8, 'x! x? x x! x? x')) },
    { voice: 'shaker', volume: 0.09, pan: 0.4, step: 0.5, notes: bars(times(16, 'x x? x? x x? x?'), times(32, 'x x? x x? x x?')) },
  ],
};
