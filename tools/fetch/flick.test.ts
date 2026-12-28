import { expect, it } from 'vitest';
import { flickFrom } from './flick.ts';

const swipe = (x: number, y: number, ms = 200, bow = 0) => Array.from({ length: 9 }, (_, i) => ({ t: (i / 8) * ms, x: 100 + (x * i) / 8 + bow * Math.sin((i / 8) * Math.PI), y: 400 - (y * i) / 8 }));

it('goes where the finger goes, and as hard', () => {
  const straight = flickFrom(swipe(0, 200), 300)!;
  expect(straight.aim).toBeCloseTo(0);
  expect(flickFrom(swipe(90, 200), 300)!.aim).toBeGreaterThan(0.4);
  expect(flickFrom(swipe(0, 200, 90), 300)!.power).toBeGreaterThan(straight.power);
});
it('bends the way the swipe does', () => {
  expect(flickFrom(swipe(0, 200, 200, -40), 300)!.curve).toBeGreaterThan(0.3);
  expect(flickFrom(swipe(0, 200, 200, 40), 300)!.curve).toBeLessThan(-0.3);
});
it('isn’t a tap, or a swipe back or across', () => {
  expect(flickFrom(swipe(2, 4), 300)).toBeNull();
  expect(flickFrom(swipe(0, -200), 300)).toBeNull();
  expect(flickFrom(swipe(200, 20), 300)).toBeNull();
});
