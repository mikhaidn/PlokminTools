import { describe, expect, it } from 'vitest';
import { parseHistory, remember, step } from './line-history.ts';

describe('line history', () => {
  it('keeps newest first, without duplicates, up to a cap', () => {
    let h: string[] = [];
    for (const l of ['zoom in', 'goto 3', ' zoom in ', '', 'pop 1-2']) h = remember(h, l, 3);
    expect(h).toEqual(['pop 1-2', 'zoom in', 'goto 3']);
    expect(remember(h, 'x', 2)).toEqual(['x', 'pop 1-2']);
  });

  it('steps older and newer like a shell', () => {
    const h = ['c', 'b', 'a'];
    expect(step(h, -1, 1)).toEqual({ index: 0, line: 'c' });
    expect(step(h, 2, 1)).toEqual({ index: 2, line: 'a' }); // stays on the oldest
    expect(step(h, 0, -1)).toEqual({ index: -1, line: '' }); // back to an empty input
    expect(step([], -1, 1)).toEqual({ index: -1, line: '' });
  });

  it('parses stored history defensively', () => {
    expect(parseHistory('["a", 2, "b"]')).toEqual(['a', 'b']);
    expect(parseHistory('{')).toEqual([]);
    expect(parseHistory(null)).toEqual([]);
  });
});
