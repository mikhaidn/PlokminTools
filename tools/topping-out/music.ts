/** The site's own band: a tight bass, a chopped guitar, somebody whistling at work, and an anvil. */
import { bars, times, type Score } from '../../src/motion/score.ts';

const BAR = '. . . . . . . .';
const one = 'E2! - . E2 . . G2 . . A2 . . G2 . E2 .';
const two = 'E2! - . E2 . . G2 . . B2 . . D3 . B2 .';
const chop = (chord: string) => '. . x? . x . . x? . . x . x? . x .'.replaceAll('x', chord);
const [EM, AM, C, B7] = ['G3+B3+D4', 'G3+C4+E4', 'G3+B3+E4', 'A3+B3+D#4'];
const home = bars(chop(EM), chop(EM), chop(EM), chop(EM));

export const TUNE: Score = {
  bpm: 112, bar: 4,
  parts: [
    { voice: 'whistle', volume: 0.22, pan: 0.15, step: 0.5, notes: bars(
      times(4, BAR),
      'E5 - G5 - A5 - G5 E5', 'D5 - E5 - - - . .', 'E5 - G5 - A5 - B5 -', 'A5 - G5 - E5 - - .', 'E5 - G5 - A5 - G5 E5', 'D5 - E5 - - - . .', 'E5 - G5 - E5 - D5 B4', 'D5 - E5 - - - . .',
      'C5 - E5 - G5 - E5 -', 'A5 - - G5 - - E5 .', 'G5 - E5 - C5 - E5 -', 'F#5 - - - D#5 - B4 .', 'C5 - E5 - G5 - E5 -', 'A5 - - G5 - - E5 .', 'G5 - E5 - G5 - A5 -', 'B5 - - - - - . .',
      times(4, BAR),
    ) },
    { voice: 'bass', volume: 0.7, step: 0.25, notes: bars(
      times(6, one, two),
      times(2, 'A2! - . A2 . . C3 . . D3 . . C3 . A2 .', 'A2! - . A2 . . C3 . . E3 . . C3 . A2 .', 'C3! - . C3 . . E3 . . G2 . . C3 . E3 .', 'B2! - . B2 . . D#3 . . F#2 . . A2 . B2 .'),
      times(2, one, two),
    ) },
    { voice: 'muted', volume: 0.3, pan: -0.35, step: 0.25, notes: bars(times(3, home), times(2, chop(AM), chop(AM), chop(C), chop(B7)), home) },
    { voice: 'kick', volume: 0.5, step: 0.25, notes: times(24, 'x . . . . . x . . . x . . . . .') },
    { voice: 'snare', volume: 0.22, pan: 0.1, step: 0.25, notes: times(12, '. . . . x . . . . . . . x . . .', '. . . . x . . x? . x? . . x . . x?') },
    { voice: 'hat', volume: 0.25, pan: 0.35, step: 0.25, notes: times(24, 'x . x? x? x . x? . x . x? x? x . x? .') },
    { voice: 'anvil', volume: 0.16, pan: -0.45, step: 0.5, notes: times(6, BAR, '. . . . . . . x', BAR, '. . . x . . x .') },
  ],
};
