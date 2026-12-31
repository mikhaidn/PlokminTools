/** One player's table: three balls come down, roll into place, and once six of a colour touch, that colour goes. Pure, a tick at a time. */
import { clear, COLOURS, EIGHT, EMPTY, ENOUGH, FIRST_X, groupsOf, HIGH, LAST_X, release, restAt, roll, rowOf, SPAN, SPOTS, taken, type Ball, type Board, type Group, type Piece, type Shape, type Side, type Three } from './rack.ts';

export const TICKS = 60;
export const MS_PER_TICK = 1000 / TICKS;

/** Ticks from place to place for a ball that rolls. */
export const ROLL_TICKS = 3;
/** How long six balls are lit before they go. A shape gets longer, so everybody sees it. */
export const POP_TICKS = 24;
export const SHAPE_TICKS = 44;
/** How long the switch takes. */
export const SWITCH_TICKS = 54;
/** A piece that lies on something can still be moved for this long. */
const LOCK_TICKS = 30;
/** Every move starts that time again, but only so often. */
const MOST_RESETS = 14;
/** Rows a tick with the thumb down. */
const SOFT = 0.4;
/** A piece moved or turned against a ball climbs it if it is no higher than this. */
const CLIMB = 1.05;
const SPAWN_Y = HIGH + 0.9;
const SPAWN_X = (SPAN - 1) / 2;
/** No more eight-balls than this come down for every piece. The others wait. */
export const MOST_AT_ONCE = 12;

/** What each shape sends. Every pop before it in the same chain adds to it. */
export const POWER: Readonly<Record<Shape, number>> = { triangle: 4, line: 6, hexagon: 8 };
export const CHAIN_BONUS = 2;

export type Act = { do: 'shift'; by: number } | { do: 'turn'; by: Side } | { do: 'drop' } | { do: 'soft'; on: boolean };

/** On its way to this table. */
export interface Due {
  readonly balls: number;
  /** A hexagon also makes the balls on the table change places. */
  readonly trick: boolean;
  /** The tick at which it is here, and comes down. */
  readonly at: number;
}

export interface Tally {
  readonly popped: number;
  readonly triangle: number;
  readonly line: number;
  readonly hexagon: number;
  readonly sent: number;
  readonly chain: number;
}

export type Phase = 'falling' | 'rolling' | 'popping' | 'switching' | 'out';
export interface Table {
  readonly phase: Phase;
  /** Ticks in this phase. */
  readonly clock: number;
  readonly board: Board;
  /** In any phase but falling it hangs where it is, and nobody can move it: see `arrive`. */
  readonly piece: Piece | null;
  /** How many pieces there have been. */
  readonly dealt: number;
  readonly lock: number;
  readonly resets: number;
  readonly soft: boolean;
  /** Where a ball rolls that could go either way: the way the piece was last moved. */
  readonly lean: Side;
  /** Pops since the last piece landed. */
  readonly chain: number;
  /** What is lit. */
  readonly groups: readonly Group[];
  readonly due: readonly Due[];
  /** Eight-balls came down since the last piece landed, so no more do until the next has. */
  readonly served: boolean;
  readonly tally: Tally;
}

/** What the table sees of the match around it. */
export interface Around {
  readonly tick: number;
  readonly seed: number;
  /** Rows a tick. */
  readonly speed: number;
}
export type Happening =
  | { kind: 'land' }
  | { kind: 'pop'; chain: number; groups: readonly Group[]; shape: Shape | null }
  | { kind: 'attack'; balls: number; trick: boolean; shape: Shape; spots: readonly number[]; c: number }
  | { kind: 'eights'; balls: number }
  | { kind: 'switch' }
  | { kind: 'out' };
export interface Stepped {
  table: Table;
  happened: readonly Happening[];
}

// ---------- Chance, the same for the same seed ----------

function random(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffled<T>(list: readonly T[], next: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** Every ten pieces hold six balls of each colour, so nobody waits for one for long. */
const BAG = (COLOURS * ENOUGH) / 3;
const bags = new Map<string, readonly Three[]>();
/**
 * One piece in it is all of a colour, and one for every other colour has two: something to build
 * a shape with. The rest is as it comes.
 */
function fill(next: () => number): readonly Three[] {
  const [whole = 0, ...others] = shuffled(Array.from({ length: COLOURS }, (_, c) => c), next);
  const rest = shuffled([...Array<number>(3).fill(whole), ...others.flatMap((c) => Array<number>(4).fill(c))], next);
  const take = (n: number) => rest.splice(0, n);
  const pieces = [[whole, whole, whole], ...others.map((c) => [c, c, ...take(1)]), ...Array.from({ length: BAG - COLOURS }, () => take(3))];
  return shuffled(pieces, next).map((p) => shuffled(p, next) as unknown as Three);
}
/** The nth piece. Everybody gets the same ones. */
export function dealtAt(seed: number, n: number): Three {
  const number = Math.floor(n / BAG);
  const key = `${seed}/${number}`;
  let bag = bags.get(key);
  if (!bag) {
    if (bags.size > 40) bags.clear();
    bags.set(key, (bag = fill(random(seed + number * 7919))));
  }
  return bag[n % BAG]!;
}

// ---------- The table ----------

export function freshTable(seed: number): Table {
  const tally: Tally = { popped: 0, triangle: 0, line: 0, hexagon: 0, sent: 0, chain: 0 };
  return deal({ phase: 'falling', clock: 0, board: EMPTY, piece: null, dealt: 0, lock: 0, resets: 0, soft: false, lean: 1, chain: 0, groups: [], due: [], served: false, tally }, seed);
}

/** Each table counts its own balls: three for every piece, and eight-balls from far above. */
const FIRST_EIGHT = 1_000_000;

function deal(t: Table, seed: number): Table {
  const piece: Piece = { colours: dealtAt(seed, t.dealt), id: t.dealt * 3, x: SPAWN_X, y: SPAWN_Y, turn: 0 };
  return { ...t, phase: 'falling', clock: 0, piece, dealt: t.dealt + 1, lock: 0, resets: 0, chain: 0, groups: [] };
}

export function act(t: Table, a: Act): Table {
  // A thumb that is down stays down for the next piece.
  if (a.do === 'soft') return t.soft === a.on ? t : { ...t, soft: a.on };
  const { piece, board } = t;
  if (t.phase !== 'falling' || !piece) return t;
  if (a.do === 'drop') return land({ ...t, piece: { ...piece, y: restAt(board, piece.x, piece.turn) } });
  let next = piece;
  let lean = t.lean;
  if (a.do === 'shift') {
    const way: Side = a.by < 0 ? -1 : 1;
    lean = way;
    for (let k = Math.abs(a.by); k > 0; k--) {
      const x = next.x + way;
      if (x < FIRST_X || x > LAST_X) break;
      const rest = restAt(board, x, next.turn);
      if (rest - next.y > CLIMB) break;
      next = { ...next, x, y: Math.max(next.y, rest) };
    }
  } else {
    const turn = (next.turn + a.by + 6) % 6;
    // It turns around its middle, which is a third of a row lower with the point up.
    const y = next.y + (turn % 2 ? -1 / 3 : 1 / 3);
    // Beside a slope, half a ball over may be what it takes.
    const fits = [0, t.lean, -t.lean].map((dx) => next.x + dx).filter((x) => x >= FIRST_X && x <= LAST_X).map((x) => ({ x, rest: restAt(board, x, turn) }));
    const at = fits.find((f) => f.rest - y <= CLIMB);
    if (!at) return t;
    next = { ...next, x: at.x, turn, y: Math.max(y, at.rest) };
  }
  if (next === piece) return lean === t.lean ? t : { ...t, lean };
  const again = t.lock > 0 && t.resets < MOST_RESETS;
  return { ...t, piece: next, lean, lock: again ? 0 : t.lock, resets: t.resets + Number(again) };
}

/** The three are let go, and are on their way at once. */
function land(t: Table): Table {
  const board = release(t.board, t.piece!);
  return { ...t, phase: 'rolling', clock: 0, board: roll(board, t.lean) ?? board, piece: null, served: false };
}

/**
 * What was sent here comes down at once. A piece that is still in the air hangs there until
 * all of it has settled, so whoever holds it is locked in.
 */
function arrive(t: Table, { tick, seed }: Around): Stepped | null {
  if (t.served || !t.due.some((d) => d.at <= tick)) return null;
  if (t.due.some((d) => d.at <= tick && d.trick)) {
    const due = t.due.map((d) => (d.at <= tick ? { ...d, trick: false } : d)).filter((d) => d.balls || d.trick);
    return { table: { ...t, phase: 'switching', clock: 0, board: switched(t.board, seed + tick), due }, happened: [{ kind: 'switch' }] };
  }
  let left = MOST_AT_ONCE;
  const due = t.due.flatMap((d) => {
    const now = d.at <= tick ? Math.min(left, d.balls) : 0;
    left -= now;
    return d.balls > now ? [{ ...d, balls: d.balls - now }] : [];
  });
  const balls = MOST_AT_ONCE - left;
  return { table: { ...t, phase: 'rolling', clock: 0, board: withEights(t.board, balls, seed + tick), due, served: true }, happened: [{ kind: 'eights', balls }] };
}

/** All is still. What now? */
function look(t: Table, around: Around): Stepped {
  const groups = groupsOf(t.board);
  if (groups.length) return pop(t, groups);
  const arrived = arrive(t, around);
  if (arrived) return arrived;
  if (SPOTS.some((i) => t.board[i] && rowOf(i) >= HIGH)) return { table: { ...t, phase: 'out', clock: 0, piece: null, due: [] }, happened: [{ kind: 'out' }] };
  const { piece } = t;
  if (!piece) return { table: deal(t, around.seed), happened: [] };
  // It goes on from where it hung, or from on top of what has come down there.
  const y = Math.max(piece.y, restAt(t.board, piece.x, piece.turn));
  return { table: { ...t, phase: 'falling', clock: 0, piece: { ...piece, y }, lock: 0, resets: 0, chain: 0 }, happened: [] };
}

function pop(t: Table, groups: readonly Group[]): Stepped {
  const chain = t.chain + 1;
  const shaped = groups.filter((g) => g.shape);
  const best = (['hexagon', 'line', 'triangle'] as const).find((s) => shaped.some((g) => g.shape === s)) ?? null;
  const count = (s: Shape) => shaped.filter((g) => g.shape === s).length;
  const happened: Happening[] = [{ kind: 'pop', chain, groups, shape: best }];
  let balls = shaped.reduce((sum, g) => sum + POWER[g.shape!], 0);
  if (balls) balls += (chain - 1) * CHAIN_BONUS;
  const { tally } = t;
  const next: Table = {
    ...t, phase: 'popping', clock: 0, chain, groups,
    tally: { popped: tally.popped + taken(t.board, groups).length, triangle: tally.triangle + count('triangle'), line: tally.line + count('line'), hexagon: tally.hexagon + count('hexagon'), sent: tally.sent + balls, chain: Math.max(tally.chain, chain) },
  };
  if (!best) return { table: next, happened };
  // What was coming here goes first.
  let left = balls;
  const due = t.due.flatMap((d) => {
    const met = Math.min(left, d.balls);
    left -= met;
    return d.balls > met ? [{ ...d, balls: d.balls - met }] : [];
  });
  if (left) {
    const from = shaped.find((g) => g.shape === best)!;
    happened.push({ kind: 'attack', balls: left, trick: best === 'hexagon', shape: best, spots: from.outline, c: from.c });
  }
  return { table: { ...next, due }, happened };
}

/** Eight-balls high above, spread out evenly. */
function withEights(board: Board, balls: number, seed: number): Board {
  const next = random(seed);
  const above: number[] = [];
  for (let r = HIGH + 4; above.length < balls; r++) above.push(...shuffled(SPOTS.filter((i) => rowOf(i) === r), next));
  const out = [...board];
  above.slice(0, balls).forEach((i, k) => (out[i] = { id: FIRST_EIGHT + (seed % 1e6) * 100 + k, c: EIGHT }));
  return out;
}

/** Every coloured ball changes places with another. Nobody gets six out of it, if that can be helped. */
export function switched(board: Board, seed: number): Board {
  const next = random(seed);
  const from = SPOTS.filter((i) => board[i] && board[i].c !== EIGHT);
  let out: (Ball | null)[] = [...board];
  for (let tries = 0; tries < 20; tries++) {
    const to = shuffled(from, next);
    out = [...board];
    from.forEach((i, k) => (out[to[k]!] = board[i]!));
    if (!groupsOf(out).length) break;
  }
  return out;
}

export function stepTable(t: Table, around: Around): Stepped {
  const clock = t.clock + 1;
  const still = (table: Table): Stepped => ({ table, happened: [] });
  switch (t.phase) {
    case 'falling': {
      const arrived = arrive(t, around);
      if (arrived) return arrived;
      const piece = t.piece!;
      const rest = restAt(t.board, piece.x, piece.turn);
      if (piece.y > rest + 1e-6) return still({ ...t, clock, piece: { ...piece, y: Math.max(rest, piece.y - Math.max(around.speed, t.soft ? SOFT : 0)) } });
      const lock = t.lock + (t.soft ? 4 : 1);
      if (lock < LOCK_TICKS) return still({ ...t, clock, lock });
      return { table: land(t), happened: [{ kind: 'land' }] };
    }
    case 'rolling': {
      if (clock % ROLL_TICKS) return still({ ...t, clock });
      const board = roll(t.board, t.lean);
      return board ? still({ ...t, clock, board }) : look(t, around);
    }
    case 'popping': {
      if (clock < (t.groups.some((g) => g.shape) ? SHAPE_TICKS : POP_TICKS)) return still({ ...t, clock });
      return still({ ...t, phase: 'rolling', clock: 0, board: clear(t.board, t.groups), groups: [] });
    }
    case 'switching':
      return clock < SWITCH_TICKS ? still({ ...t, clock }) : look(t, around);
    case 'out':
      return still({ ...t, clock });
  }
}

/** The balls that are on their way to this table. */
export const coming = (t: Pick<Table, 'due'>): number => t.due.reduce((sum, d) => sum + d.balls, 0);
/** The row above the highest ball. */
export function heightOf(board: Board): number {
  const top = SPOTS.findLast((i) => board[i]);
  return top === undefined ? 0 : rowOf(top) + 1;
}
