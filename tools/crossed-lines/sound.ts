/** Desk sounds: paper, a stamp, a bell. */
import { noise, tone } from '../../src/motion/synth.ts';

export function play(sound: 'sent' | 'step' | 'page' | 'stamp' | 'hurry' | 'through' | 'end'): void {
  switch (sound) {
    case 'sent':
      return tone(660, 990, 0.12, 0.16, 'triangle');
    case 'step':
      [0, 90, 180, 270].forEach((ms) => setTimeout(() => tone(ms % 180 ? 1175 : 1480, 1170, 0.09, 0.14, 'triangle'), ms));
      return;
    case 'page':
      return noise(2600, 0.18, 0.7);
    case 'stamp':
      noise(260, 0.09, 1.6);
      return tone(130, 70, 0.12, 0.5);
    case 'hurry':
      return tone(880, 870, 0.06, 0.12, 'square');
    case 'through':
    case 'end':
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, f, 0.28, 0.18, 'triangle'), i * 85));
  }
}

/** Your turn, in the hand. Not every phone can buzz. */
export const buzz = () => void navigator.vibrate?.([40, 60, 40]);
