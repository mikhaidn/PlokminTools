/** Courtyard sounds: steel through the air, straw, wood and china. */
import type { CueKind } from '../../src/motion/protocol.ts';
import { noise, tone } from '../../src/motion/synth.ts';
import type { GameEvent } from './game.ts';

export function play(sound: GameEvent['kind']): void {
  switch (sound) {
    case 'count':
      return tone(440, 438, 0.14, 0.25, 'triangle');
    case 'go':
      return gong(196);
    case 'throw':
      return noise(3200, 0.12, 0.35);
    case 'hit':
      noise(420, 0.12, 1.3);
      return tone(190, 90, 0.12, 0.5, 'triangle');
    case 'bullseye':
      noise(420, 0.12, 1.3);
      return tone(988, 980, 0.3, 0.2, 'triangle');
    case 'daruma':
      noise(500, 0.1, 1.2);
      [784, 1047, 1319].forEach((f, i) => setTimeout(() => tone(f, f, 0.22, 0.18, 'triangle'), i * 70));
      return;
    case 'cat':
      noise(4200, 0.35, 0.9);
      return tone(620, 210, 0.5, 0.25, 'triangle');
    case 'wall':
      return noise(900, 0.06, 0.5);
    case 'beaten':
      return tone(2100, 1700, 0.12, 0.12, 'triangle');
    case 'rush':
      [660, 880].forEach((f, i) => setTimeout(() => tone(f, f, 0.2, 0.2, 'triangle'), i * 110));
      return;
    case 'end':
      return gong(147);
  }
}

function gong(f: number): void {
  tone(f, f * 0.98, 1.4, 0.4);
  tone(f * 2.4, f * 2.36, 0.9, 0.14);
  noise(f * 3, 0.2, 0.5);
}

/** The star leaving, and what became of it, in the hand that threw it. Not every phone can buzz, so leaving is heard as well. */
export function feel(kind: CueKind | 'throw'): void {
  if (kind === 'throw') noise(3200, 0.14, 0.6);
  const buzz: Partial<Record<typeof kind, number | number[]>> = { throw: 18, hit: [0, 30, 40], strike: [0, 40, 40, 40, 90], struck: 220 };
  if (buzz[kind]) navigator.vibrate?.(buzz[kind]);
}
