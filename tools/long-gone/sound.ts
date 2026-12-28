/** Ballpark sounds: wood on leather, crows, and corn going off. */
import { noise, tone } from '../../src/motion/synth.ts';
import type { GameEvent } from './game.ts';

const run = (notes: readonly number[], apart: number, volume: number, type: OscillatorType = 'triangle') => notes.forEach((f, i) => setTimeout(() => tone(f, f, 0.2, volume, type), i * apart));
const caw = () => [0, 190].forEach((ms) => setTimeout(() => (tone(620, 430, 0.16, 0.1, 'sawtooth'), noise(1500, 0.14, 0.4)), ms));
/** Kernels, a few at first and then all of them. */
const popcorn = () => Array.from({ length: 26 }, (_, i) => setTimeout(() => (noise(1200 + 900 * Math.random(), 0.05, 0.8), tone(500 + 500 * Math.random(), 260, 0.05, 0.12)), 260 + 1500 * (i / 26) ** 0.7 + 60 * Math.random()));

export function play(sound: GameEvent['kind']): void {
  switch (sound) {
    case 'count':
      return tone(440, 438, 0.14, 0.25, 'triangle');
    case 'windup':
      return noise(420, 0.35, 0.14);
    case 'pitch':
      return noise(1500, 0.3, 0.3);
    case 'whiff':
      return noise(700, 0.24, 0.6);
    case 'crack':
      noise(2100, 0.06, 2.2);
      noise(900, 0.12, 1.6);
      return tone(820, 300, 0.09, 0.6, 'triangle');
    case 'tick':
      noise(1700, 0.05, 1);
      return tone(420, 240, 0.08, 0.35, 'triangle');
    case 'mitt':
      noise(320, 0.12, 1.4);
      return tone(150, 90, 0.1, 0.4);
    case 'walk':
      return run([523, 659], 110, 0.18);
    case 'safe':
      return run([523, 659, 784], 80, 0.2);
    case 'caught':
      return caw();
    case 'homer':
      // The organ's old call to charge.
      run([392, 523, 659, 784, 659, 784], 120, 0.2, 'square');
      return void popcorn();
    case 'run':
      return run([784, 1047], 90, 0.18);
    case 'retired':
      return run([392, 330, 262], 150, 0.2);
    case 'swap':
      return run([392, 494, 587], 110, 0.16);
    case 'last':
      return run([392, 494, 587, 784], 110, 0.16, 'square');
    case 'end':
      return run([784, 659, 784, 1047], 140, 0.22);
  }
}
