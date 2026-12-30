import { expect, it } from 'vitest';
import { at, findLast, findLastIndex, randomUUID, toReversed, toSorted, toSpliced, withItem } from './older-browsers.ts';

const list = [3, 1, 2, 1];

it('does what the browser’s own functions do', () => {
  for (const i of [0, 1, -1, -4, 4, -5, 1.7]) {
    expect(at.call(list, i)).toBe(list.at(i));
    expect(at.call('abcd', i)).toBe('abcd'.at(i));
  }
  for (const wanted of [1, 2, 9]) {
    const test = (n: unknown) => n === wanted;
    expect(findLast.call(list, test)).toBe(list.findLast(test));
    expect(findLastIndex.call(list, test)).toBe(list.findLastIndex(test));
  }
  expect(toReversed.call(list)).toEqual(list.toReversed());
  expect(toSorted.call(list, ((a: number, b: number) => b - a) as never)).toEqual(list.toSorted((a, b) => b - a));
  expect(toSpliced.call(list, 1, 2, 7)).toEqual(list.toSpliced(1, 2, 7));
  expect(withItem.call(list, -1, 7)).toEqual(list.with(-1, 7));
  expect(list).toEqual([3, 1, 2, 1]);
});

it('makes ids like the browser’s', () => {
  const ids = Array.from({ length: 50 }, randomUUID);
  for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  expect(new Set(ids).size).toBe(50);
});
