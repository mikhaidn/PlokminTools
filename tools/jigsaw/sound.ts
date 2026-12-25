/** Cardboard on a table. */
import { noise, tone } from '../../src/motion/synth.ts';
import type { Fit } from './table.ts';

const after = (ms: number, play: () => void) => void setTimeout(play, ms);

export function play(sound: 'pick' | 'deal' | Fit['how']): void {
  switch (sound) {
    case 'pick':
      return noise(2400, 0.04, 0.35);
    case 'deal':
      for (let i = 0; i < 9; i++) after(1650 + i * 75, () => noise(1500 + ((i * 370) % 900), 0.05, 0.4));
      return;
    case 'join':
    case 'place':
      noise(1700, 0.05, 1);
      after(45, () => noise(900, 0.06, 0.9));
      return sound === 'place' ? tone(196, 130, 0.12, 0.3) : tone(392, 330, 0.1, 0.16, 'triangle');
    case 'solved':
      noise(900, 0.06, 0.9);
      [392, 494, 587, 784, 988].forEach((f, i) => after(i * 110, () => tone(f, f, 0.6, 0.16, 'triangle')));
  }
}
/** In the hand. Not every phone can buzz. */
export const buzz = (how: Fit['how']) => void navigator.vibrate?.(how === 'solved' ? [30, 50, 30, 50, 80] : 18);
