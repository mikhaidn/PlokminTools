/** For the tests of computer players: a hand that somebody listens to, and dice that always fall the same way. */
import type { ComGame, ComHand, Roll, Skill } from './com.ts';
import type { PadOut } from './gamepad.ts';
import { random } from './random.ts';

export function dice(seed: number): Roll {
  let state = seed;
  return () => {
    const { value, next } = random(state);
    state = next;
    return value;
  };
}
/** Seats a computer player. Whatever it does goes to `hears`, and the rest goes nowhere. */
export function seated(game: ComGame, seat: number, skill: Skill, hears: Partial<PadOut>): ComHand {
  const nothing = () => undefined;
  return game({ act: nothing, swing: nothing, aim: nothing, tell: nothing, shake: nothing, ...hears }, () => seat, skill);
}
export const mean = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0) / list.length;
