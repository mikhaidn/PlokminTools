/** What a phone and the big screen say to each other. Everything that arrives is checked. */
import { SIZES, TABLE } from './cut.ts';
import { PICTURES, PLACED, SCREEN, type Fit, type Group, type Hand, type Held, type Table } from './table.ts';

/**
 * From a phone. `h` counts what this phone has taken hold of, so that a late message about one
 * piece is never about the next. `n` counts the moves, which may arrive out of order or not at all.
 */
export type Ask =
  | { k: 'grab'; h: number; piece: number }
  | { k: 'move'; h: number; n: number; x: number; y: number }
  | { k: 'drop'; h: number; x: number; y: number }
  | { k: 'start' };

export type News =
  | {
      k: 'table';
      /** Goes up with every change. Moves belong to one version. */
      v: number;
      /** The last thing this phone took hold of that is no longer in its hand. */
      done: number;
      /** It has only just been dealt. */
      fresh: boolean;
      /** Null until somebody starts. */
      table: Table | null;
      fit: Fit | null;
      people: readonly { hand: Hand; name: string }[];
      /** Milliseconds it took, once it is solved. */
      took: number | null;
    }
  | { k: 'hands'; v: number; n: number; at: readonly { hand: Hand; x: number; y: number }[] };

const tenth = (v: number) => Math.round(v * 10) / 10;

export function packNews(news: News): object {
  if (news.k === 'hands') return { k: 'hands', v: news.v, n: news.n, at: news.at.map((h) => [h.hand, tenth(h.x), tenth(h.y)]) };
  return { ...news, table: news.table && packTable(news.table), people: news.people.map((p) => [p.hand, p.name]) };
}
export const packTable = (t: Table): object => ({
  ...t,
  groups: [...t.groups].map(([id, g]) => [id, tenth(g.x), tenth(g.y), g.z]),
  held: t.held.map((h) => [h.hand, h.piece]),
});

type Fields = Record<string, unknown>;
const fields = (v: unknown): Fields | null => (typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Fields) : null);
const count = (v: unknown, most = Number.MAX_SAFE_INTEGER): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= most;
const spot = (v: unknown): v is number => typeof v === 'number' && Math.abs(v) <= 2 * TABLE.w;
const isHand = (v: unknown): v is Hand => count(v, SCREEN);
/** A list in which every entry passes, or null. */
function every<T>(v: unknown, most: number, read: (entry: unknown) => T | null): T[] | null {
  if (!Array.isArray(v) || v.length > most) return null;
  const out = v.map(read);
  return out.includes(null) ? null : (out as T[]);
}
const row = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function readAsk(data: unknown): Ask | null {
  const m = fields(data);
  switch (m?.k) {
    case 'grab':
      return count(m.h) && count(m.piece, 95) ? { k: 'grab', h: m.h, piece: m.piece } : null;
    case 'move':
      return count(m.h) && count(m.n) && spot(m.x) && spot(m.y) ? { k: 'move', h: m.h, n: m.n, x: m.x, y: m.y } : null;
    case 'drop':
      return count(m.h) && spot(m.x) && spot(m.y) ? { k: 'drop', h: m.h, x: m.x, y: m.y } : null;
    case 'start':
      return { k: 'start' };
    default:
      return null;
  }
}

export function readTable(data: unknown): Table | null {
  const m = fields(data);
  const picture = PICTURES.find((p) => p === m?.picture);
  const size = SIZES.find((s) => s === m?.size);
  if (!m || !picture || !size || !Number.isInteger(m.seed)) return null;
  const groups = every(m.groups, size, (v): [number, Group] | null => {
    const [id, x, y, z] = row(v);
    return count(id, size - 1) && spot(x) && spot(y) && count(z) ? [id, { x, y, z }] : null;
  });
  const known = new Map(groups ?? []);
  const of = every(m.of, size, (g) => (g === PLACED || (typeof g === 'number' && known.has(g)) ? (g as number) : null));
  const held = every(m.held, SCREEN + 1, (v): Held | null => {
    const [hand, piece] = row(v);
    return isHand(hand) && count(piece, size - 1) && of?.[piece] !== PLACED ? { hand, piece } : null;
  });
  if (!groups || of?.length !== size || !held) return null;
  const fits = Object.fromEntries(Object.entries(fields(m.fits) ?? {}).filter(([hand, n]) => isHand(Number(hand)) && count(n))) as Table['fits'];
  return { picture, size, seed: m.seed as number, guide: m.guide === true, of, groups: known, held, fits };
}

function readFit(data: unknown): Fit | null {
  const m = fields(data);
  const how = (['join', 'place', 'solved'] as const).find((h) => h === m?.how);
  const pieces = every(m?.pieces, 96, (p) => (count(p, 95) ? p : null));
  return m && how && pieces && isHand(m.hand) ? { hand: m.hand, how, pieces } : null;
}

export function readNews(data: unknown): News | null {
  const m = fields(data);
  if (!m || !count(m.v)) return null;
  if (m.k === 'hands') {
    const at = every(m.at, SCREEN + 1, (v) => {
      const [hand, x, y] = row(v);
      return isHand(hand) && spot(x) && spot(y) ? { hand, x, y } : null;
    });
    return at && count(m.n) ? { k: 'hands', v: m.v, n: m.n, at } : null;
  }
  if (m.k !== 'table' || !count(m.done)) return null;
  const table = m.table === null ? null : readTable(m.table);
  if (m.table !== null && !table) return null;
  const people = every(m.people, SCREEN + 1, (v) => {
    const [hand, name] = row(v);
    return isHand(hand) && typeof name === 'string' ? { hand, name: name.slice(0, 20) } : null;
  });
  return { k: 'table', v: m.v, done: m.done, fresh: m.fresh === true, table, fit: readFit(m.fit), people: people ?? [], took: count(m.took) ? m.took : null };
}
