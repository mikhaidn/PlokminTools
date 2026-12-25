import { describe, expect, it } from 'vitest';
import { IDENTITY } from './quat.ts';
import { alike, middle, rateBefore, TakeFinder, topRate, type Take } from './takes.ts';

const at60 = (rates: readonly number[]): Take => rates.map((rate, i) => ({ t: i * 16, rate, q: IDENTITY }));
const still = (ms: number) => Array<number>(Math.round(ms / 16)).fill(5);
const hump = (top: number) => [0.3, 0.7, 1, 0.7, 0.3].map((k) => k * top);

describe('TakeFinder', () => {
  it('cuts out each movement with the stillness before it', () => {
    const finder = new TakeFinder();
    const takes = at60([...still(2000), ...hump(400), ...still(200), ...hump(900), ...still(1500), ...hump(700), ...still(700)]).flatMap((s) => [finder.feed(s)].filter((t) => t !== null));
    expect(takes.map(topRate)).toEqual([900, 700]);
    expect(takes[0]!.findIndex((s) => s.rate > 100) * 16).toBeGreaterThan(600);
    expect(rateBefore(takes[0]!)).toBe(400);
    expect(rateBefore(takes[1]!)).toBe(0);
  });

  it('doesn’t wait for ever for a restless hand', () => {
    const finder = new TakeFinder();
    expect(at60(Array<number>(1000).fill(200)).filter((s) => finder.feed(s)).length).toBeGreaterThan(1);
  });
});

it('finds the middle, and leaves out what was much gentler', () => {
  expect(middle([5, 1, 3])).toBe(3);
  expect(middle([4, 1, 3, 2])).toBe(2.5);
  expect(middle([])).toBe(0);
  expect(alike([900, 300, 700], (v) => v)).toEqual([900, 700]);
});
