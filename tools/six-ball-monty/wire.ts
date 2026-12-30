/** What a phone and the screen say to each other. It comes from another device, so every message is checked. */
import type { FromCast } from '../../src/motion/mirror.ts';
import { MOST, PACES, type Input, type Kind, type Match, type MatchEvent, type Pace, type Player, type Side } from './match.ts';
import { EIGHT, EMPTY, FIRST_X, HIGH, LAST_X, SHAPES, SPAN, SPOTS, type Ball, type Group, type Shape } from './rack.ts';
import type { Result } from './results.ts';
import type { Act, Due, Phase, Table, Tally } from './table.ts';
import type { Names } from './text.ts';

export type FromPhone =
  /** `at` is on the screen's clock, or null while that isn't known. */
  | { k: 'act'; seq: number; at: number | null; act: Act }
  | { k: 'ping'; at: number }
  | { k: 'start' };

/** What a phone can't tell from the match itself, which it runs too: see mirror.ts. */
export interface PhoneView {
  k: 'view';
  /** Which player it is, or null while it only watches. */
  player: Player | null;
  /** How many are in. */
  players: number;
  names: Names;
  /** There is a big screen for everybody, with the sound on. Without one, each phone makes its own. */
  shared: boolean;
  /** Of the last game, until the next. */
  results: readonly Result[];
}
export type ToPhone =
  | PhoneView
  | { k: 'pong'; at: number; now: number }
  /** Something happened to whoever holds this gamepad. 0 to 1. */
  | { k: 'feel'; force: number };
export type Said = ToPhone | FromCast;

// ---------- Making it small ----------

/** Balls as [id, colour, where] one after the other. */
function packTable(t: Table): object {
  const { board, ...rest } = t;
  return { ...rest, balls: SPOTS.flatMap((i) => (board[i] ? [board[i].id, board[i].c, i] : [])) };
}
/** Everything the next tick depends on. What has happened already is left out. */
export const packMatch = ({ events, ...m }: Match): object => ({ ...m, sides: m.sides.map((side) => ({ ...side, table: packTable(side.table) })) });

// ---------- Reading it ----------

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;
const whole = (v: unknown, lo: number, hi: number): v is number => num(v, lo, hi) && Number.isInteger(v);
const MANY = Number.MAX_SAFE_INTEGER;
const words = (v: unknown): v is string => typeof v === 'string' && v.length <= 60;
const fields = (data: unknown) => (typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : null);
const listOf = <T>(v: unknown, most: number, read: (item: unknown) => T | null): T[] | null => {
  if (!Array.isArray(v) || v.length > most) return null;
  const out = v.map(read);
  return out.some((item) => item === null) ? null : (out as T[]);
};
const real = new Set(SPOTS);
const aSpot = (v: unknown): number | null => (typeof v === 'number' && real.has(v) ? v : null);

function readAct(data: unknown): Act | null {
  const a = fields(data);
  if (a?.do === 'shift' && whole(a.by, -SPAN, SPAN) && a.by) return { do: 'shift', by: a.by };
  if (a?.do === 'turn' && (a.by === 1 || a.by === -1)) return { do: 'turn', by: a.by };
  if (a?.do === 'drop') return { do: 'drop' };
  if (a?.do === 'soft' && typeof a.on === 'boolean') return { do: 'soft', on: a.on };
  return null;
}

export function readFromPhone(data: unknown): FromPhone | null {
  const m = fields(data);
  if (m?.k === 'act') {
    const act = readAct(m.act);
    return act && whole(m.seq, 0, MANY) && (m.at === null || num(m.at, 0, MANY)) ? { k: 'act', seq: m.seq, at: m.at, act } : null;
  }
  if (m?.k === 'ping') return num(m.at, 0, MANY) ? { k: 'ping', at: m.at } : null;
  return m?.k === 'start' ? { k: 'start' } : null;
}

const TALLIED = ['popped', 'triangle', 'line', 'hexagon', 'sent', 'chain'] as const;
const PHASES: readonly Phase[] = ['falling', 'rolling', 'popping', 'switching', 'out'];

function readTable(data: unknown): Table | null {
  const t = fields(data);
  if (!t || !PHASES.includes(t.phase as Phase) || !whole(t.clock, 0, MANY) || !whole(t.dealt, 0, MANY) || !whole(t.chain, 0, 99) || typeof t.soft !== 'boolean' || typeof t.served !== 'boolean' || (t.lean !== 1 && t.lean !== -1) || !whole(t.lock, 0, MANY) || !whole(t.resets, 0, MANY)) return null;
  const counts = fields(t.tally);
  if (!counts || !TALLIED.every((name) => whole(counts[name], 0, MANY))) return null;
  const balls = listOf(t.balls, 3 * SPOTS.length, (v) => (whole(v, 0, MANY) ? v : null));
  if (!balls || balls.length % 3) return null;
  const board: (Ball | null)[] = [...EMPTY];
  for (let k = 0; k < balls.length; k += 3) {
    const [id, c, i] = [balls[k]!, balls[k + 1]!, balls[k + 2]!];
    if (c > EIGHT || !real.has(i)) return null;
    board[i] = { id, c };
  }
  let piece: Table['piece'] = null;
  if (t.piece !== null) {
    const p = fields(t.piece);
    const colours = listOf(p?.colours, 3, (v) => (whole(v, 0, EIGHT) ? v : null));
    if (!p || colours?.length !== 3 || !whole(p.id, 0, MANY) || !whole(p.x, FIRST_X, LAST_X) || !num(p.y, 0, HIGH + 4) || !whole(p.turn, 0, 5)) return null;
    piece = { colours: colours as [number, number, number], id: p.id, x: p.x, y: p.y, turn: p.turn };
  }
  const groups = listOf(t.groups, 20, (v): Group | null => {
    const g = fields(v);
    const [spots, outline] = [listOf(g?.spots, SPOTS.length, aSpot), listOf(g?.outline, 6, aSpot)];
    const shape = g?.shape === null ? null : SHAPES.find((s) => s === g?.shape);
    return spots?.length && outline && shape !== undefined && whole(g!.c, 0, EIGHT) && (!shape || outline.length === 6) ? { c: g!.c, spots, outline, shape: shape as Shape | null } : null;
  });
  const due = listOf(t.due, 400, (v): Due | null => {
    const d = fields(v);
    return d && whole(d.balls, 0, 999) && typeof d.trick === 'boolean' && whole(d.at, 0, MANY) ? { balls: d.balls, trick: d.trick, at: d.at } : null;
  });
  if (!groups || !due || (t.phase === 'popping' && !groups.length)) return null;
  const tally = Object.fromEntries(TALLIED.map((name) => [name, counts[name]])) as unknown as Tally;
  return { phase: t.phase as Phase, clock: t.clock, dealt: t.dealt, lock: t.lock, resets: t.resets, chain: t.chain, soft: t.soft, served: t.served, lean: t.lean, board, piece, groups, due, tally };
}

const aKind = (v: unknown): Kind | null => (v === 'person' || v === 'monty' ? v : null);
const aPace = (v: unknown): Pace | undefined => PACES.find((pace) => pace === v);

export function readMatch(data: unknown): Match | null {
  const m = fields(data);
  const pace = aPace(m?.pace);
  if (!m || !pace || !whole(m.tick, 0, MANY) || !whole(m.clock, 0, MANY) || !whole(m.seed, 0, MANY)) return null;
  const { phase } = m;
  if (phase !== 'idle' && phase !== 'ready' && phase !== 'play' && phase !== 'over') return null;
  const sides = listOf(m.sides, MOST, (v): Side | null => {
    const side = fields(v);
    const [kind, table] = [aKind(side?.kind), readTable(side?.table)];
    return kind && table && whole(side!.next, 0, MOST - 1) && (side!.place === null || whole(side!.place, 1, MOST)) ? { kind, table, next: side!.next, place: side!.place } : null;
  });
  return sides && (sides.length || phase === 'idle') ? { tick: m.tick, phase, clock: m.clock, pace, seed: m.seed, sides, events: [] } : null;
}

export function readInput(data: unknown): Input | null {
  const m = fields(data);
  if (m?.k === 'stop') return { k: 'stop' };
  if (m?.k === 'act') {
    const act = readAct(m.act);
    return act && whole(m.player, 0, MOST - 1) ? { k: 'act', player: m.player, act } : null;
  }
  const [kinds, pace] = [listOf(m?.kinds, MOST, aKind), aPace(m?.pace)];
  return m?.k === 'start' && kinds?.length && pace && whole(m.seed, 0, MANY) ? { k: 'start', kinds, pace, seed: m.seed } : null;
}

const aResult = (v: unknown): Result | null => {
  const r = fields(v);
  if (!r || !words(r.name) || !(r.player === null || whole(r.player, 0, MOST - 1)) || !whole(r.place, 1, MOST)) return null;
  const { name, player, place, wins, popped, shapes, sent, chain } = r;
  return whole(wins, 0, MANY) && whole(popped, 0, MANY) && whole(shapes, 0, MANY) && whole(sent, 0, MANY) && whole(chain, 0, MANY) ? { name, player, place, wins, popped, shapes, sent, chain } : null;
};

export function readToPhone(data: unknown): ToPhone | null {
  const m = fields(data);
  if (m?.k === 'pong') return num(m.at, 0, MANY) && num(m.now, 0, MANY) ? { k: 'pong', at: m.at, now: m.now } : null;
  if (m?.k === 'feel') return num(m.force, 0, 1) ? { k: 'feel', force: m.force } : null;
  if (m?.k !== 'view') return null;
  const { player, players, shared } = m;
  const names = Array.isArray(m.names) && m.names.length <= MOST && m.names.every((name) => name === null || words(name)) ? (m.names as Names) : null;
  const results = listOf(m.results, MOST, aResult);
  return names && results && (player === null || whole(player, 0, MOST - 1)) && whole(players, 0, MOST) && typeof shared === 'boolean' ? { k: 'view', player, players, names, shared, results } : null;
}

/** How hard a phone or gamepad shakes for what has just happened to its table, 0 to 1. */
export function feltBy(e: MatchEvent): number {
  if (e.kind === 'out') return 1;
  if (e.kind === 'switch') return 0.9;
  if (e.kind === 'eights') return 0.7;
  return e.kind === 'pop' ? (e.shape ? 0.6 : 0.3) : 0;
}
