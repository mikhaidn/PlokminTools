/** Mini golf sounds: a solid tock off the putter, wood for the kerbs, and a ball rattling into its cup. */
import type { CueKind } from '../../src/motion/protocol.ts';
import { noise, rolling, tone } from '../../src/motion/synth.ts';
import type { GameEvent } from './game.ts';

/** The ball's own weight under any knock: a low note that dies at once. */
const thud = (volume: number) => tone(165, 80, 0.14, volume);

/** `force` is what the event brings: a putt's power, or the speed of a knock in metres a second. */
export function play({ kind, force }: Pick<GameEvent, 'kind' | 'force'>): void {
  const hard = Math.min(1, force / 2.5);
  switch (kind) {
    case 'putt':
      tone(520, 400, 0.07, 0.25 + 0.35 * force, 'triangle');
      noise(1500, 0.03, 0.5 + force);
      return thud(0.3 + 0.4 * force);
    case 'wall':
      tone(250, 190, 0.1, 0.06 + 0.4 * hard);
      noise(700, 0.04, 0.1 + 0.9 * hard);
      return thud(0.45 * hard);
    case 'post':
      tone(230, 420, 0.16, 0.15 + 0.3 * hard, 'triangle');
      return thud(0.4 * hard);
    case 'lip':
      return tone(330, 300, 0.05, 0.25, 'triangle');
    case 'cup':
      // Over the edge, then from side to side, each knock softer and closer to the last.
      [0, 90, 165, 225, 270].forEach((ms, i) =>
        setTimeout(() => {
          tone(300 - i * 12, 190, 0.11, 0.42 * 0.68 ** i);
          tone(860 - i * 30, 800, 0.04, 0.16 * 0.68 ** i, 'triangle');
          if (!i) thud(0.5);
        }, ms),
      );
      return;
    case 'splash':
      tone(190, 420, 0.13, 0.3);
      noise(520, 0.55, 1);
      setTimeout(() => tone(260, 560, 0.09, 0.16), 170);
      return;
    case 'holed':
      [523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, f, 0.28, 0.17, 'triangle'), 380 + i * 90));
      return;
    case 'picked':
      return tone(220, 150, 0.35, 0.25, 'triangle');
    case 'hole':
    case 'end':
      return tone(392, 390, 0.4, 0.15, 'triangle');
  }
}

/** One for holing the first putt, on top of the rest. */
export const fanfare = (): void => [784, 988, 1175, 1568, 1175, 1568].forEach((f, i) => setTimeout(() => tone(f, f, 0.32, 0.18, 'triangle'), 750 + i * 110));

const roll = rolling();
/** Call it all the time with the speed of the fastest ball: a low murmur on the felt that sinks as it slows. */
export function murmur(speed: number): void {
  roll(110 + 130 * Math.min(1, speed / 3), 0.55 * Math.min(1, speed / 2.5) ** 1.2);
}

/** What the hand feels. Not every phone can buzz, so what asks for an answer is heard as well. */
export function feel(kind: CueKind | 'tap' | 'turn' | 'lock' | 'unlock' | 'no' | 'putt'): void {
  if (kind === 'turn') [659, 880].forEach((f, i) => setTimeout(() => tone(f, f, 0.14, 0.3, 'triangle'), i * 110));
  if (kind === 'unlock') tone(784, 700, 0.12, 0.3, 'triangle');
  if (kind === 'no') tone(196, 180, 0.16, 0.35, 'triangle');
  if (kind === 'lock') tone(1175, 1170, 0.14, 0.35, 'triangle');
  if (kind === 'putt') {
    noise(1500, 0.03, 0.8);
    thud(0.5);
  }
  const buzz: Partial<Record<typeof kind, number | number[]>> = { tap: 12, turn: [30, 60, 30], lock: [25, 40, 25], unlock: 25, no: 90, putt: 40, hit: 20, miss: 150, strike: [60, 50, 60, 50, 180] };
  if (buzz[kind]) navigator.vibrate?.(buzz[kind]);
}
