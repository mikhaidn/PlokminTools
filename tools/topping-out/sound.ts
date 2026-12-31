/** Building-site sounds: steel on canvas, boots on planks, the hum of a welder. */
import { noise, tone } from '../../src/motion/synth.ts';
import type { FightEvent } from './rules.ts';

export function play({ kind, power }: Pick<FightEvent, 'kind' | 'power'>): void {
  switch (kind) {
    case 'ready':
      return tone(330, 326, 0.3, 0.18, 'triangle');
    case 'go':
      tone(660, 655, 0.35, 0.22, 'triangle');
      return tone(990, 985, 0.35, 0.12, 'triangle');
    case 'jump':
      return tone(190 + power * 60, 380 + power * 120, 0.09, 0.12, 'triangle');
    case 'land':
      return noise(260, 0.07, 0.25 + power * 0.7);
    case 'clean':
      return tone(1500, 1900, 0.05, 0.12);
    case 'swing':
      return noise(900 + power * 700, 0.08 + power * 0.08, 0.12 + power * 0.25);
    case 'hit':
      noise(1700 - power * 900, 0.08 + power * 0.14, 0.8 + power * 1.4);
      tone(300 - power * 120, 60, 0.1 + power * 0.24, 0.35 + power * 0.6);
      if (power > 0.5) tone(1240, 1100, 0.3, 0.12, 'square');
      return;
    case 'guard':
      return tone(520, 400, 0.09, 0.25, 'triangle');
    case 'break':
      noise(3600, 0.3, 1);
      return tone(900, 90, 0.5, 0.4, 'sawtooth');
    case 'shine':
      tone(1480, 2100, 0.12, 0.22, 'triangle');
      return tone(2220, 1700, 0.16, 0.1, 'square');
    case 'mirror':
      tone(1200, 2600, 0.14, 0.25, 'triangle');
      return noise(5200, 0.08, 0.5);
    case 'flare':
      noise(500 + power * 500, 0.18 + power * 0.3, 0.6 + power * 0.7);
      return tone(120, 80 + power * 120, 0.2 + power * 0.2, 0.2, 'sawtooth');
    case 'wall':
      noise(700, 0.06, 0.6);
      return tone(240, 480, 0.09, 0.14, 'triangle');
    case 'swap':
      return tone(560, 840, 0.1, 0.18, 'triangle');
    case 'shot':
      // The laser has no kick to it.
      if (!power) return tone(1900, 420, 0.13, 0.16, 'square');
      noise(2600, 0.05, 0.7);
      return tone(700, 200, 0.06, 0.3, 'square');
    case 'weld':
      noise(5200, 0.16, 0.6);
      return tone(110, 104, 0.14, 0.25, 'sawtooth');
    case 'grab':
      return noise(600, 0.06, 0.5);
    case 'throw':
      return noise(500, 0.16, 0.6);
    case 'ledge':
      return tone(420, 300, 0.07, 0.2, 'triangle');
    case 'tech':
      return tone(800, 1200, 0.08, 0.2, 'triangle');
    case 'target':
      noise(4200, 0.12, 0.8);
      return tone(880, 1320, 0.12, 0.2, 'triangle');
    case 'out':
      noise(300, 0.6, 1.6);
      return tone(520, 40, 0.7, 0.6, 'sawtooth');
    case 'over':
      return [523, 659, 784].forEach((f) => tone(f, f * 0.995, 0.9, 0.12, 'triangle'));
  }
}

/** What a phone does in the hand. Only some can. */
export function buzz(what: 'hit' | 'struck' | 'out', force: number): void {
  navigator.vibrate?.(what === 'out' ? [160, 60, 160] : Math.round((what === 'hit' ? 12 : 30) + force * (what === 'hit' ? 30 : 110)));
}
