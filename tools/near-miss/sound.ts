/** What the tower sounds like. A rigger's own noises are Topping Out's. */
import { noise, tone } from '../../src/motion/synth.ts';
import type { NoiseKind } from './climb.ts';

export function sound(kind: NoiseKind): void {
  switch (kind) {
    case 'dead':
      noise(700, 0.22, 1.5);
      tone(330, 70, 0.26, 0.5, 'sawtooth');
      return tone(1240, 900, 0.12, 0.12, 'square');
    case 'back':
      return tone(420, 640, 0.07, 0.14, 'triangle');
    case 'hook':
      return [523, 659, 784].forEach((f, i) => tone(f, f * 1.01, 0.25 + i * 0.1, 0.13, 'triangle'));
    case 'shy':
      return tone(880, 1760, 0.16, 0.2, 'triangle');
    case 'trip':
      return tone(1900, 1500, 0.04, 0.12, 'square');
    case 'loose':
      return noise(900, 0.05, 0.4);
    case 'crash':
      noise(240, 0.35, 1.6);
      return tone(120, 40, 0.3, 0.5, 'triangle');
    case 'pop':
      noise(3800, 0.06, 0.8);
      return tone(1500, 2300, 0.07, 0.2, 'square');
    case 'glass':
      return tone(2300, 2250, 0.09, 0.16, 'triangle');
    case 'smash':
      noise(4200, 0.12, 0.8);
      return tone(880, 1320, 0.12, 0.2, 'triangle');
    case 'gate':
      return noise(500, 0.4, 0.7);
    case 'top':
      return [392, 523, 659, 784, 1047].forEach((f) => tone(f, f * 0.995, 1.6, 0.11, 'triangle'));
  }
}
