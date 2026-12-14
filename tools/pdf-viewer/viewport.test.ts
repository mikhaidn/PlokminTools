import { describe, expect, it } from 'vitest';
import { anchorAt, labelFor, rowsOf, scrollTopFor, stepAnchor, type PageBox } from './viewport.ts';

/** `pages` laid out `cols` per row, each `h` tall, rows separated by `gap`, starting at `pad`. */
function grid(pages: number[], cols: number, h = 100, gap = 10, pad = 16): PageBox[] {
  return pages.map((page, i) => ({ page, top: pad + Math.floor(i / cols) * (h + gap), height: h }));
}
const pages = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

describe('rowsOf', () => {
  it('groups pages that share a top', () => {
    expect(rowsOf(grid(pages(5), 2)).map((r) => r.pages)).toEqual([[1, 2], [3, 4], [5]]);
  });

  it('uses the tallest page for the row height', () => {
    const rows = rowsOf([
      { page: 1, top: 0, height: 50 },
      { page: 2, top: 0, height: 80 },
    ]);
    expect(rows).toEqual([{ top: 0, bottom: 80, pages: [1, 2] }]);
  });
});

describe('anchorAt', () => {
  const one = grid(pages(12), 1);

  it('is the first page with offset 0 at the very top', () => {
    expect(anchorAt(one, 0, 16)).toEqual({ page: 1, offset: 0 });
  });

  it('finds the page under the reference line and how far into it we are', () => {
    // Page 5 starts at 16 + 4 * 110 = 456.
    expect(anchorAt(one, 456 - 16, 16)).toEqual({ page: 5, offset: 0 });
    expect(anchorAt(one, 456 - 16 + 55, 16)).toEqual({ page: 5, offset: 0.5 });
  });

  it('counts the gap below a page as part of that page', () => {
    // 556–566 is the gap between page 5 and 6.
    expect(anchorAt(one, 560 - 16, 16)?.page).toBe(5);
    expect(anchorAt(one, 566 - 16, 16)).toEqual({ page: 6, offset: 0 });
  });

  it('anchors to the first page of a multi-page row', () => {
    expect(anchorAt(grid(pages(12), 3), 120, 16)).toEqual({ page: 4, offset: 0.091 });
  });

  it('is null for an empty pane', () => {
    expect(anchorAt([], 0)).toBeNull();
  });
});

describe('scrollTopFor', () => {
  it('round-trips with anchorAt', () => {
    const boxes = grid(pages(12), 1);
    for (const top of [0, 100, 455, 777, 1000]) {
      const a = anchorAt(boxes, top, 16)!;
      expect(Math.abs(scrollTopFor(boxes, a, 16)! - top)).toBeLessThanOrEqual(1);
    }
  });

  it('keeps the same page in view when the layout changes', () => {
    const a = anchorAt(grid(pages(12), 1), 456 - 16, 16)!; // page 5 at the top
    const twoUp = grid(pages(12), 2, 60);
    expect(anchorAt(twoUp, scrollTopFor(twoUp, a, 16)!, 16)?.page).toBe(5); // row [5, 6]
    const tall = grid(pages(12), 1, 400);
    expect(anchorAt(tall, scrollTopFor(tall, a, 16)!, 16)).toEqual({ page: 5, offset: 0 });
  });

  it('finds a page that is not first in its row', () => {
    const boxes = grid(pages(12), 4);
    expect(scrollTopFor(boxes, { page: 7, offset: 0 }, 16)).toBe(110);
  });

  it('is null for a page that is not in the pane', () => {
    expect(scrollTopFor(grid([2, 3], 1), { page: 9, offset: 0 })).toBeNull();
  });

  it('never goes negative', () => {
    expect(scrollTopFor(grid(pages(3), 1, 100, 10, 0), { page: 1, offset: 0 }, 16)).toBe(0);
  });
});

describe('labelFor', () => {
  it('names one page, or the first and last of a row', () => {
    expect(labelFor(grid(pages(12), 1), 456 - 16, 16)).toBe('p. 5');
    expect(labelFor(grid(pages(12), 4), 0, 16)).toBe('pp. 1–4');
    expect(labelFor(grid([2, 5, 9], 3), 0, 16)).toBe('pp. 2–9');
    expect(labelFor(grid(pages(5), 2), 230, 16)).toBe('p. 5');
    expect(labelFor([], 0)).toBe('');
  });
});

describe('stepAnchor', () => {
  const boxes = grid(pages(10), 3); // rows [1,2,3] [4,5,6] [7,8,9] [10]

  it('moves a row at a time', () => {
    expect(stepAnchor(boxes, { page: 5, offset: 0 }, 1)).toEqual({ page: 7, offset: 0 });
    expect(stepAnchor(boxes, { page: 4, offset: 0 }, -1)).toEqual({ page: 1, offset: 0 });
  });

  it('goes back to the top of the current row first', () => {
    expect(stepAnchor(boxes, { page: 4, offset: 0.5 }, -1)).toEqual({ page: 4, offset: 0 });
  });

  it('stops at either end', () => {
    expect(stepAnchor(boxes, { page: 10, offset: 0 }, 1)).toBeNull();
    expect(stepAnchor(boxes, { page: 1, offset: 0 }, -1)).toBeNull();
    expect(stepAnchor(boxes, { page: 99, offset: 0 }, 1)).toBeNull();
  });
});
