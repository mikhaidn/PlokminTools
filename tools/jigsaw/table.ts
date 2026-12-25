/**
 * The puzzle on the table: which pieces hang together, where they lie and whose hand they are in.
 * Pure. Pieces never turn, so a group lies some way off from where it belongs, and two neighbours
 * fit when they are equally far off.
 */
import { BOARD, CORNER, dice, gridOf, homeOf, neighbours, TABLE, WORDS, type Size } from './cut.ts';

export const PICTURES = ['harbour', 'reef', 'balloons'] as const;
export type PictureName = (typeof PICTURES)[number];

/** A phone's seat, or the big screen's own hand. */
export type Hand = number;
export const SCREEN: Hand = 8;

/** The group of the pieces that are on the board for good. */
export const PLACED = -1;

export interface Group {
  /** How far off it lies from where it belongs. */
  x: number;
  y: number;
  /** Whatever was touched last lies on top. */
  z: number;
}

export interface Puzzle {
  picture: PictureName;
  size: Size;
  seed: number;
  /** The picture shows faintly on the board. */
  guide: boolean;
}

export interface Held {
  hand: Hand;
  /** The one the finger is on. Whatever hangs on to it comes along. */
  piece: number;
}

export interface Table extends Puzzle {
  /** The group of every piece. */
  of: readonly number[];
  groups: ReadonlyMap<number, Group>;
  held: readonly Held[];
  /** How often each hand has made something fit. */
  fits: Readonly<Record<Hand, number>>;
}

/** What letting go did. */
export interface Fit {
  hand: Hand;
  /** `place`: on the board for good. `join`: to another piece. */
  how: 'join' | 'place' | 'solved';
  pieces: readonly number[];
}

const EDGE = 14;

/** Places around the board with room for one loose piece each. */
function slots(size: Size): { x: number; y: number }[] {
  const { w, h } = gridOf(size);
  const boardEnd = { x: BOARD.x + BOARD.w, y: BOARD.y + BOARD.h };
  const areas = [
    { x: EDGE, y: WORDS, w: BOARD.x - 2 * EDGE, h: TABLE.h - WORDS - EDGE },
    { x: boardEnd.x + EDGE, y: WORDS, w: TABLE.w - boardEnd.x - 2 * EDGE, h: CORNER.y - WORDS },
    { x: boardEnd.x + EDGE, y: CORNER.y, w: CORNER.x - boardEnd.x - EDGE, h: TABLE.h - CORNER.y - EDGE },
    { x: BOARD.x, y: boardEnd.y + EDGE, w: BOARD.w, h: TABLE.h - boardEnd.y - 2 * EDGE },
  ];
  for (let room = 1.4; ; room -= 0.01) {
    const found = areas.flatMap((a) => {
      const [cols, rows] = [Math.floor(a.w / (w * room)), Math.floor(a.h / (h * room))];
      return Array.from({ length: cols * rows }, (_, i) => ({
        x: a.x + (((i % cols) + 0.5) * a.w) / cols - w / 2,
        y: a.y + ((Math.floor(i / cols) + 0.5) * a.h) / rows - h / 2,
      }));
    });
    if (found.length >= size || room < 0.5) return found;
  }
}

function shuffled<T>(list: readonly T[], roll: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(roll() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export function deal(puzzle: Puzzle): Table {
  const roll = dice(puzzle.seed ^ 0x5eed);
  const { w, h } = gridOf(puzzle.size);
  const places = shuffled(slots(puzzle.size), roll);
  const groups = new Map<number, Group>();
  for (let piece = 0; piece < puzzle.size; piece++) {
    const home = homeOf(puzzle.size, piece);
    const at = places[piece % places.length]!;
    groups.set(piece, { x: at.x - home.x + (roll() - 0.5) * w * 0.1, y: at.y - home.y + (roll() - 0.5) * h * 0.1, z: piece });
  }
  return { ...puzzle, of: Array.from({ length: puzzle.size }, (_, i) => i), groups, held: [], fits: {} };
}

export const piecesIn = (t: Pick<Table, 'of'>, group: number): number[] => t.of.flatMap((g, piece) => (g === group ? [piece] : []));
export const isPlaced = (t: Table, piece: number): boolean => t.of[piece] === PLACED;
export const solved = (t: Table): boolean => t.of.every((g) => g === PLACED);
/** Whose hand a piece is in, also when they took hold of another one of its group. */
export const holderOf = (t: Table, piece: number): Held | undefined => (isPlaced(t, piece) ? undefined : t.held.find((h) => t.of[h.piece] === t.of[piece]));
/** Pieces that already hang on to another one, or lie where they belong. */
export function together(t: Table): number {
  const sizes = new Map<number, number>();
  for (const g of t.of) sizes.set(g, (sizes.get(g) ?? 0) + 1);
  return t.of.filter((g) => g === PLACED || sizes.get(g)! > 1).length;
}

/** The groups that still move, from the bottom up. Small ones never disappear under big ones. */
export function stack(t: Table): { id: number; pieces: number[] }[] {
  const by = new Map<number, number[]>();
  t.of.forEach((g, piece) => g !== PLACED && by.set(g, [...(by.get(g) ?? []), piece]));
  const inHand = new Set(t.held.map((h) => t.of[h.piece]));
  return [...by]
    .map(([id, pieces]) => ({ id, pieces }))
    .sort((a, b) => Number(inHand.has(a.id)) - Number(inHand.has(b.id)) || b.pieces.length - a.pieces.length || t.groups.get(a.id)!.z - t.groups.get(b.id)!.z);
}

/** The loose piece at a point, or the nearest within `reach`. */
export function pieceAt(t: Table, x: number, y: number, reach: number): number | null {
  const { w, h } = gridOf(t.size);
  let best: number | null = null;
  let nearest = reach;
  for (const { id, pieces } of stack(t).reverse()) {
    const { x: dx, y: dy } = t.groups.get(id)!;
    for (const piece of pieces) {
      const home = homeOf(t.size, piece);
      const [left, top] = [home.x + dx, home.y + dy];
      const off = Math.hypot(Math.max(left - x, 0, x - left - w), Math.max(top - y, 0, y - top - h));
      if (off === 0) return piece;
      if (off <= nearest) [best, nearest] = [piece, off];
    }
  }
  return best;
}

/** Nothing falls off the table, or ends up behind the words or in the corner that is taken. */
export function keepOn(t: Table, group: number, x: number, y: number): { x: number; y: number } {
  const { w, h } = gridOf(t.size);
  const homes = piecesIn(t, group).map((p) => homeOf(t.size, p));
  const [left, right] = [Math.min(...homes.map((p) => p.x)), Math.max(...homes.map((p) => p.x)) + w];
  const [top, bottom] = [Math.min(...homes.map((p) => p.y)), Math.max(...homes.map((p) => p.y)) + h];
  const at = { x: Math.min(TABLE.w - right, Math.max(-left, x)), y: Math.min(TABLE.h - bottom, Math.max(WORDS - top, y)) };
  // How far each piece reaches into the corner, seen from the left and from above.
  const into = homes.map((p) => ({ x: p.x + w + at.x - CORNER.x, y: p.y + h + at.y - CORNER.y })).filter((p) => p.x > 0 && p.y > 0);
  if (!into.length) return at;
  const [leftwards, upwards] = [Math.max(...into.map((p) => p.x)), Math.max(...into.map((p) => p.y))];
  return leftwards < upwards ? { x: at.x - leftwards, y: at.y } : { x: at.x, y: at.y - upwards };
}

function lay(t: Table, group: number, at: Partial<Group>): Table {
  return { ...t, groups: new Map(t.groups).set(group, { ...t.groups.get(group)!, ...at }) };
}
const top = (t: Table) => Math.max(0, ...[...t.groups.values()].map((g) => g.z)) + 1;

/** Takes hold of a piece and all that hangs on to it. Null when it isn't free. */
export function grab(t: Table, held: Held): Table | null {
  const group = t.of[held.piece];
  if (group === undefined || group === PLACED || holderOf(t, held.piece) || t.held.some((h) => h.hand === held.hand)) return null;
  return { ...lay(t, group, { z: top(t) }), held: [...t.held, held] };
}

export function move(t: Table, hand: Hand, x: number, y: number): Table {
  const held = t.held.find((h) => h.hand === hand);
  if (!held) return t;
  const group = t.of[held.piece]!;
  return lay(t, group, keepOn(t, group, x, y));
}

/** How nearly right is right enough. Fingers on a small screen need some help. */
export const near = (size: Size): number => Math.min(20, Math.max(14, gridOf(size).w * 0.18));

/** Lets go. Whatever it nearly fits, it fits, except what is in somebody else's hand. */
export function drop(before: Table, hand: Hand): { table: Table; fit: Fit | null } {
  const held = before.held.find((h) => h.hand === hand);
  if (!held) return { table: before, fit: null };
  let t: Table = { ...before, held: before.held.filter((h) => h !== held) };
  const reach = near(t.size);
  const inHand = new Set(t.held.map((h) => t.of[h.piece]!));
  let group = t.of[held.piece]!;
  let how: Fit['how'] | null = null;

  const joinTo = (other: number) => {
    const groups = new Map(t.groups);
    groups.delete(group);
    if (other !== PLACED) groups.set(other, { ...groups.get(other)!, z: top(t) });
    const from = group;
    t = { ...t, of: t.of.map((g) => (g === from ? other : g)), groups };
    group = other;
  };
  const isHome = () => {
    const at = t.groups.get(group)!;
    return Math.abs(at.x) < reach && Math.abs(at.y) < reach;
  };
  const beside = () => {
    const at = t.groups.get(group)!;
    for (const piece of piecesIn(t, group))
      for (const n of neighbours(t.size, piece)) {
        const other = t.of[n]!;
        if (other === group || other === PLACED || inHand.has(other)) continue;
        const there = t.groups.get(other)!;
        if (Math.abs(there.x - at.x) < reach && Math.abs(there.y - at.y) < reach) return other;
      }
    return null;
  };
  for (let other = isHome() ? null : beside(); other !== null; other = isHome() ? null : beside()) {
    joinTo(other);
    how = 'join';
  }
  // A whole picture beside the board has earned its place on it.
  if (isHome() || piecesIn(t, group).length === t.size) {
    joinTo(PLACED);
    how = solved(t) ? 'solved' : 'place';
  }
  if (!how) return { table: t, fit: null };
  const mine = piecesIn(before, before.of[held.piece]!);
  return { table: { ...t, fits: { ...t.fits, [hand]: (t.fits[hand] ?? 0) + 1 } }, fit: { hand, how, pieces: how === 'join' ? piecesIn(t, group) : mine } };
}

/** Lays loose pieces side by side around the board again, each as near as there is room. */
export function tidy(t: Table): Table {
  const { w, h } = gridOf(t.size);
  const groups = new Map(t.groups);
  const inHand = new Set(t.held.map((held) => t.of[held.piece]!));
  const all = stack(t);
  const taken = all.filter((g) => g.pieces.length > 1).flatMap((g) => g.pieces.map((p) => ({ x: homeOf(t.size, p).x + groups.get(g.id)!.x, y: homeOf(t.size, p).y + groups.get(g.id)!.y })));
  const free = slots(t.size).filter((s) => !taken.some((p) => Math.abs(p.x - s.x) < w * 0.95 && Math.abs(p.y - s.y) < h * 0.95));
  for (const { id, pieces } of all) {
    if (pieces.length > 1 || inHand.has(id) || !free.length) continue;
    const home = homeOf(t.size, pieces[0]!);
    const at = groups.get(id)!;
    const far = (s: { x: number; y: number }) => Math.hypot(s.x - home.x - at.x, s.y - home.y - at.y);
    const spot = free.reduce((a, b) => (far(b) < far(a) ? b : a));
    free.splice(free.indexOf(spot), 1);
    groups.set(id, { ...at, x: spot.x - home.x, y: spot.y - home.y });
  }
  return { ...t, groups };
}
