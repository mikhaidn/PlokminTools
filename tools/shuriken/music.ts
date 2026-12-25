/** Over the rooftops at night: a shamisen that can't sit still, a bamboo flute, and drums. */
import { bars, bass, times, type Score } from '../../src/motion/score.ts';

const REST = '. . . . . . . .';
const riff = bars('A3! . A3 C4 . A3 E4 .', 'F4! E4 C4 . B3 . A3 .', 'A3! . A3 C4 . A3 E4 .', 'A4! . F4 E4 . C4 B3 .');
const under = bars('A3 . A3? C4 . A3? E4 .', 'A3 . A3? C4 . A3? E4 .', 'A3 . A3? C4 . A3? E4 .', 'E4 . E4? B3 . E4? E3 .');
const tune = bars('E5 - - - F5 - E5 -', 'C5 - - - B4 - - .', 'A4 - B4 - C5 - E5 -', 'B4 - - - - - . .', 'E5 - - - F5 - E5 -', 'A5 - - - F5 - E5 -', 'C5 - B4 - C5 - B4 -', 'A4 - - - - - . .');

export const TUNE: Score = {
  bpm: 144, bar: 4,
  parts: [
    { voice: 'shamisen', volume: 0.7, pan: -0.25, step: 0.5, notes: bars(riff, riff, under, under, 'A3! . . A3 . . A3 .', REST, 'E4! . . E4 . . F4 E4', REST, riff, under, under) },
    { voice: 'flute', volume: 0.2, pan: 0.2, step: 0.5, notes: bars(times(8, REST), tune, times(8, REST), tune) },
    { voice: 'bass', volume: 0.5, step: 0.5, notes: bars(times(4, bass('R - . R - . R .', 'A2', 'A2')), times(2, bass('R - . R - . R .', 'A2', 'A2', 'A2', 'E2')), times(4, REST), times(2, bass('R - . R - . R .', 'A2', 'A2')), times(2, bass('R - . R - . R .', 'A2', 'A2', 'A2', 'E2'))) },
    { voice: 'taiko', volume: 0.3, step: 0.5, notes: bars(times(8, 'x! . . x? . . x .', 'x . . x? x . x? x?'), 'x! . . x . . x .', 'x? x? x x? x? x x x', 'x! . . x . . x .', 'x? x? x x x x! x! .', times(6, 'x! . . x? . . x .', 'x . . x? x . x? x?')) },
    { voice: 'woodblock', volume: 0.3, pan: 0.4, step: 0.5, notes: times(32, '. . x . . . x x?') },
    { voice: 'shaker', volume: 0.08, pan: -0.4, step: 0.5, notes: times(32, 'x? x? x x? x? x? x x?') },
  ],
};
