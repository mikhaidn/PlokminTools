/** Orchard sounds: a blade through the air, wet fruit, and wasps. */
import { noise, tone } from '../../src/motion/synth.ts';
import type { GameEvent } from './game.ts';

const run = (notes: readonly number[], apart: number, volume: number) => notes.forEach((f, i) => setTimeout(() => tone(f, f, 0.22, volume, 'triangle'), i * apart));

export function play(sound: GameEvent['kind']): void {
  switch (sound) {
    case 'count':
      return tone(440, 438, 0.14, 0.25, 'triangle');
    case 'go':
      return run([523, 659, 784], 70, 0.22);
    case 'gust':
      return noise(500, 0.5, 0.18);
    case 'cut':
      noise(2600, 0.07, 0.6);
      noise(620, 0.14, 1.1);
      return tone(240, 110, 0.1, 0.3, 'triangle');
    case 'golden':
      noise(2600, 0.07, 0.6);
      return run([988, 1245, 1480, 1976], 60, 0.16);
    case 'chop':
      noise(300, 0.16, 1.5);
      return tone(170, 80, 0.14, 0.5, 'triangle');
    case 'burst':
      noise(260, 0.5, 1.8);
      tone(130, 50, 0.4, 0.6);
      return run([523, 659, 784, 1047], 70, 0.2);
    case 'sting':
      tone(196, 210, 0.9, 0.16, 'sawtooth');
      tone(207, 190, 0.9, 0.16, 'sawtooth');
      return noise(900, 0.15, 0.9);
    case 'combo':
      return run([784, 988, 1175], 65, 0.18);
    case 'gale':
      noise(380, 1.6, 0.9);
      return run([660, 880], 110, 0.2);
    case 'end':
      return run([784, 659, 523, 392], 130, 0.22);
  }
}

/** A swing that cut nothing yet. */
export const whoosh = (): void => noise(3000, 0.12, 0.22);
