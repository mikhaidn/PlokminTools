import { expect, it } from 'vitest';
import { climbed, fresh, read, toppedOut } from './progress.ts';

it('opens the next floor and keeps the quickest try', () => {
  let p = climbed(fresh(3), 0, 200);
  expect(p).toMatchObject({ open: 2, best: [200, null, null] });
  p = climbed(p, 0, 250);
  expect(p.best[0]).toBe(200);
  p = climbed(climbed(climbed(p, 0, 150), 1, 90), 2, 80);
  expect(p).toMatchObject({ open: 3, best: [150, 90, 80] });
});

it('prefers fewer accidents, and then less time', () => {
  let p = toppedOut(fresh(3), 40, 9000);
  p = toppedOut(p, 41, 100);
  expect(p.tower).toEqual({ falls: 40, ticks: 9000 });
  p = toppedOut(p, 40, 8000);
  expect(p.tower).toEqual({ falls: 40, ticks: 8000 });
});

it('reads back what it kept, and shrugs at anything else', () => {
  const p = toppedOut(climbed(fresh(3), 1, 70), 2, 900);
  expect(read(JSON.stringify(p), 3)).toEqual(p);
  for (const odd of [null, '', '{', '7', '"x"', '{"open":-4,"best":{"0":1},"tower":{"falls":"none"}}']) expect(read(odd, 3)).toEqual(fresh(3));
  // Floors that were added since, and some that were taken away.
  expect(read(JSON.stringify(p), 5).best).toEqual([null, 70, null, null, null]);
  expect(read('{"open":9,"best":[]}', 3).open).toBe(3);
});
