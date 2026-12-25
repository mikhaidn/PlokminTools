/** Court sounds. A tennis ball is sixty grams of rubber and air: a dull thump with a short crack on top, never a beep. */
import { noise, tone } from '../../src/motion/synth.ts';

/** In the hand that swung. */
export const buzz = (kind: 'hit' | 'net' | 'miss', force = 0.5) => void navigator.vibrate?.(kind === 'hit' ? 20 + 40 * force : 12);

export type Sound = 'load' | 'launch' | 'bounce' | 'bite' | 'wall' | 'hit' | 'net' | 'target' | 'miss';

/** `force` is how hard, 0 to 1. */
export function play(sound: Sound, force = 0.5): void {
  switch (sound) {
    case 'load':
      return tone(520, 500, 0.09, 0.05, 'square');
    case 'launch':
      noise(500, 0.16, 0.9);
      return tone(170, 60, 0.18, 0.5);
    case 'bounce':
      noise(600, 0.05, 0.25 + 0.4 * force);
      return tone(185, 75, 0.11, 0.15 + 0.35 * force);
    case 'bite':
      // Felt rubbing backwards over the ground.
      play('bounce', force);
      return noise(2600, 0.14, 0.7);
    case 'wall':
      // Brick doesn't give, so all of it comes back.
      noise(380, 0.13, 0.5 + 1.1 * force);
      tone(900, 420, 0.03, 0.2 * force, 'triangle');
      return tone(135, 48, 0.28, 0.25 + 0.6 * force);
    case 'hit':
      noise(1300 + 700 * force, 0.05, 0.6 + 0.9 * force);
      tone(380, 140, 0.11, 0.3 + 0.35 * force);
      // Under what a phone's speaker can play. On a TV it is the weight.
      return tone(105, 46, 0.24, 0.2 + 0.6 * force);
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
