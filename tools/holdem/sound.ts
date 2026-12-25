/** Card-room sounds, after The Parlor's: paper on felt, chips, a knock on the table. */
import { noise, tone } from '../../src/motion/synth.ts';
import type { Table } from './table.ts';

type Sound = 'deal' | 'card' | 'chips' | 'knock' | 'fold' | 'turn' | 'win';

const after = (ms: number, play: () => void) => void setTimeout(play, ms);

export function play(sound: Sound): void {
  switch (sound) {
    case 'deal':
      for (let i = 0; i < 6; i++) after(i * 70, () => noise(2100, 0.05, 0.5));
      return;
    case 'card':
      noise(1900, 0.07, 0.8);
      return tone(150, 85, 0.07, 0.3);
    case 'chips':
      for (let i = 0; i < 3; i++) after(i * 45, () => tone(2600 + Math.random() * 900, 2300, 0.05, 0.09, 'triangle'));
      return;
    case 'knock':
      for (const ms of [0, 130]) after(ms, () => tone(190, 110, 0.07, 0.5));
      return;
    case 'fold':
      return noise(1100, 0.11, 0.5);
    case 'turn':
      return tone(784, 780, 0.22, 0.25, 'triangle');
    case 'win':
      [523, 659, 784].forEach((f, i) => after(i * 90, () => tone(f, f, 0.4, 0.15)));
      return;
  }
}

/** What one step at the table sounds like. */
export function soundOf(before: Table, now: Table): Sound | null {
  if (now.phase === 'over' && before.phase !== 'over') return 'win';
  if (now.hand > before.hand) return 'deal';
  if (now.board.length > before.board.length) return 'card';
  if (now.turnNo === before.turnNo && now.phase === before.phase) return null;
  const was = before.turn;
  switch (was === null ? null : now.players[was]?.deed) {
    case 'fold':
      return 'fold';
    case 'check':
      return 'knock';
    case 'call':
    case 'bet':
    case 'raise':
    case 'allin':
      return 'chips';
    default:
      return null;
  }
}
