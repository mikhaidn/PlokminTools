/**
 * The table's geometry: balls packed like oranges in a crate. Every other row is shifted by half a
 * ball, so a place is (x, row) with x in half balls from the left and both even or both odd. Row 0
 * lies on the cushion. A ball only rests between two others (or a cushion), so there are never any
 * holes: whatever is empty can be reached from above. Pure.
 */

/** Balls in an even row. Odd rows have one less. */
export const WIDE = 9;
/** Half balls from the first place to the last. */
export const SPAN = 2 * WIDE - 1;
/** A ball that comes to rest in this row or higher is over the line. */
export const HIGH = 12;
/** With room above the line for whatever is still falling. */
export const ROWS = 26;
/** How far up the next row lies, in balls. */
export const ROW = Math.sqrt(3) / 2;
export const COLOURS = 5;
/** Belongs to nobody's six. It goes when something beside it does. */
export const EIGHT = COLOURS;

export interface Ball {
  readonly id: number;
  /** 0 to 4, or EIGHT. */
  readonly c: number;
}
/** By `spot(x, row)`. Half of the places don't exist and stay null. */
export type Board = readonly (Ball | null)[];

export const spot = (x: number, r: number): number => r * SPAN + x;
export const xOf = (i: number): number => i % SPAN;
export const rowOf = (i: number): number => Math.floor(i / SPAN);
const isSpot = (x: number, r: number) => x >= 0 && x < SPAN && r >= 0 && r < ROWS && (x + r) % 2 === 0;
export const SPOTS: readonly number[] = Array.from({ length: SPAN * ROWS }, (_, i) => i).filter((i) => isSpot(xOf(i), rowOf(i)));
export const EMPTY: Board = Array.from({ length: SPAN * ROWS }, () => null);

const AROUND = [[2, 0], [1, 1], [-1, 1], [-2, 0], [-1, -1], [1, -1]] as const;
/** The up to six places that touch each place. */
export const TOUCHING: readonly (readonly number[])[] = EMPTY.map((_, i) => AROUND.flatMap(([dx, dr]) => (isSpot(xOf(i) + dx, rowOf(i) + dr) ? [spot(xOf(i) + dx, rowOf(i) + dr)] : [])));

// ---------- Falling and rolling ----------

export type Side = -1 | 1;

/**
 * Everything that isn't held up moves on by one place: straight down where there is a gap, and
 * otherwise off to the side that is open. With both open it goes to `lean`. Null once all is still.
 */
export function roll(board: Board, lean: Side): Board | null {
  let next: (Ball | null)[] | null = null;
  for (const i of SPOTS) {
    const now: Board = next ?? board;
    const ball = now[i];
    const [x, r] = [xOf(i), rowOf(i)];
    if (!ball || !r) continue;
    const left = x > 0 && !now[spot(x - 1, r - 1)];
    const right = x < SPAN - 1 && !now[spot(x + 1, r - 1)];
    if (!left && !right) continue;
    const drops = r >= 2 && (left || !x) && (right || x === SPAN - 1) && !now[spot(x, r - 2)];
    const to = drops ? spot(x, r - 2) : spot(x + (left && right ? lean : left ? -1 : 1), r - 1);
    next ??= [...board];
    next[i] = null;
    next[to] = ball;
  }
  return next;
}

export function rollOut(board: Board, lean: Side): Board {
  for (;;) {
    const next = roll(board, lean);
    if (!next) return board;
    board = next;
  }
}

const topsOf = new WeakMap<Board, readonly number[]>();
/** The highest ball at each x, or far below where there is none. */
export function tops(board: Board): readonly number[] {
  let found = topsOf.get(board);
  if (!found) {
    const list = Array<number>(SPAN).fill(-9);
    for (const i of SPOTS) if (board[i]) list[xOf(i)] = rowOf(i);
    topsOf.set(board, (found = list));
  }
  return found;
}

// ---------- The three balls in hand ----------

export type Three = readonly [number, number, number];
export interface Piece {
  readonly colours: Three;
  /** The first ball's. The other two count on from it. */
  readonly id: number;
  /** The middle of the three. */
  readonly x: number;
  /** How high the lowest of them is, in rows. Between rows most of the time. */
  readonly y: number;
  /** Sixths of a turn, clockwise. Even with the point up, odd with it down. */
  readonly turn: number;
}

/** From the top, clockwise. A piece fills every other one. */
const SLOTS = [[0, 1], [1, 1], [1, 0], [0, 0], [-1, 0], [-1, 1]] as const;
export const slots = (turn: number): readonly (readonly [number, number])[] => [0, 2, 4].map((k) => SLOTS[(turn + k) % 6]!);
export const FIRST_X = 1;
export const LAST_X = SPAN - 2;

/** Sitting right on top of another ball, rather than between two. */
const ON_TOP = 1 / ROW;

/** How high a piece comes to rest here. */
export function restAt(board: Board, x: number, turn: number): number {
  const top = tops(board);
  let y = 0;
  for (const [dx, dy] of slots(turn)) {
    const at = x + dx;
    y = Math.max(y, top[at]! + ON_TOP - dy, (top[at - 1] ?? -9) + 1 - dy, (top[at + 1] ?? -9) + 1 - dy);
  }
  return y;
}

/** Lets go of the three where they are. They are in the nearest places above, and still have to roll. */
export function release(board: Board, { colours, id, x, y, turn }: Piece): Board {
  const next = [...board];
  let r = Math.ceil(y - 1e-6);
  if ((x + r + turn + 1) % 2) r++;
  slots(turn).forEach(([dx, dy], i) => (next[spot(x + dx, r + dy)] = { id: id + i, c: colours[i]! }));
  return next;
}

/** Where the three would end up if they were dropped now. */
export function landing(board: Board, piece: Piece, lean: Side): readonly number[] {
  const after = rollOut(release(board, { ...piece, y: restAt(board, piece.x, piece.turn) }), lean);
  return [0, 1, 2].map((k) => after.findIndex((b) => b?.id === piece.id + k));
}

// ---------- Six of a colour ----------

export const SHAPES = ['triangle', 'line', 'hexagon'] as const;
export type Shape = (typeof SHAPES)[number];

const row = (dx: number, dr: number) => [0, 1, 2, 3, 4, 5].map((k) => [k * dx, k * dr] as const);
const PATTERNS: readonly (readonly [Shape, readonly (readonly [number, number])[]])[] = [
  // Around whatever is in the middle.
  ['hexagon', [[0, 0], [1, 1], [3, 1], [4, 0], [3, -1], [1, -1]]],
  ['line', row(2, 0)],
  ['line', row(1, 1)],
  ['line', row(1, -1)],
  // From corner to corner, so the drawn outline goes around.
  ['triangle', [[0, 0], [1, 1], [2, 2], [3, 1], [4, 0], [2, 0]]],
  ['triangle', [[0, 0], [1, -1], [2, -2], [3, -1], [4, 0], [2, 0]]],
];
/** Every shape everywhere under the line, best first. */
export const FORMS: readonly { readonly shape: Shape; readonly spots: readonly number[] }[] = PATTERNS.flatMap(([shape, at]) =>
  SPOTS.flatMap((i) => {
    const places = at.map(([dx, dr]) => [xOf(i) + dx, rowOf(i) + dr] as const);
    return places.every(([x, r]) => isSpot(x, r) && r < HIGH + 2) ? [{ shape, spots: places.map(([x, r]) => spot(x, r)) }] : [];
  }),
);

export interface Group {
  readonly c: number;
  readonly spots: readonly number[];
  readonly shape: Shape | null;
  /** The six that make the shape, in the order to draw them. */
  readonly outline: readonly number[];
}
export const ENOUGH = 6;

/** Balls of one colour that touch, six or more. */
export function groupsOf(board: Board): readonly Group[] {
  const seen = new Set<number>();
  const groups: Group[] = [];
  for (const start of SPOTS) {
    const c = board[start]?.c;
    if (c === undefined || c === EIGHT || seen.has(start)) continue;
    const spots = [start];
    seen.add(start);
    for (const i of spots) {
      for (const n of TOUCHING[i]!) {
        if (board[n]?.c !== c || seen.has(n)) continue;
        seen.add(n);
        spots.push(n);
      }
    }
    if (spots.length < ENOUGH) continue;
    const form = FORMS.find((f) => f.spots.every((i) => spots.includes(i)));
    groups.push({ c, spots, shape: form?.shape ?? null, outline: form?.spots ?? [] });
  }
  return groups;
}

/** What these groups take with them: every ball of their colours, wherever it lies. */
export function taken(board: Board, groups: readonly Group[]): readonly number[] {
  const colours = new Set(groups.map((g) => g.c));
  return SPOTS.filter((i) => board[i] && colours.has(board[i].c));
}

/** Without what these groups take, and without the eight-balls that touch the groups themselves. */
export function clear(board: Board, groups: readonly Group[]): Board {
  const next = [...board];
  for (const i of taken(board, groups)) next[i] = null;
  for (const i of groups.flatMap((g) => g.spots)) {
    for (const n of TOUCHING[i]!) if (next[n]?.c === EIGHT) next[n] = null;
  }
  return next;
}

/** Places where a single ball would finish a shape right now: five are there, and the sixth would stay put. */
export function chances(board: Board): readonly { readonly at: number; readonly c: number; readonly shape: Shape }[] {
  const found = new Map<string, { at: number; c: number; shape: Shape }>();
  for (const { shape, spots } of FORMS) {
    const gaps = spots.filter((i) => !board[i]);
    if (gaps.length !== 1) continue;
    const [at] = gaps as [number];
    const c = board[spots.find((i) => i !== at)!]!.c;
    if (c === EIGHT || spots.some((i) => i !== at && board[i]!.c !== c)) continue;
    const [x, r] = [xOf(at), rowOf(at)];
    if (r && ((x > 0 && !board[spot(x - 1, r - 1)]) || (x < SPAN - 1 && !board[spot(x + 1, r - 1)]))) continue;
    // Best first, so the best stays.
    if (!found.has(`${at}/${c}`)) found.set(`${at}/${c}`, { at, c, shape });
  }
  return [...found.values()];
}
