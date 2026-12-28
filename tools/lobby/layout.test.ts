import { expect, it } from 'vitest';
import { arrange, beside, type Box } from './layout.ts';
import * as R from './room.ts';

const games = (count: number) => Array.from({ length: count }, (_, i) => ({ slug: String.fromCharCode(97 + i) }));
const full = Array.from({ length: 8 }).reduce<R.Room>((r, _, n) => R.enter(r, n, `P${n}`), R.emptyRoom('a'));
const rows = (worlds: Map<string, Box>) => [...new Set([...worlds.values()].map((b) => b.y))].map((y) => [...worlds.values()].filter((b) => b.y === y));

it.each([[4, [4]], [8, [4, 4]], [9, [3, 3, 3]], [10, [3, 3, 4]], [12, [4, 4, 4]], [13, [4, 4, 5]]])('hangs %i posters in full rows', (count, expected) => {
  for (const { slug } of games(count)) {
    const { worlds } = arrange({ ...full, pick: slug }, games(count));
    const wall = rows(worlds);
    expect(wall.map((row) => row.length)).toEqual(expected);
    for (const row of wall) {
      expect(row[0]!.x).toBe(428);
      expect(row.at(-1)!.x + row.at(-1)!.width).toBeCloseTo(1544);
      row.slice(1).forEach((b, i) => expect(b.x).toBeGreaterThan(row[i]!.x + row[i]!.width));
    }
    const last = wall.at(-1)![0]!;
    expect(last.y + last.height).toBeCloseTo(572);
  }
});

it('gives the poster in front more room, but none to a tie or in an empty room', () => {
  const { worlds, ahead } = arrange({ ...full, pick: 'f' }, games(12));
  expect(ahead).toBe('f');
  expect(worlds.get('f')!.width).toBeCloseTo(worlds.get('e')!.width * 1.35);
  expect(worlds.get('f')!.height).toBeCloseTo(worlds.get('a')!.height * 1.35);

  const tie = R.choose(R.choose(R.setVoting(full, true), 1, 'a'), 2, 'b');
  expect(new Set([...arrange(tie, games(12)).worlds.values()].map((b) => Math.round(b.width))).size).toBe(1);
  expect(arrange(R.emptyRoom('a'), games(12)).ahead).toBeNull();
});

it('stands everybody on the floor, apart and on the screen, and knows who they are for', () => {
  const r = R.choose(R.setVoting(full, true), 3, 'd');
  const { folk } = arrange(r, games(9));
  const xs = [...folk.values()].map((s) => s.x);
  expect(Math.min(...xs)).toBeGreaterThan(90);
  expect(Math.max(...xs)).toBeLessThan(1510);
  expect(Math.min(...xs.slice(1).map((x, i) => x - xs[i]!))).toBeGreaterThanOrEqual(170);
  expect(folk.get(3)!.at).toBe('d');
  expect(folk.get(4)!.at).toBeNull();
  expect(arrange({ ...full, pick: 'b' }, games(9)).folk.get(4)!.at).toBe('b');
});

it('every side of a poster leads to the one that hangs there', () => {
  // abc / def / ghij
  const ten = games(10).map((g) => g.slug);
  const go = (slug: string) => (['up', 'down', 'left', 'right'] as const).map((way) => beside(ten, slug, way)).join('');
  expect(go('e')).toBe('bhdf');
  expect(go('f')).toBe('cjeg');
  expect(go('j')).toBe('fjia');
  expect(go('a')).toBe('adjb');
});

it('makes room for the mouse’s buttons, and shows it what is picked before anybody is in', () => {
  expect(arrange(R.emptyRoom('a'), games(12), true).ahead).toBe('a');
  const xs = [...arrange(full, games(9), true).folk.values()].map((s) => s.x);
  // The buttons end at 400, and somebody is 170 wide.
  expect(Math.min(...xs)).toBeGreaterThanOrEqual(485);
  expect(Math.max(...xs)).toBeLessThan(1530);
});
