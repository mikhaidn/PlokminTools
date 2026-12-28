import { expect, it } from 'vitest';
import { apart, basketOf, COURSE, inWater, lengthOf, onLine, targetFrom } from './course.ts';

it.each(COURSE.map((h) => [h.name, h] as const))('%s can be played', (_, h) => {
  const [tee, basket] = [h.line[0]!, basketOf(h)];
  expect(inWater(h, tee, 1) || inWater(h, basket, 1)).toBe(false);
  for (const t of h.trees) {
    expect(apart(t, tee)).toBeGreaterThan(5);
    expect(apart(t, basket)).toBeGreaterThan(4);
    expect(inWater(h, t)).toBe(false);
  }
  expect(lengthOf(h)).toBeGreaterThan(h.par === 3 ? 40 : 90);
  expect(lengthOf(h)).toBeLessThan(h.par === 3 ? 76 : 120);
});

it('aims at the corner first, and at the basket once it is past', () => {
  const corner = COURSE[3]!;
  expect(targetFrom(corner, { x: 0, z: 0 })).toEqual(corner.line[1]);
  expect(targetFrom(corner, { x: 2, z: 58 })).toEqual(basketOf(corner));
  expect(targetFrom(COURSE[0]!, { x: 0, z: 0 })).toEqual(basketOf(COURSE[0]!));
});

it('finds the nearest place on the way', () => {
  expect(onLine([{ x: 0, z: 0 }, { x: 0, z: 10 }, { x: 10, z: 10 }], { x: 5, z: 12 })).toEqual({ x: 5, z: 10 });
});
