import { describe, expect, it } from 'vitest';
import { describePages, formatPageRanges, parsePageRanges } from './pages.ts';

describe('parsePageRanges', () => {
  it('parses singles and ranges', () => {
    expect(parsePageRanges('1-3, 7', 10)).toEqual([1, 2, 3, 7]);
  });
  it('supports open-ended, reversed, and en-dash ranges', () => {
    expect(parsePageRanges('8-', 10)).toEqual([8, 9, 10]);
    expect(parsePageRanges('-2', 10)).toEqual([1, 2]);
    expect(parsePageRanges('5-3', 10)).toEqual([3, 4, 5]);
    expect(parsePageRanges('2–4', 10)).toEqual([2, 3, 4]);
  });
  it('dedupes, sorts and clamps to the document', () => {
    expect(parsePageRanges('9 3 3 1-2 40', 10)).toEqual([1, 2, 3, 9]);
    expect(parsePageRanges('8-20', 10)).toEqual([8, 9, 10]);
  });
  it('throws on garbage', () => {
    expect(() => parsePageRanges('1, abc', 10)).toThrow(/abc/);
    expect(() => parsePageRanges('-', 10)).toThrow();
  });
});

describe('formatPageRanges', () => {
  it('collapses runs', () => {
    expect(formatPageRanges([10, 9, 1, 2, 3, 7])).toBe('1–3, 7, 9–10');
    expect(formatPageRanges([])).toBe('');
  });
  it('round-trips with parse', () => {
    expect(parsePageRanges(formatPageRanges([1, 2, 5, 6, 7, 12]), 20)).toEqual([1, 2, 5, 6, 7, 12]);
  });
});

describe('describePages', () => {
  it('labels whole docs, singles and sets', () => {
    expect(describePages([1, 2, 3], 3)).toBe('All 3 pages');
    expect(describePages([4], 9)).toBe('Page 4');
    expect(describePages([1, 2, 4], 9)).toBe('Pages 1–2, 4');
  });
});
