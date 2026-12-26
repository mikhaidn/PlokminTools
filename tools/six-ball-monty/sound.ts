/** Pool-hall sounds: ivory on ivory, a thud on cloth, and something rolling closer. */
import { noise, rumble, tone } from '../../src/motion/synth.ts';
import type { MatchEvent } from './match.ts';

/** Two balls meeting. */
function clack(pitch: number, volume: number): void {
  tone(pitch, pitch * 0.82, 0.035, volume, 'triangle');
  noise(pitch * 1.6, 0.03, volume * 2.2);
}
const NOTES = [392, 466, 523, 587, 698, 784, 932] as const;
const arpeggio = (steps: readonly number[], first: number, volume: number) => steps.forEach((n, k) => setTimeout(() => tone(first * 2 ** (n / 12), first * 2 ** (n / 12) * 0.995, 0.34, volume, 'triangle'), k * 62));

export function play(e: MatchEvent): void {
  switch (e.kind) {
    case 'go':
      clack(1500, 0.3);
      return noise(700, 0.25, 0.9);
    case 'turn':
      return tone(620, 760, 0.03, 0.05, 'triangle');
    case 'drop':
      return noise(420, 0.07, 0.7);
    case 'land':
      return clack(1150, 0.16);
    case 'pop': {
      const first = NOTES[Math.min(e.chain, NOTES.length) - 1]!;
      noise(2200, 0.1, 0.8);
      if (!e.shape) return arpeggio([0, 3], first, 0.13);
      return arpeggio(e.shape === 'triangle' ? [0, 3, 7] : e.shape === 'line' ? [0, 3, 7, 10] : [0, 3, 7, 10, 12, 15], first, 0.2);
    }
    case 'attack':
      return tone(240, 900, 0.4, 0.12, 'triangle');
    case 'eights':
      rumble(260, 0.5, 0.9, 14);
      return clack(700, 0.35);
    case 'switch':
      [0, 90, 180, 270, 360].forEach((at, k) => setTimeout(() => tone(k % 2 ? 520 : 390, k % 2 ? 390 : 520, 0.09, 0.2, 'sawtooth'), at));
      return;
    case 'house':
      return tone(196, 185, 0.5, 0.2, 'square');
    case 'out':
      rumble(180, 0.9, 1.4, 9);
      return tone(330, 70, 0.8, 0.3, 'sawtooth');
    case 'over':
      return arpeggio([0, 4, 7, 12, 16], 392, 0.22);
  }
}

/** What a phone does in the hand. Only some can. */
export function buzz(force: number): void {
  navigator.vibrate?.(force > 0.8 ? [60, 40, 110] : Math.round(14 + 70 * force));
}
