import { expect, it } from 'vitest';
import { climbed, fresh, read, toppedOut } from './progress.ts';

it('opens the next floor and keeps the quickest try', () => {
  let p = climbed(fresh(3), 'rigger', 0, 200);
  expect(p).toMatchObject({ open: 2, runs: { rigger: { best: [200, null, null] } } });
  p = climbed(p, 'rigger', 0, 250);
  expect(p.runs.rigger.best[0]).toBe(200);
  p = climbed(climbed(climbed(p, 'rigger', 0, 150), 'rigger', 1, 90), 'rigger', 2, 80);
  expect(p).toMatchObject({ open: 3, runs: { rigger: { best: [150, 90, 80] } } });
});

it('keeps times apart for each fighter, and opens floors for both', () => {
  const p = toppedOut(climbed(climbed(fresh(3), 'rigger', 0, 200), 'glazier', 1, 90), 'glazier', 4, 700);
  expect(p.open).toBe(3);
  expect(p.runs).toEqual({ rigger: { best: [200, null, null], tower: null }, glazier: { best: [null, 90, null], tower: { falls: 4, ticks: 700 } } });
});

it('prefers fewer accidents, and then less time', () => {
  let p = toppedOut(fresh(3), 'rigger', 40, 9000);
  p = toppedOut(p, 'rigger', 41, 100);
  expect(p.runs.rigger.tower).toEqual({ falls: 40, ticks: 9000 });
  p = toppedOut(p, 'rigger', 40, 8000);
  expect(p.runs.rigger.tower).toEqual({ falls: 40, ticks: 8000 });
});

it('reads back what it kept, and shrugs at anything else', () => {
  const p = { ...toppedOut(climbed(fresh(3), 'glazier', 1, 70), 'rigger', 2, 900), who: 'glazier' as const };
  expect(read(JSON.stringify(p), 3)).toEqual(p);
  for (const odd of [null, '', '{', '7', '"x"', '{"open":-4,"best":{"0":1},"tower":{"falls":"none"}}', '{"who":"sandbag","runs":{"glazier":7}}']) expect(read(odd, 3)).toEqual(fresh(3));
  // Floors that were added since, and some that were taken away.
  expect(read(JSON.stringify(p), 5).runs.glazier.best).toEqual([null, 70, null, null, null]);
  expect(read('{"open":9,"runs":{}}', 3).open).toBe(3);
});

it('takes over what was kept before there was a Glazier, and a floor under the last one', () => {
  const best = Array.from({ length: 12 }, (_, i) => 100 + i);
  const p = read(JSON.stringify({ open: 12, best, tower: { falls: 9, ticks: 5000 } }), 13);
  expect(p).toMatchObject({ open: 13, who: 'rigger' });
  expect(p.runs.rigger).toEqual({ best: [...best.slice(0, 11), null, 111], tower: { falls: 9, ticks: 5000 } });
  expect(read('{"open":4,"best":[1,2,3],"tower":null}', 13).open).toBe(4);
});
