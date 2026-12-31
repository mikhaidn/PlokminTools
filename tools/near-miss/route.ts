/** A way up a floor as text: what the hands do, a letter for every four ticks. */
import { bit, REST, type Button, type Pad } from '../topping-out/rules.ts';

export const STEP = 4;
const D = Math.SQRT1_2;
/** The stick, and what is pressed with it. */
export const KEYS: Readonly<Record<string, readonly [x: number, y: number, b?: Button]>> = {
  '.': [0, 0], l: [-1, 0], r: [1, 0], d: [0, -1],
  j: [0, 0, 'jump'], L: [-1, 0, 'jump'], R: [1, 0, 'jump'],
  '<': [-1, 0, 'shield'], '>': [1, 0, 'shield'], '^': [0, 1, 'shield'], '{': [-D, -D, 'shield'], '}': [D, -D, 'shield'],
  w: [0, 1, 'special'], q: [-D, D, 'special'], e: [D, D, 'special'], a: [-1, 0, 'special'], s: [1, 0, 'special'],
  x: [0, 0, 'special'], z: [0, 0, 'hit'],
  // Only for steering the torch.
  t: [-D, D], y: [D, D],
};
export function padOf(key: string): Pad {
  const [x, y, b] = KEYS[key]!;
  return { ...REST, x, y, b: b ? bit(b) : 0 };
}
