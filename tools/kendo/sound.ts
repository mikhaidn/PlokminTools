/** Dojo sounds: bamboo on bamboo, bamboo on armour, a shout to begin. */
import type { CueKind } from '../../src/motion/protocol.ts';
import { noise, tone } from '../../src/motion/synth.ts';
import type { GameEvent } from './rules.ts';

export function play(sound: GameEvent['kind']): void {
  switch (sound) {
    case 'ready':
      return tone(196, 190, 0.35, 0.12, 'triangle');
    case 'begin':
      tone(392, 380, 0.1, 0.25, 'triangle');
      return tone(784, 760, 0.3, 0.2, 'triangle');
    case 'raise':
      return noise(700, 0.18, 0.12);
    case 'cut':
      return noise(1300, 0.16, 0.5);
    case 'block':
      noise(2600, 0.05, 1.2);
      return tone(900, 500, 0.07, 0.35, 'square');
    case 'clash':
      noise(3200, 0.07, 1.4);
      tone(1100, 620, 0.1, 0.35, 'square');
      return tone(740, 420, 0.16, 0.25, 'square');
    case 'hit':
      noise(900, 0.12, 1.6);
      return tone(260, 70, 0.22, 0.8);
    case 'show':
      return tone(620, 600, 0.06, 0.25, 'square');
    case 'slice':
      noise(3000, 0.09, 1);
      return tone(520, 180, 0.12, 0.5);
    case 'fault':
      return tone(180, 110, 0.22, 0.2, 'triangle');
  }
}

/** The phone answers in the hand of whoever it happened to. */
export function feel(kind: CueKind): void {
  if (kind === 'hit' || kind === 'block' || kind === 'clash') play(kind);
  if (kind === 'struck' || kind === 'miss') play('fault');
  buzz(kind);
}

export function buzz(kind: CueKind): void {
  navigator.vibrate?.(kind === 'hit' ? 60 : kind === 'struck' ? [120, 40, 120] : kind === 'miss' ? 15 : 30);
}
