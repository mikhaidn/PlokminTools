/** The sounds of the town: matches, dice on cobbles, a cold wind and a creaking door. */
import { noise, tone } from '../../src/motion/synth.ts';

const later = (ms: number, play: () => void) => void setTimeout(play, ms);
const notes = (gap: number, volume: number, ...pitches: number[]) => pitches.forEach((f, i) => later(i * gap, () => tone(f, f * 0.998, 0.4, volume, 'triangle')));

export type Sound = 'throw' | 'step' | 'lamp' | 'matches' | 'gust' | 'short' | 'duel' | 'door' | 'tick' | 'chosen' | 'pay' | 'round' | 'dawn';

export function play(sound: Sound): void {
  switch (sound) {
    case 'throw':
      return [0, 70, 125, 210].forEach((ms) => later(ms, () => tone(900 + Math.random() * 500, 700, 0.04, 0.16, 'square')));
    case 'step':
      return noise(420, 0.05, 0.5);
    case 'lamp':
      // The match is struck, and then the gas catches.
      noise(5200, 0.28, 0.5);
      return later(200, () => notes(80, 0.17, 523, 659, 784, 1047));
    case 'matches':
      return notes(70, 0.14, 659, 880);
    case 'gust':
      noise(700, 0.8, 0.7);
      return tone(420, 180, 0.6, 0.08);
    case 'short':
      return tone(220, 180, 0.25, 0.16, 'triangle');
    case 'duel':
      noise(3800, 0.12, 0.6);
      return notes(130, 0.18, 392, 392, 587);
    case 'door':
      tone(160, 240, 0.5, 0.1, 'sawtooth');
      return later(480, () => tone(740, 730, 0.4, 0.14, 'triangle'));
    case 'tick':
      return tone(980, 900, 0.04, 0.12, 'triangle');
    case 'chosen':
      return notes(90, 0.18, 587, 880);
    case 'pay':
      return notes(60, 0.13, 659, 784, 988, 1319);
    case 'round':
      return notes(240, 0.12, 330, 262);
    case 'dawn':
      return notes(150, 0.18, 392, 523, 659, 784, 1047);
  }
}
