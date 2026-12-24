import { expect, it } from 'vitest';
import { axisAngle } from './quat.ts';
import { Stance } from './stance.ts';

/** Pointing `degrees` to the right of straight ahead. */
const pointing = (degrees: number) => axisAngle([0, 0, 1], (-degrees * Math.PI) / 180);

it('needs a side to be held, and rides out a swing through the middle', () => {
  const s = new Stance();
  expect(s.update(pointing(60), 0)).toBe(false);
  expect(s.update(pointing(60), 200)).toBe(true);
  expect(s.side).toBe(1);
  // A follow-through to the left and back again.
  for (const [ms, deg] of [[220, 0], [240, -80], [300, -90], [380, -60], [400, 60]] as const) expect(s.update(pointing(deg), ms)).toBe(false);
  expect(s.side).toBe(1);
  s.update(pointing(-70), 1000);
  expect(s.update(pointing(-70), 1200)).toBe(true);
  expect(s.side).toBe(-1);
  s.update(pointing(5), 2000);
  expect(s.update(pointing(5), 2200)).toBe(true);
  expect(s.side).toBeNull();
});

it('takes a racket held upright as no side at all', () => {
  const s = new Stance();
  s.update(axisAngle([1, 0, 0], Math.PI / 2), 0);
  expect(s.update(axisAngle([1, 0, 0], Math.PI / 2), 500)).toBe(false);
  expect(s.side).toBeNull();
});
