import { expect, it } from 'vitest';
import type { Game } from './games.ts';
import { arrange } from './layout.ts';
import * as R from './room.ts';

const games = ['a', 'b', 'c', 'd', 'e'].map((slug) => ({ slug }) as Game);
const full = Array.from({ length: 8 }).reduce<R.Room>((r, _, n) => R.enter(r, n, `P${n}`), R.emptyRoom('a'));

it('keeps everybody on the screen, and apart, wherever they stand', () => {
  for (const pick of ['a', 'c', 'e']) {
    const { folk } = arrange({ ...full, pick }, games);
    const xs = [...folk.values()].map((s) => s.x);
    expect(Math.min(...xs)).toBeGreaterThan(80);
    expect(Math.max(...xs)).toBeLessThan(1520);
    expect(Math.min(...xs.slice(1).map((x, i) => x - xs[i]!))).toBeGreaterThan(160);
  }
});

it('puts voters at their game, and the undecided at the door', () => {
  let r = R.setVoting(full, true);
  for (const n of [0, 1, 2]) r = R.choose(r, n, 'b');
  r = R.choose(r, 3, 'd');
  const { worlds, folk, ahead } = arrange(r, games);
  expect(ahead).toBe('b');
  expect(worlds.get('b')!.width).toBeCloseTo(worlds.get('a')!.width * 1.5);
  const { x, width } = worlds.get('b')!;
  for (const n of [0, 1, 2]) expect(Math.abs(folk.get(n)!.x - (x + width / 2))).toBeLessThan(width / 2);
  expect(folk.get(7)).toMatchObject({ at: null });
});

it('keeps the queue at the door apart from the voters beside it', () => {
  for (let voters = 0; voters <= 8; voters++) {
    let r = R.setVoting(full, true);
    for (let n = 0; n < voters; n++) r = R.choose(r, n, 'e');
    const { folk } = arrange(r, games);
    const xs = [...folk.values()].map((s) => s.x).sort((a, b) => a - b);
    expect(Math.max(...xs)).toBeLessThan(1520);
    expect(Math.min(...xs.slice(1).map((x, i) => x - xs[i]!))).toBeGreaterThan(35);
  }
});
