import { describe, expect, it } from 'vitest';
import { framesShown, gridFor } from './layout.ts';

describe('gridFor', () => {
  it('puts a few lanes side by side and many in two rows, on a wide screen', () => {
    const grids = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => gridFor(n, 1920, 1000)).map((g) => `${g.cols}x${g.rows}`);
    expect(grids).toEqual(['1x1', '2x1', '3x1', '4x1', '3x2', '3x2', '4x2', '4x2']);
  });

  it('stacks them on a tall one', () => {
    expect(gridFor(2, 400, 900)).toEqual({ cols: 1, rows: 2 });
  });

  it('always has a place for every lane', () => {
    for (let n = 1; n <= 8; n++) for (const [w, h] of [[1280, 672], [1920, 1032], [390, 700], [3840, 900]] as const) {
      const { cols, rows } = gridFor(n, w, h);
      expect(cols * rows).toBeGreaterThanOrEqual(n);
    }
  });
});

describe('framesShown', () => {
  it('shows them all when they fit', () => {
    expect(framesShown(5, 4, 8)).toEqual({ from: 0, to: 5 });
  });
  it('follows the frame being bowled, with the next one in sight', () => {
    expect(framesShown(10, 0, 4)).toEqual({ from: 0, to: 4 });
    expect(framesShown(10, 5, 4)).toEqual({ from: 3, to: 7 });
    expect(framesShown(10, 9, 4)).toEqual({ from: 6, to: 10 });
  });
});
