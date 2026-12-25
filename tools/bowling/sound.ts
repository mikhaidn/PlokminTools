/** Alley sounds: a heavy ball rumbling down the wood, and maple pins that plonk. */
import type { CueKind } from '../../src/motion/protocol.ts';
import { noise, rumble, tone } from '../../src/motion/synth.ts';
import type { GameEvent } from './game.ts';
import { BALL_R, HEAD_PIN } from './pins.ts';

/** A hollow knock on wood: a low note that dies at once, its overtone, and the tap itself. */
function plonk(note: number, volume: number): void {
  tone(note, note * 0.82, 0.17, volume);
  tone(note * 2.7, note * 2.5, 0.06, volume * 0.45, 'triangle');
  noise(note * 3, 0.04, volume * 1.5);
}

/** `speed` is the ball's, in metres a second. `first` is the first pin it knocks over, which has the ball's weight behind it. */
export function play(sound: GameEvent['kind'], speed: number, first: boolean): void {
  switch (sound) {
    case 'roll':
      // Set down on the boards, then rolling all the way to the pins.
      tone(150, 65, 0.22, 0.5);
      return rumble(240, HEAD_PIN / speed, 0.8, speed / (2 * Math.PI * BALL_R));
    case 'pin': {
      if (first) {
        tone(170, 62, 0.32, 0.5);
        noise(260, 0.25, 0.8);
      }
      const note = 290 + Math.random() * 140;
      plonk(note, 0.22);
      // It lands a moment later.
      setTimeout(() => plonk(note * 0.75, 0.13), 180 + Math.random() * 260);
      return;
    }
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
