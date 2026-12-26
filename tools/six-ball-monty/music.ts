/** The band at the back of the hall: a bass that walks, brushes, an organ that comments, and vibes when it gets late. */
import { bars, times, type Score } from '../../src/motion/score.ts';

const NONE = '. . . . . . . .';
// Off the beat, and never much of it.
const comp = (chord: string) => `. . . ${chord}? . . ${chord} .`;
const stab = (chord: string) => `${chord} . . ${chord}? . . . .`;
const [CM, FM, AB, G7, BB, EB, D7] = ['Eb3+G3+Bb3+D4', 'Eb3+Ab3+C4+G4', 'Gb3+Ab3+C4+F4', 'F3+Ab3+B3+Eb4', 'D3+Ab3+C4+G4', 'D3+G3+Bb3+F4', 'F#3+A3+C4+Eb4'];
const home = bars(comp(CM), stab(CM), comp(FM), comp(CM), comp(AB), stab(G7), comp(CM), stab(G7));
const away = bars(comp(FM), comp(BB), comp(EB), stab(EB), comp(FM), comp(D7), comp(G7), stab(G7));

const walk = bars('C2 Eb2 G2 A2', 'Bb2 G2 Eb2 E2', 'F2 Ab2 C3 D3', 'C3 G2 Eb2 G2', 'Ab2 C3 Eb3 C3', 'G2 F2 D2 B2', 'C3 Bb2 G2 Eb2', 'G2 A2 B2 G2');
const stroll = bars('F2 G2 Ab2 A2', 'Bb2 D3 F3 D3', 'Eb3 D3 Bb2 G2', 'Eb2 F2 F#2 G2', 'Ab2 C3 F3 Eb3', 'D3 C3 A2 F#2', 'G2 A2 B2 D3', 'G3 F3 D3 B2');

const tune = bars('. . G4 - Bb4 C5 - Eb5', 'C5 - - . . . . .', '. . Ab4 - C5 Eb5 - F5', 'Eb5 - C5 G4 - . . .', '. . Gb5 - Eb5 C5 - Ab4', 'B4 - - D5 - F5 Eb5 D5', 'C5 - . G4 - Eb4 - C4', '. . . . . . . .');
const bridge = bars('Ab4 - C5 - Eb5 - G5 -', 'F5 - D5 - Bb4 - - .', 'G4 - Bb4 - D5 - F5 -', 'Eb5 - - - - . . .', 'Ab4 - C5 - Eb5 - G5 -', 'F#5 - Eb5 - C5 - A4 -', 'B4 - D5 - F5 - Ab5 -', 'G5 - - F5 - D5 B4 -');

export const TUNE: Score = {
  bpm: 126, bar: 4, swing: 0.65,
  parts: [
    { voice: 'bass', volume: 0.85, step: 1, notes: bars(walk, walk, stroll, walk) },
    { voice: 'organ', volume: 0.13, pan: -0.3, step: 0.5, notes: bars(home, home, away, home) },
    { voice: 'vibes', volume: 0.34, pan: 0.3, step: 0.5, notes: bars(times(8, NONE), tune, bridge, tune) },
    { voice: 'brush', volume: 0.32, pan: 0.1, step: 1, notes: times(32, 'x? x x? x') },
    { voice: 'ride', volume: 0.16, pan: 0.4, step: 0.5, notes: times(32, 'x . x x? x . x x?') },
    { voice: 'rim', volume: 0.18, pan: -0.15, step: 0.5, notes: times(8, NONE, '. . . . . . . x?', NONE, '. . . x . . x .') },
    { voice: 'kick', volume: 0.18, step: 1, notes: times(32, 'x . x? .') },
  ],
};
