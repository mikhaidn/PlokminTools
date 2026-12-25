import { expect, it } from 'vitest';
import { Mirror } from './mirror.ts';
import { deal, drop, grab, move, type Table } from './table.ts';
import { packNews, readAsk, readNews, type Ask, type News } from './wire.ts';

const start = deal({ picture: 'harbour', size: 24, seed: 5, guide: true });
const table = (v: number, done: number, t: Table | null, more: object = {}): News => ({ k: 'table', v, done, fresh: false, table: t, fit: null, people: [{ hand: 0, name: 'Ana' }], took: null, ...more });
/** Through JSON and the checks, as it travels. */
const sent = (news: News) => readNews(JSON.parse(JSON.stringify(packNews(news))))!;
const at = (t: Table | null, piece: number) => t!.groups.get(t!.of[piece]!)!;

function phone() {
  const asked: Ask[] = [];
  const mirror = new Mirror((a) => asked.push(readAsk(JSON.parse(JSON.stringify(a)))!));
  mirror.me = 0;
  mirror.heard(sent(table(1, 0, start)));
  return { mirror, asked };
}

it('gets the table across unchanged, but for rounding', () => {
  const t = grab(start, { hand: 3, piece: 4 })!;
  const news = sent(table(4, 2, t, { fit: { hand: 1, how: 'join', pieces: [1, 2] }, took: 1234 }));
  expect(news).toMatchObject({ v: 4, done: 2, fit: { hand: 1, how: 'join', pieces: [1, 2] }, took: 1234, people: [{ hand: 0, name: 'Ana' }] });
  const got = news.k === 'table' ? news.table! : null;
  expect(got).toMatchObject({ picture: 'harbour', size: 24, seed: 5, guide: true, of: t.of, held: t.held });
  expect(at(got, 7).x).toBeCloseTo(at(t, 7).x, 0);
});

it('takes nothing on trust', () => {
  const good = JSON.parse(JSON.stringify(packNews(table(1, 0, start))));
  const bad = (change: object) => readNews({ ...good, table: { ...good.table, ...change } });
  expect(readNews(good)).not.toBeNull();
  expect(bad({ of: good.table.of.slice(1) })).toBeNull();
  expect(bad({ of: good.table.of.map(() => 99) })).toBeNull();
  expect(bad({ groups: [[0, 'x', 0, 0]] })).toBeNull();
  expect(bad({ size: 1e9 })).toBeNull();
  expect(bad({ held: [[0, 77]] })).toBeNull();
  for (const ask of [null, 3, { k: 'grab', h: 1, piece: -1 }, { k: 'move', h: 1, n: 1, x: 1e9, y: 0 }, { k: 'drop', h: 1 }]) expect(readAsk(ask)).toBeNull();
});

it('shows its own move at once, and until the big screen has seen it', () => {
  const { mirror, asked } = phone();
  expect(mirror.grab(3)).toBe(true);
  mirror.move(-50, 200);
  mirror.report();
  expect(at(mirror.table, 3)).toMatchObject({ x: -50, y: 200 });
  expect(mirror.table!.held).toMatchObject([{ hand: 0, piece: 3 }]);
  // Somebody else's news from before the big screen heard of it doesn't pull the piece back.
  mirror.heard(sent(table(2, 0, start)));
  expect(at(mirror.table, 3)).toMatchObject({ x: -50, y: 200 });
  mirror.drop();
  mirror.heard(sent(table(3, 0, grab(start, { hand: 0, piece: 3 }))));
  expect(at(mirror.table, 3)).toMatchObject({ x: -50, y: 200 });
  expect(mirror.table!.held).toEqual([]);
  // Now it has been dropped there too, and the big screen's word counts.
  const done = drop(move(grab(start, { hand: 0, piece: 3 })!, 0, -48, 200), 0).table;
  mirror.heard(sent(table(4, 1, done)));
  expect(at(mirror.table, 3)).toMatchObject({ x: -48, y: 200 });
  expect(asked.map((a) => a.k)).toEqual(['grab', 'move', 'drop']);
});

it('gives a piece back when somebody else was faster', () => {
  const { mirror } = phone();
  mirror.grab(3);
  mirror.move(0, 300);
  mirror.heard(sent(table(2, 1, grab(start, { hand: 1, piece: 3 }))));
  expect(mirror.holding).toBe(false);
  expect(mirror.table!.held).toMatchObject([{ hand: 1, piece: 3 }]);
  expect(mirror.grab(3)).toBe(false);
  expect(mirror.grab(4)).toBe(true);
});

it('follows other hands, and ignores moves that are late', () => {
  const { mirror } = phone();
  mirror.heard(sent(table(2, 0, grab(start, { hand: 1, piece: 3 }))));
  const hands = (v: number, n: number, x: number): News => ({ k: 'hands', v, n, at: [{ hand: 1, x, y: 10 }] });
  expect(mirror.heard(sent(hands(2, 2, 20)))).toBe(true);
  expect(mirror.heard(sent(hands(2, 1, 10)))).toBe(false);
  expect(mirror.heard(sent(hands(1, 9, 90)))).toBe(false);
  expect(at(mirror.table, 3).x).toBe(20);
});

it('lets go of everything when the connection is lost or a new puzzle is dealt', () => {
  const { mirror } = phone();
  mirror.grab(3);
  mirror.lost();
  expect(mirror.holding).toBe(false);
  mirror.grab(3);
  mirror.heard(sent(table(5, 0, start, { fresh: true })));
  expect(mirror.holding).toBe(false);
});
