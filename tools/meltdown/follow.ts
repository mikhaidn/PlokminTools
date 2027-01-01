/** Playing a recorded way up: a hand that moves no faster than a thumb. */
import { TICK, type Aim } from './swing.ts';

/** Where the hand goes, and for how many ticks. */
export type Move = readonly [x: number, y: number, ticks: number];
/** Metres per second. */
export const HAND = 12;

/** Where the hand is `seconds` later. */
export function follow(hand: Aim, [x, y]: Move, seconds = TICK): Aim {
  const [dx, dy] = [x - hand.x, y - hand.y];
  const far = Math.hypot(dx, dy);
  const most = HAND * seconds;
  return far <= most ? { x, y } : { x: hand.x + (dx / far) * most, y: hand.y + (dy / far) * most };
}
