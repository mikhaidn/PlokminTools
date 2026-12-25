/** Lake sounds: line off a reel, plops, clicks, and a creaking rod. */
import type { CueKind } from '../../src/motion/protocol.ts';
import { noise, tone } from '../../src/motion/synth.ts';
import type { GameEvent } from './lake.ts';

const notes = (list: readonly number[], gap: number, volume = 0.18) => list.forEach((f, i) => setTimeout(() => tone(f, f, 0.25, volume, 'triangle'), i * gap));

export function play(sound: GameEvent['kind']): void {
  switch (sound) {
    case 'cast':
      return noise(2400, 0.5, 0.5);
    case 'splash':
      tone(520, 140, 0.12, 0.3);
      return noise(900, 0.25, 0.6);
    case 'nibble':
      return tone(700, 520, 0.05, 0.12);
    case 'bite':
      tone(300, 90, 0.22, 0.5);
      return noise(600, 0.35, 0.9);
    case 'hook':
      return tone(220, 520, 0.16, 0.25, 'triangle');
    case 'run':
      return noise(3200, 0.45, 0.35);
    case 'snap':
      noise(4200, 0.09, 1);
      return tone(900, 120, 0.25, 0.3, 'sawtooth');
    case 'loose':
    case 'missed':
      return tone(300, 180, 0.25, 0.2, 'triangle');
    case 'land':
      noise(800, 0.4, 0.7);
      return notes([523, 659, 784], 80);
    case 'legend':
      return notes([147, 139, 147, 110], 260, 0.4);
    case 'begin':
      return notes([392, 784], 140);
    case 'end':
      return notes([784, 587, 392], 170);
    case 'in':
      return;
  }
}

/** What the hand feels. Not every phone can buzz, so what matters is heard as well. */
export function feel(kind: CueKind | 'hold' | 'cast' | 'click'): void {
  if (kind === 'cast') noise(2400, 0.4, 0.8);
  if (kind === 'click') noise(3600, 0.02, 0.5);
  if (kind === 'strike') tone(988, 660, 0.3, 0.45, 'triangle');
  if (kind === 'struck') tone(330, 220, 0.25, 0.4, 'triangle');
  const buzz: Partial<Record<typeof kind, number | number[]>> = { hold: 12, cast: 40, click: 6, hit: 25, strike: [90, 40, 90, 40, 90], struck: [40, 30, 40, 30, 40], block: 30, miss: 160, clash: [40, 60, 40, 60, 160] };
  if (buzz[kind]) navigator.vibrate?.(buzz[kind]);
}
