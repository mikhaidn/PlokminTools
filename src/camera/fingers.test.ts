import { expect, it } from 'vitest';
import { isOpen, stretch, type Joint } from './fingers.ts';

/** A hand with its wrist at 0, knuckles 9 cm up, and fingertips this many times as far. */
const hand = (tips: number): Joint[] =>
  Array.from({ length: 21 }, (_, n) => {
    if (n < 5) return { x: 0.01 * n, y: 0, z: 0 };
    const part = (n - 5) % 4;
    const y = 0.09 * (1 + ((tips - 1) * part) / 3);
    return { x: 0, y: y * 0.8, z: y * 0.6 };
  });

it('tells an open hand from a fist, and says nothing about one in between', () => {
  expect(stretch(hand(1.8))).toBeCloseTo(1.8);
  expect(isOpen(hand(1.8))).toBe(true);
  expect(isOpen(hand(0.85))).toBe(false);
  expect(isOpen(hand(1.4))).toBeNull();
  expect(isOpen([])).toBeNull();
});
