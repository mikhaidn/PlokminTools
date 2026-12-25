/** Alley sounds: a ball rumbling down the wood, and maple pins. */
import type { CueKind } from '../../src/motion/protocol.ts';
import { noise, tone } from '../../src/motion/synth.ts';
import type { GameEvent } from './game.ts';

export function play(sound: GameEvent['kind']): void {
  switch (sound) {
    case 'roll':
      tone(90, 60, 0.18, 0.5);
      return noise(140, 2.6, 1.4);
    case 'pin':
      noise(1700 + Math.random() * 900, 0.09, 0.9);
      return tone(820 + Math.random() * 300, 520, 0.08, 0.16, 'triangle');
    case 'gutter':
      return tone(150, 70, 0.35, 0.4, 'triangle');
    case 'strike':
      [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, f, 0.28, 0.2, 'triangle'), i * 85));
      return;
    case 'spare':
      [523, 784].forEach((f, i) => setTimeout(() => tone(f, f, 0.25, 0.18, 'triangle'), i * 95));
      return;
    case 'done':
    case 'end':
      return tone(392, 390, 0.4, 0.15, 'triangle');
  }
}

/** Ready to swing, letting go, and what the ball then did, in the hand that threw it. Not every phone can buzz, so the first two are heard as well. */
export function feel(kind: CueKind | 'tap' | 'set' | 'throw'): void {
  if (kind === 'set') tone(988, 980, 0.12, 0.35, 'triangle');
  if (kind === 'throw') noise(300, 0.25, 0.8);
  const buzz: Partial<Record<typeof kind, number | number[]>> = { tap: 12, set: 35, throw: 45, hit: [30, 30, 50], miss: 150, strike: [60, 50, 60, 50, 180] };
  if (buzz[kind]) navigator.vibrate?.(buzz[kind]);
}
