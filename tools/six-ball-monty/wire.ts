/** What a phone and the screen say to each other. It comes from another device, so every message is checked. */
import { MOST, type Player } from './match.ts';
import { EIGHT, EMPTY, FIRST_X, HIGH, LAST_X, ROWS, SHAPES, SPAN, SPOTS, type Ball, type Group, type Shape } from './rack.ts';
import type { Act, Due, Phase, Table } from './table.ts';

export type FromPhone =
  /** `at` is on the screen's clock, or null while that isn't known. */
  | { k: 'act'; seq: number; at: number | null; act: Act }
  | { k: 'ping'; at: number }
  | { k: 'start' };

/** What a phone has to know to draw its own table, and to go on by itself until it hears more. */
export type OwnTable = Pick<Table, 'phase' | 'clock' | 'board' | 'piece' | 'dealt' | 'soft' | 'lean' | 'chain' | 'groups' | 'due' | 'served'>;

export interface PhoneView {
  k: 'view';
  /** Which player it is, or null while it only watches. */
  player: Player | null;
  phase: 'idle' | 'ready' | 'play' | 'over';
  name: string;
  /** What it was when this was said. */
  tick: number;
  seed: number;
  speed: number;
  /** The last act that is in this. */
  seen: number;
  place: number | null;
  title: string;
  detail: string;
  table: OwnTable | null;
}
export type ToPhone = PhoneView | { k: 'pong'; at: number; now: number };

// ---------- Making it small ----------

/** Balls as [id, colour, where] one after the other. */
export function packTable(t: Table): object {
  const { phase, clock, piece, dealt, soft, lean, chain, groups, due, served } = t;
  return { phase, clock, piece, dealt, soft, lean, chain, groups, due, served, balls: SPOTS.flatMap((i) => (t.board[i] ? [t.board[i].id, t.board[i].c, i] : [])) };
}

// ---------- Reading it ----------

const num = (v: unknown, lo: number, hi: number): v is number => typeof v === 'number' && v >= lo && v <= hi;
const whole = (v: unknown, lo: number, hi: number): v is number => num(v, lo, hi) && Number.isInteger(v);
const MANY = Number.MAX_SAFE_INTEGER;
const words = (v: unknown): v is string => typeof v === 'string' && v.length <= 160;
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

const PHASES: readonly Phase[] = ['falling', 'rolling', 'popping', 'switching', 'out'];

function readTable(data: unknown): OwnTable | null {
  const t = fields(data);
  if (!t || !PHASES.includes(t.phase as Phase) || !whole(t.clock, 0, MANY) || !whole(t.dealt, 0, MANY) || !whole(t.chain, 0, 99) || typeof t.soft !== 'boolean' || typeof t.served !== 'boolean' || (t.lean !== 1 && t.lean !== -1)) return null;
  const balls = listOf(t.balls, 3 * SPOTS.length, (v) => (whole(v, 0, MANY) ? v : null));
  if (!balls || balls.length % 3) return null;
  const board: (Ball | null)[] = [...EMPTY];
  for (let k = 0; k < balls.length; k += 3) {
    const [id, c, i] = [balls[k]!, balls[k + 1]!, balls[k + 2]!];
    if (c > EIGHT || !real.has(i)) return null;
    board[i] = { id, c };
  }
  let piece: OwnTable['piece'] = null;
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
  return { phase: t.phase as Phase, clock: t.clock, dealt: t.dealt, chain: t.chain, soft: t.soft, served: t.served, lean: t.lean, board, piece, groups, due };
}

export function readToPhone(data: unknown): ToPhone | null {
  const m = fields(data);
  if (m?.k === 'pong') return num(m.at, 0, MANY) && num(m.now, 0, MANY) ? { k: 'pong', at: m.at, now: m.now } : null;
  if (m?.k !== 'view') return null;
  const { player, phase, name, tick, seed, speed, seen, place, title, detail } = m;
  if (!(player === null || whole(player, 0, MOST - 1)) || !(place === null || whole(place, 1, MOST)) || !(phase === 'idle' || phase === 'ready' || phase === 'play' || phase === 'over')) return null;
  if (!words(name) || !words(title) || !words(detail) || !whole(tick, 0, MANY) || !whole(seed, 0, MANY) || !num(speed, 0, ROWS) || !whole(seen, -1, MANY)) return null;
  const table = m.table === null ? null : readTable(m.table);
  return table || m.table === null ? { k: 'view', player, phase, name, tick, seed, speed, seen, place, title, detail, table } : null;
}

/** How hard a phone or gamepad shakes for what has just happened to its table, 0 to 1. */
export function feltBy(before: PhoneView | null, after: PhoneView): number {
  const [a, b] = [before?.table, after.table];
  if (!a || !b) return 0;
  if (b.phase === 'out' && a.phase !== 'out') return 1;
  if (b.phase === 'switching' && a.phase !== 'switching') return 0.9;
  if (b.phase === 'rolling' && b.served && !a.served) return 0.7;
  if (b.phase === 'popping' && (a.phase !== 'popping' || a.chain !== b.chain)) return b.groups.some((g) => g.shape) ? 0.6 : 0.3;
  return 0;
}
