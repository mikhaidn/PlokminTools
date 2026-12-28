import { expect, it } from 'vitest';
import { adviceFor, aimOf, aimText, fingersText, grabText, offText, stepOf, usualOf, type Live, type Thrown } from './coach.ts';

const thrown = (lean: number, peak = 9): Thrown => ({ lean, power: 0.5, peak, far: 30, off: 0 });
const live = (changes: Partial<Live> = {}): Live => ({ holds: false, near: false, stretch: 1.8, lean: 0, locked: false, ...changes });

it('a body that sways a little still aims straight', () => {
  expect([-0.05, 0.05].map(aimOf).map(Math.abs)).toEqual([0, 0]);
  expect(aimOf(0.4)).toBeCloseTo(0.48, 1);
  expect([aimOf(2), aimOf(-2)]).toEqual([1, -1]);
});

it('learns a normal throw from a few, and one odd one doesn’t matter', () => {
  expect(usualOf([9, 10])).toBeNull();
  expect(usualOf([9, 10, 31])).toBe(10);
  expect(usualOf([30, 30, 6, 7, 6, 8, 6])).toBe(6);
  expect(usualOf([1, 1, 1])).toBe(5);
});

it('says which side they go to, and why', () => {
  expect(adviceFor([])).toContain('After 3 more');
  expect(adviceFor([-0.3, -0.35, -0.3, 0].map((l) => thrown(l)))).toMatch(/go left because your body was about 15 cm left/);
  expect(adviceFor([0.3, 0.35, 0.3].map((l) => thrown(l)))).toContain('go right');
  expect(adviceFor([0.02, -0.03, 0.05].map((l) => thrown(l)))).toContain('You throw straight');
  expect(adviceFor([0.4, -0.4, 0.4, -0.4].map((l) => thrown(l)))).toContain('both sides');
  expect([0.3, -4.2, 3].map(offText)).toEqual(['Straight', '4 m left of the line', '3 m right of the line']);
});

it('says what the camera sees now', () => {
  expect([1.8, 1.4, 0.9, null].map(fingersText)).toEqual(['Hand open', 'Hand half closed', 'Hand closed', 'Fingers not found']);
  expect(grabText(live({ near: true }))).toBe('At a disc. Hand open');
  expect(grabText(live())).toContain('circles');
  expect(aimText(live({ holds: true, lean: -0.4, locked: true }))).toBe('20 cm to the left, locked');
  expect([live(), live({ holds: true }), live({ holds: true, locked: true })].map(stepOf)).toEqual(['grab', 'aim', 'throw']);
});
