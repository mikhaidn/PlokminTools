import { expect, it } from 'vitest';
import { random } from '../../src/motion/random.ts';
import { Director, stagingsOf, type Slot } from './director.ts';

const seeded = (seed: number) => () => {
  const { value, next } = random(seed);
  seed = next;
  return value;
};
const SLOTS: Slot[] = ['throw', 'approach', 'hit', 'boom', 'strike', 'spare', 'nice', 'gutter', 'split', 'shrug'];

it('never stages a moment the same way twice in a row, and gets round to everything', () => {
  for (let seed = 1; seed <= 20; seed++) {
    const director = new Director(seeded(seed));
    for (const slot of SLOTS) {
      const picks = Array.from({ length: 30 }, () => director.pick(slot));
      picks.forEach((p, i) => i && expect(p, slot).not.toBe(picks[i - 1]));
      expect(new Set(picks).size, slot).toBe(stagingsOf(slot).length);
    }
  }
});

it('makes every game different', () => {
  const game = (seed: number) => {
    const director = new Director(seeded(seed));
    return SLOTS.map((slot) => director.pick(slot)).join();
  };
  expect(new Set(Array.from({ length: 40 }, (_, seed) => game(seed))).size).toBeGreaterThan(36);
});

it('copes with chance at its ends', () => {
  for (const edge of [0, 0.999999999]) {
    const director = new Director(() => edge);
    for (const slot of SLOTS) for (let i = 0; i < 5; i++) expect(stagingsOf(slot)).toContain(director.pick(slot));
  }
});
