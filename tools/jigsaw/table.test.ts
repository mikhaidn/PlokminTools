import { expect, it } from 'vitest';
import { BOARD, CORNER, cutPicture, gridOf, homeOf, SIZES, TAB, TABLE, type Size } from './cut.ts';
import { deal, drop, grab, holderOf, isPlaced, move, near, pieceAt, PLACED, solved, stack, tidy, together, type Table } from './table.ts';

const fresh = (size: Size = 24): Table => deal({ picture: 'reef', size, seed: 7, guide: true });
/** Takes a piece somewhere and lets go of it. */
const put = (t: Table, hand: number, piece: number, x: number, y: number) => drop(move(grab(t, { hand, piece })!, hand, x, y), hand);
const at = (t: Table, piece: number) => t.groups.get(t.of[piece]!)!;

it('cuts neighbours along the very same line, and leaves the rim straight', () => {
  for (const size of SIZES) {
    const { cols, w, h } = gridOf(size);
    const outlines = cutPicture(size, 3);
    expect(outlines).toHaveLength(size);
    expect(outlines[0]!.slice(9, 19).toReversed()).toEqual(outlines[1]!.slice(27, 37));
    expect(outlines[0]!.slice(18, 28).toReversed()).toEqual(outlines[cols]!.slice(0, 10));
    expect(outlines[0]!.slice(0, 10).every(([, y]) => y === BOARD.y)).toBe(true);
    outlines.forEach((points, piece) => {
      const home = homeOf(size, piece);
      const tab = Math.min(w, h) * TAB;
      expect(Math.min(...points.map(([x]) => x))).toBeGreaterThan(home.x - tab * 1.2);
      expect(Math.max(...points.map(([, y]) => y))).toBeLessThan(home.y + h + tab * 1.2);
    });
  }
});

it('deals every piece onto the table, beside the board, and none on top of another', () => {
  for (const size of SIZES) {
    const t = fresh(size);
    const { w, h } = gridOf(size);
    const spots = t.of.map((_, piece) => ({ x: homeOf(size, piece).x + at(t, piece).x, y: homeOf(size, piece).y + at(t, piece).y }));
    for (const s of spots) {
      expect(s.x + w > CORNER.x && s.y + h > CORNER.y).toBe(false);
      expect(s.x >= 0 && s.y >= 0 && s.x + w <= TABLE.w && s.y + h <= TABLE.h).toBe(true);
      expect(s.x + w < BOARD.x + 6 || s.x > BOARD.x + BOARD.w - 6 || s.y > BOARD.y + BOARD.h - 6).toBe(true);
    }
    spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => expect(Math.abs(a.x - b.x) > w * 0.95 || Math.abs(a.y - b.y) > h * 0.95).toBe(true)));
    expect(together(t)).toBe(0);
  }
});

it('lets one hand hold a piece at a time, and nobody else take it', () => {
  const t = grab(fresh(), { hand: 0, piece: 5 })!;
  expect(holderOf(t, 5)?.hand).toBe(0);
  expect(grab(t, { hand: 1, piece: 5 })).toBeNull();
  expect(grab(t, { hand: 0, piece: 6 })).toBeNull();
  expect(grab(t, { hand: 1, piece: 99 })).toBeNull();
  expect(move(t, 1, 0, 0)).toBe(t);
});

it('joins neighbours that nearly fit, and moves them as one from then on', () => {
  let { table: t, fit } = put(fresh(), 0, 0, -200, 300);
  expect(fit).toBeNull();
  const off = near(24) - 1;
  ({ table: t, fit } = put(t, 1, 1, -200 + off, 300 - off));
  expect(fit).toEqual({ hand: 1, how: 'join', pieces: [0, 1] });
  expect(at(t, 1)).toMatchObject({ x: -200, y: 300 });
  expect(together(t)).toBe(2);
  t = move(grab(t, { hand: 0, piece: 1 })!, 0, -100, 200);
  expect(at(t, 0)).toMatchObject({ x: -100, y: 200 });
  expect(holderOf(t, 0)?.hand).toBe(0);
  expect(t.fits).toEqual({ 1: 1 });
});

it('does not join pieces that are only close, or that somebody is holding', () => {
  let { table: t } = put(fresh(), 0, 0, -200, 300);
  expect(put(t, 1, 2, -200, 300).fit).toBeNull();
  expect(put(t, 1, 1, -200 + near(24) + 1, 300).fit).toBeNull();
  t = grab(t, { hand: 0, piece: 0 })!;
  expect(put(t, 1, 1, -200, 300).fit).toBeNull();
});

it('closes a gap between two groups with one piece', () => {
  let t = put(fresh(), 0, 0, -200, 300).table;
  t = put(t, 0, 2, -195, 304).table;
  const { table, fit } = put(t, 0, 1, -198, 300);
  expect(fit?.pieces).toEqual([0, 1, 2]);
  expect(new Set([0, 1, 2].map((p) => table.of[p])).size).toBe(1);
});

it('keeps a piece on the board once it lies there', () => {
  const { table: t, fit } = put(fresh(), 3, 8, 6, -6);
  expect(fit).toEqual({ hand: 3, how: 'place', pieces: [8] });
  expect(isPlaced(t, 8)).toBe(true);
  expect(grab(t, { hand: 0, piece: 8 })).toBeNull();
  const home = homeOf(24, 8);
  expect(pieceAt(t, home.x + 20, home.y + 20, 0)).toBeNull();
});

it('is solved when everything lies on the board, also when it was put together beside it', () => {
  let t = fresh();
  for (let p = 0; p < 24; p++) {
    const last = put(t, p % 3, p, 0, 0);
    expect(last.fit?.how).toBe(p === 23 ? 'solved' : 'place');
    t = last.table;
  }
  expect(solved(t)).toBe(true);
  expect(t.fits).toEqual({ 0: 8, 1: 8, 2: 8 });
  let beside = fresh();
  for (let p = 0; p < 23; p++) beside = put(beside, 0, p, 100, 100).table;
  const { table: whole, fit } = put(beside, 0, 23, 100, 100);
  expect(fit?.how).toBe('solved');
  beside = whole;
  expect(beside.of.every((g) => g === PLACED)).toBe(true);
});

it('keeps pieces on the table, and out of the corner where the lobby shows its code', () => {
  const { w } = gridOf(24);
  let pair = put(fresh(), 0, 0, -200, 300).table;
  pair = put(pair, 0, 6, -200, 300).table;
  for (const [x, y] of [[9999, 9999], [1000, 700], [900, 9999]] as const) {
    const moved = move(grab(pair, { hand: 0, piece: 0 })!, 0, x, y);
    for (const p of [0, 6]) {
      const [right, bottom] = [homeOf(24, p).x + w + at(moved, p).x, homeOf(24, p).y + gridOf(24).h + at(moved, p).y];
      expect(right <= CORNER.x + 0.01 || bottom <= CORNER.y + 0.01).toBe(true);
      expect(right <= TABLE.w && bottom <= TABLE.h).toBe(true);
    }
  }
  const t = move(grab(fresh(), { hand: 0, piece: 0 })!, 0, -9999, 9999);
  const { h } = gridOf(24);
  expect(at(t, 0)).toMatchObject({ x: -BOARD.x, y: TABLE.h - BOARD.y - h });
});

it('finds what is on top, never hides a small group under a big one, and forgives a near miss', () => {
  let t = put(fresh(), 0, 0, -200, 300).table;
  t = put(t, 0, 1, -200, 300).table;
  const { w } = gridOf(24);
  // Piece 9 goes under the finger first, the pair is moved last, and 9 is still on top.
  t = put(t, 0, 9, homeOf(24, 0).x - 200 - homeOf(24, 9).x, homeOf(24, 0).y + 300 - homeOf(24, 9).y).table;
  t = put(t, 0, 1, -201, 300).table;
  const spot = { x: homeOf(24, 0).x - 201, y: homeOf(24, 0).y + 300 };
  expect(pieceAt(t, spot.x + 30, spot.y + 30, 0)).toBe(9);
  expect(stack(t)[0]!.pieces).toEqual([0, 1]);
  const lone = homeOf(24, 20);
  const { x, y } = at(t, 20);
  expect(pieceAt(t, lone.x + x + w + 3, lone.y + y + 40, 4)).toBe(20);
});

it('tidies loose pieces out from the board, and leaves joined and held ones alone', () => {
  let t = put(fresh(48), 0, 0, 100, 150).table;
  t = put(t, 0, 1, 100, 150).table;
  for (const p of [10, 20, 30]) t = put(t, 0, p, BOARD.x + 300 - homeOf(48, p).x, BOARD.y + 200 - homeOf(48, p).y).table;
  t = grab(t, { hand: 2, piece: 30 })!;
  const after = tidy(t);
  expect(at(after, 0)).toEqual(at(t, 0));
  expect(at(after, 30)).toEqual(at(t, 30));
  const where = (p: number) => ({ x: homeOf(48, p).x + at(after, p).x, y: homeOf(48, p).y + at(after, p).y });
  const { w, h } = gridOf(48);
  const loose = after.of.flatMap((_, p) => (p > 1 && p !== 30 ? [where(p)] : []));
  loose.forEach((a, i) => loose.slice(i + 1).forEach((b) => expect(Math.abs(a.x - b.x) > w * 0.95 || Math.abs(a.y - b.y) > h * 0.95).toBe(true)));
});
