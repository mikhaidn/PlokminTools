/** What the mountain sounds like. */
import { noise, rolling, tone } from '../../src/motion/synth.ts';
import type { Stuff } from './ground.ts';

/** The hammer hits something, `hard` from 0 to 1. */
export function clang(on: Stuff, hard: number): void {
  const v = 0.08 + hard * 0.4;
  switch (on) {
    case 'rock':
      noise(3200, 0.05, v);
      tone(1750, 1600, 0.09 + hard * 0.12, v * 0.35, 'triangle');
      return tone(2630, 2500, 0.06, v * 0.2);
    case 'wood':
      noise(700, 0.06, v * 1.4);
      return tone(260, 170, 0.09, v, 'triangle');
    case 'ice':
      noise(5200, 0.05, v);
      return tone(3100, 2900, 0.16, v * 0.3);
    case 'snow':
      return noise(900, 0.1, v * 1.8);
    case 'turf':
      return noise(380, 0.09, v * 2.4);
  }
}

/** And so does he. */
export function thud(hard: number): void {
  noise(260 + hard * 100, 0.12 + hard * 0.12, 0.3 + hard * 1.3);
  tone(130, 55, 0.12 + hard * 0.1, 0.12 + hard * 0.4, 'triangle');
}

export const fell = (): void => [330, 294, 247, 196].forEach((f, i) => setTimeout(() => tone(f, f * 0.97, 0.22, 0.13, 'triangle'), i * 130));
export const top = (): void => [392, 523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, f * 0.997, 1.4, 0.12, 'triangle'), i * 110));

/** There is more wind further up, and a lot more on the way down. */
export function weather(): (height: number, speed: number, on: boolean) => void {
  const wind = rolling();
  return (height, speed, on) => wind(260 + height * 9 + speed * 26, on ? 0.015 + height * 0.0018 + Math.max(0, speed - 6) * 0.02 : 0);
}
