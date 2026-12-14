/**
 * Where a pane is looking, independent of layout. Pure so it can be unit-tested.
 *
 * A pane's position is stored as an anchor: the first page of the row at the top of the
 * viewport, plus how far into that row the viewport starts (0 = row top, 0.5 = halfway).
 * Unlike a scrollTop or a scroll ratio, an anchor survives zoom, pages-per-row changes,
 * pane resizes and placeholder pages changing size once they render.
 */

/** A laid-out page: its number and vertical extent in scroll coordinates. */
export interface PageBox {
  page: number;
  top: number;
  height: number;
}

export interface Anchor {
  page: number;
  /** Fraction (0–1) of the anchor page's row (plus the gap below it) above the reference line. */
  offset: number;
}

export interface Row {
  top: number;
  bottom: number;
  pages: number[];
}

/** A row plus the gap below it, up to the next row's top: rows' slots tile the scroll range. */
interface Slot {
  top: number;
  end: number;
  pages: number[];
}

/** Groups boxes (in document order) into visual rows: same top = same row. */
export function rowsOf(boxes: readonly PageBox[]): Row[] {
  const rows: Row[] = [];
  for (const b of boxes) {
    const last = rows.at(-1);
    if (last && Math.abs(last.top - b.top) < 1) {
      last.pages.push(b.page);
      last.bottom = Math.max(last.bottom, b.top + b.height);
    } else {
      rows.push({ top: b.top, bottom: b.top + b.height, pages: [b.page] });
    }
  }
  return rows;
}

function slotsOf(boxes: readonly PageBox[]): Slot[] {
  const rows = rowsOf(boxes);
  return rows.map((r, i) => ({ top: r.top, end: rows[i + 1]?.top ?? r.bottom, pages: r.pages }));
}

/** The slot under the reference line `y` (the last one if `y` is past the end). */
function slotAt(slots: readonly Slot[], y: number): Slot | undefined {
  return slots.find((r) => r.end > y) ?? slots.at(-1);
}

/**
 * The anchor for a viewport whose top is at `scrollTop`. `inset` moves the reference line
 * down (use the pane's top padding, so a page scrolled flush under the padding has offset 0).
 */
export function anchorAt(boxes: readonly PageBox[], scrollTop: number, inset = 0): Anchor | null {
  const y = scrollTop + inset;
  const slot = slotAt(slotsOf(boxes), y);
  if (!slot) return null;
  const offset = Math.min(0.999, Math.max(0, (y - slot.top) / Math.max(1, slot.end - slot.top)));
  return { page: slot.pages[0]!, offset: round(offset) };
}

/** The scrollTop that puts `anchor` back at the reference line, or null if the page isn't laid out here. */
export function scrollTopFor(boxes: readonly PageBox[], anchor: Anchor, inset = 0): number | null {
  const slot = slotsOf(boxes).find((r) => r.pages.includes(anchor.page));
  if (!slot) return null;
  const offset = Math.min(1, Math.max(0, anchor.offset));
  return Math.max(0, Math.round(slot.top + offset * (slot.end - slot.top) - inset));
}

/** "p. 5" for a single page at the top of the viewport, "pp. 5–8" for a row of several. */
export function labelFor(boxes: readonly PageBox[], scrollTop: number, inset = 0): string {
  const row = slotAt(slotsOf(boxes), scrollTop + inset);
  if (!row) return '';
  const first = row.pages[0]!;
  const last = row.pages.at(-1)!;
  return first === last ? `p. ${first}` : `pp. ${first}–${last}`;
}

/**
 * Where `next`/`prev` go: the top of the next or previous row. If the view is partway into a
 * row, `prev` first goes back to that row's top. Null at either end.
 */
export function stepAnchor(boxes: readonly PageBox[], anchor: Anchor, dir: 1 | -1): Anchor | null {
  const rows = rowsOf(boxes);
  const i = rows.findIndex((r) => r.pages.includes(anchor.page));
  if (i < 0) return null;
  const target = dir < 0 && anchor.offset > 0.01 ? i : i + dir;
  const row = rows[target];
  return row ? { page: row.pages[0]!, offset: 0 } : null;
}

const round = (n: number) => Math.round(n * 1000) / 1000;
