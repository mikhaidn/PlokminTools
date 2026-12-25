/** Theatre sounds: thin steel, boards, a trapdoor, a drum in the pit, and a house that is easily pleased. */
import { noise, rumble, tone } from '../../src/motion/synth.ts';
import type { PlayEvent } from './rules.ts';
import type { Feeling } from './wire.ts';

function applause(seconds: number, volume: number): void {
  for (let i = 0; i < seconds * 22; i++) setTimeout(() => noise(1100 + Math.random() * 1500, 0.05, volume * (0.4 + Math.random() * 0.6)), Math.random() * seconds * 1000);
}
const steel = (pitch: number, volume: number) => {
  tone(pitch, pitch * 0.985, 0.32, volume * 0.5, 'triangle');
  tone(pitch * 2.76, pitch * 2.7, 0.2, volume * 0.28);
  noise(5200, 0.04, volume * 1.4);
};

export function play({ kind, power }: Pick<PlayEvent, 'kind' | 'power'>): void {
  switch (kind) {
    case 'ready':
      // The three knocks before a curtain goes up.
      return [0, 330, 660].forEach((ms) => setTimeout(() => (noise(170, 0.12, 1.6), tone(120, 62, 0.14, 0.5)), ms));
    case 'go':
      tone(523, 520, 0.4, 0.16, 'triangle');
      return tone(784, 780, 0.4, 0.14, 'triangle');
    case 'jump':
      return tone(210, 400, 0.09, 0.1, 'triangle');
    case 'land':
      return noise(210, 0.07, 0.3 + power * 0.7);
    case 'roll':
      return noise(320, 0.2, 0.5);
    case 'lunge':
    case 'swish':
      return noise(1500 + power * 500, 0.09, 0.35);
    case 'toss':
      noise(1900, 0.14, 0.5);
      return tone(620, 920, 0.12, 0.08, 'triangle');
    case 'clash':
      return steel(1180 + Math.random() * 160, 0.18 + power * 0.5);
    case 'beat':
      steel(1480, 0.7);
      return tone(300, 760, 0.16, 0.16, 'triangle');
    case 'clang':
      return steel(880, 0.12 + power * 0.3);
    case 'pick':
      return tone(980, 1460, 0.08, 0.14, 'triangle');
    case 'knock':
      noise(420, 0.14, 1.2);
      return tone(230, 80, 0.16, 0.4);
    case 'touch':
      steel(1760, 0.5);
      tone(392, 390, 0.5, 0.2, 'triangle');
      return tone(587, 584, 0.5, 0.18, 'triangle');
    case 'trap':
      noise(260, 0.16, 1.3);
      return tone(640, 150, 0.34, 0.16, 'triangle');
    case 'thud':
      return noise(130, 0.16, 1.3);
    case 'enter':
      return tone(1300, 420, 0.42, 0.06, 'triangle');
    case 'cross':
      rumble(420, 0.4, 0.5, 14);
      return applause(0.7, 0.16);
    case 'win':
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, f * 0.996, 0.6, 0.14, 'triangle'), i * 110));
      return applause(2.4, 0.4);
    case 'bear':
      rumble(190, 1.1, 2.2, 21);
      return tone(120, 58, 1, 0.45, 'sawtooth');
  }
}

/** What a phone does in the hand. Only some can. */
export function buzz(what: Feeling): void {
  navigator.vibrate?.(what === 'touched' ? [90, 50, 130] : what === 'hit' ? 45 : 18);
}
