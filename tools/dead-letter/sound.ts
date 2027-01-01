/** An office at night: rubber stamps, paper, a desk bell, and something sliding over a board. */
import { noise, rolling, tone } from '../../src/motion/synth.ts';

const later = (ms: number, sound: () => void) => void setTimeout(sound, ms);

export type Sound = 'paper' | 'stamp' | 'off' | 'bell' | 'vote' | 'right' | 'wrong' | 'who' | 'hurry' | 'end';

export function play(sound: Sound): void {
  switch (sound) {
    case 'paper':
      noise(3400, 0.16, 0.5);
      return later(70, () => noise(2300, 0.2, 0.5));
    case 'stamp':
      noise(260, 0.16, 2.6);
      tone(150, 52, 0.16, 0.7);
      return later(130, () => noise(1900, 0.05, 0.5));
    case 'off':
      tone(1480, 1470, 0.5, 0.16, 'triangle');
      noise(900, 0.2, 1.4);
      return later(60, () => tone(980, 240, 0.3, 0.2, 'sawtooth'));
    case 'bell':
      tone(2093, 2085, 1.1, 0.16, 'triangle');
      return tone(4190, 4170, 0.5, 0.05);
    case 'vote':
      noise(480, 0.08, 1.4);
      return tone(210, 90, 0.08, 0.3);
    case 'right':
      return [392, 494, 587, 784].forEach((f, i) => later(i * 95, () => tone(f, f, 0.4, 0.16, 'triangle')));
    case 'wrong':
      return [311, 293, 277, 208].forEach((f, i) => later(i * 150, () => tone(f, f * 0.985, i === 3 ? 0.9 : 0.24, 0.2, 'triangle')));
    case 'who':
      play('stamp');
      tone(110, 104, 1.4, 0.26, 'triangle');
      return tone(155, 148, 1.4, 0.18, 'triangle');
    case 'hurry':
      return tone(1250, 1240, 0.04, 0.1, 'square');
    case 'end':
      play('bell');
      return later(260, () => play('right'));
  }
}

/** The planchette on the board: louder the faster it goes, higher when they fight over it. */
export function scrape(): (speed: number, unrest: number) => void {
  const roll = rolling();
  return (speed, unrest) => roll(260 + unrest * 900, Math.min(0.5, speed * 0.5 + unrest * 0.12));
}

/** In the hand. Not every phone can buzz. */
export const buzz = (pattern: number | number[] = [40, 60, 40]): void => void navigator.vibrate?.(pattern);
