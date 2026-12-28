/** Morning in the wood: chains above all, and a dog who has an opinion. */
import { noise, tone } from '../../src/motion/synth.ts';
import type { GameEvent } from './game.ts';

const run = (notes: readonly number[], apart: number, volume: number, type: OscillatorType = 'triangle') => notes.forEach((f, i) => setTimeout(() => tone(f, f, 0.22, volume, type), i * apart));
const later = (ms: number, what: () => void) => void setTimeout(what, ms);
const bark = () => (tone(330, 190, 0.09, 0.28, 'sawtooth'), noise(900, 0.09, 0.9));
/** Links knocking against each other, many at first and then a few. */
const chains = (hard: number) => {
  for (let i = 0; i < 22; i++) later(700 * (i / 22) ** 1.6 + 25 * Math.random(), () => {
    const f = 2300 + 2600 * Math.random();
    tone(f, f * 0.97, 0.12, 0.07 * hard * (1 - i / 26), 'square');
    noise(4200, 0.04, 0.8 * hard * (1 - i / 26));
  });
};

export function play(sound: GameEvent['kind'] | 'took' | 'dropped' | 'kept'): void {
  switch (sound) {
    case 'tee':
      return run([392, 523, 659], 130, 0.18);
    case 'took':
      noise(1200, 0.04, 0.8);
      return tone(520, 780, 0.09, 0.22, 'triangle');
    case 'dropped':
      return tone(520, 330, 0.12, 0.16, 'triangle');
    case 'kept':
      return noise(600, 0.2, 0.35);
    case 'fling':
      noise(900, 0.35, 0.9);
      return later(170, bark);
    case 'tree':
      noise(500, 0.07, 2.2);
      return tone(210, 120, 0.12, 0.5, 'triangle');
    case 'leaves':
      return [0, 60, 130].forEach((ms) => later(ms, () => noise(3200, 0.16, 0.5)));
    case 'ground':
      noise(420, 0.16, 0.8);
      return tone(140, 90, 0.07, 0.2);
    case 'splash':
      noise(700, 0.5, 1.5);
      return tone(300, 900, 0.16, 0.12);
    case 'chains':
      return chains(1);
    case 'clang':
      tone(1180, 1160, 0.5, 0.22, 'triangle');
      return tone(1770, 1740, 0.35, 0.12, 'triangle');
    case 'in':
      later(420, () => run([523, 659, 784, 1047], 90, 0.2));
      return later(650, bark);
    case 'ace':
      later(420, () => run([523, 659, 784, 1047, 1319, 1568], 100, 0.24, 'square'));
      return [600, 800, 1000, 1250].forEach((ms) => later(ms, bark));
    case 'fetched':
      return [0, 170].forEach((ms) => later(ms + 200, bark));
    case 'lifted':
      return run([392, 330], 160, 0.18);
    case 'end':
      return run([523, 659, 784, 659, 784, 1047], 130, 0.22);
  }
}
