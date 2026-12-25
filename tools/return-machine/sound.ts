/** Court sounds. */
import { noise, tone } from '../../src/motion/synth.ts';

/** In the hand that swung. */
export const buzz = (kind: 'hit' | 'net' | 'miss') => void navigator.vibrate?.(kind === 'hit' ? 35 : 12);

export type Sound = 'load' | 'launch' | 'bounce' | 'hit' | 'net' | 'target' | 'miss';

export function play(sound: Sound): void {
  switch (sound) {
    case 'load':
      return tone(520, 500, 0.09, 0.05, 'square');
    case 'launch':
      noise(500, 0.16, 0.9);
      return tone(170, 60, 0.18, 0.5);
    case 'bounce':
      return tone(230, 90, 0.08, 0.3);
    case 'hit':
      noise(1900, 0.06, 1.1);
      return tone(420, 150, 0.12, 0.6);
    case 'net':
      return noise(300, 0.25, 0.8);
    case 'target':
      tone(660, 660, 0.12, 0.2, 'triangle');
      setTimeout(() => tone(990, 990, 0.25, 0.2, 'triangle'), 90);
      return;
    case 'miss':
      return tone(180, 110, 0.2, 0.15, 'triangle');
  }
}
