import { describe, expect, it } from 'vitest';
import { click, emptySelection, selectAll, sortedSelection, type Selection } from './selection.ts';

const pages = (s: Selection) => sortedSelection(s);

describe('selection', () => {
  it('plain click selects only that item', () => {
    let s = click(emptySelection, 3);
    s = click(s, 5);
    expect(pages(s)).toEqual([5]);
    expect(s.anchor).toBe(5);
  });

  it('toggle click adds and removes', () => {
    let s = click(emptySelection, 1);
    s = click(s, 4, { toggle: true });
    s = click(s, 6, { toggle: true });
    expect(pages(s)).toEqual([1, 4, 6]);
    s = click(s, 4, { toggle: true });
    expect(pages(s)).toEqual([1, 6]);
  });

  it('shift click selects a range from the anchor, in either direction', () => {
    let s = click(emptySelection, 5);
    s = click(s, 2, { range: true });
    expect(pages(s)).toEqual([2, 3, 4, 5]);
    // anchor stays put, so a second shift-click re-ranges from 5
    s = click(s, 7, { range: true });
    expect(pages(s)).toEqual([5, 6, 7]);
  });

  it('toggle+shift adds a range to the existing selection', () => {
    let s = click(emptySelection, 1);
    s = click(s, 8, { toggle: true });
    s = click(s, 10, { toggle: true, range: true });
    expect(pages(s)).toEqual([1, 8, 9, 10]);
  });

  it('shift click with no anchor behaves like a plain click', () => {
    expect(pages(click(emptySelection, 4, { range: true }))).toEqual([4]);
  });

  it('selectAll', () => {
    const s = selectAll([3, 1, 2]);
    expect(pages(s)).toEqual([1, 2, 3]);
    expect(s.anchor).toBe(1);
    expect(selectAll([]).anchor).toBeNull();
  });
});
