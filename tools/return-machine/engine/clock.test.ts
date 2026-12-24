import { expect, it } from 'vitest';
import { ClockSync } from './clock.ts';

it('trusts the quickest round trip over congested ones', () => {
  const c = new ClockSync();
  expect(c.ready).toBe(false);
  // The remote clock is 5000 ahead. A congested reply comes back lopsided.
  c.add(100, 5000 + 105, 260);
  expect(c.toRemote(0)).toBeCloseTo(4925);
  c.add(300, 5000 + 304, 308);
  c.add(400, 5000 + 480, 500);
  expect(c.ready).toBe(true);
  expect(c.rtt).toBe(8);
  expect(c.toRemote(1000)).toBe(6000);
});

it('forgets old samples, so a drifting clock is followed', () => {
  const c = new ClockSync(2);
  c.add(0, 100, 2);
  c.add(10, 200, 20);
  c.add(30, 220, 40);
  expect(c.rtt).toBe(10);
});
