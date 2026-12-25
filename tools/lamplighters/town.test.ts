import { describe, expect, it } from 'vitest';
import { GAMES } from '../lobby/games.ts';
import { doorstep, LAMPS, ROUND, TOWN, waysFrom } from './map.ts';
import { DUELS, TOGETHER } from './minis.ts';
import { dueFor, dueKey } from './pace.ts';
import * as T from './town.ts';

const people = (n: number) => Array.from({ length: n }, (_, seat) => seat);
const begin = (n: number, luck = 7, rounds = 6) => T.step(T.newTown(), { k: 'start', players: people(n), rounds, luck });
const on = (t: T.Town, ...events: T.TownEvent[]) => events.reduce(T.step, t);
const next: T.TownEvent = { k: 'next' };
const change = (t: T.Town, seat: number, to: Partial<T.Walker>): T.Town => ({ ...t, walkers: t.walkers.map((w, i) => (i === seat ? { ...w!, ...to } : w)) });
/** Somebody walking this way, with nobody after them. */
const walking = (t: T.Town, seat: number, way: number[], to: Partial<T.Walker> = {}): T.Town => ({ ...change(t, seat, to), phase: 'walk', order: [], walk: { seat, way, gone: 0, landed: false, lit: null, news: null } });
const until = (t: T.Town, done: (t: T.Town) => boolean): T.Town => {
  for (let i = 0; i < 500 && !done(t); i++) t = T.step(t, next);
  expect(done(t)).toBe(true);
  return t;
};
const kind = (k: string) => TOWN.findIndex((s) => s.kind === k);

describe('the streets', () => {
  it('never end, and reach every space from every other', () => {
    for (const start of TOWN.keys()) {
      const seen = new Set([start]);
      for (const at of seen) for (const to of TOWN[at]!.next) seen.add(to);
      expect(seen.size).toBe(TOWN.length);
    }
  });
  it('part at a corner', () => {
    expect(waysFrom(2, 2)).toEqual([[3, 4], [3, 25]]);
    expect(waysFrom(0, 1)).toEqual([[1]]);
  });
  it('have room for everybody to set out from a corner of their own', () => {
    for (const n of [2, 5, 8]) {
      const places = people(n).map((seat) => doorstep(seat, n));
      expect(new Set(places).size).toBe(n);
      expect(Math.max(...places)).toBeLessThan(ROUND);
    }
  });
});

it('only plays games that the lobby has, for as many as they take', () => {
  const game = (slug: string) => GAMES.find((g) => g.slug === slug);
  for (const m of [...TOGETHER, ...DUELS]) expect(game(m.slug)?.name).toBe(m.name);
  for (const m of TOGETHER) expect(game(m.slug)?.seats).toBe(8);
});

describe('a round', () => {
  it('has everybody throw at once, and waits for those who have a choice', () => {
    let t = on(change(begin(2), 0, { place: 2 }), next, { k: 'throw', seat: 1 });
    expect(t.plans[1]).toMatchObject({ die: expect.any(Number) });
    // Nobody throws twice.
    expect(on(t, { k: 'throw', seat: 1 })).toBe(t);
    for (let luck = 0; !t.plans[0] || t.plans[0].ways.length < 2; luck++) t = on({ ...t, luck, plans: [null, t.plans[1]!] }, { k: 'throw', seat: 0 });
    if (t.plans[1]!.take === null) t = on(t, { k: 'take', seat: 1, way: 0 });
    expect(T.planned(t)).toBe(false);
    expect(on(t, { k: 'take', seat: 0, way: 9 })).toBe(t);
    t = on(t, { k: 'take', seat: 0, way: 1 });
    expect(T.planned(t)).toBe(true);
    const { die } = t.plans[0]!;
    t = on(t, next);
    expect(t.walk).toMatchObject({ seat: 0, way: t.plans[0]!.ways[1], gone: 0 });
    expect(until(t, (s) => s.walk?.landed ?? true).walkers[0]!.matches).toBeGreaterThanOrEqual(0);
    expect(t.walk!.way).toHaveLength(die);
  });

  it('goes on without whoever has gone, or takes too long', () => {
    let t = on(begin(3), next, { k: 'away', seat: 2 });
    t = on(t, next);
    expect([t.walk!.seat, ...t.order]).toEqual([0, 1]);
    // They are back for the next one.
    t = on(t, { k: 'join', seat: 2 });
    expect(t.walkers[2]).toMatchObject({ away: false });
  });

  it('starts with somebody else every time', () => {
    const t = on({ ...begin(3), phase: 'plan', round: 2 }, next);
    expect([t.walk!.seat, ...t.order]).toEqual([1, 2, 0]);
  });
});

describe('a lamp', () => {
  const [lamp] = LAMPS as [number];
  const t = begin(3);

  it('is lit by whoever comes by with enough matches, also without stopping', () => {
    const lit = on(walking(t, 0, [lamp, lamp + 1], { matches: 9 }), next);
    expect(lit.lamps.get(lamp)).toEqual({ owner: 0, price: 10 });
    expect(lit.walkers[0]).toMatchObject({ matches: 4, place: lamp });
    expect(lit.walk!.news).toEqual({ k: 'lamp', lamp, from: null, paid: 5 });
    // The next one pays more for it.
    const poor = on(walking(lit, 1, [lamp], { matches: 9 }), next);
    expect(poor.lamps.get(lamp)!.owner).toBe(0);
    expect(on(poor, next).walk!.news).toEqual({ k: 'short', price: 10 });
    const rich = on(walking(lit, 1, [lamp], { matches: 10 }), next);
    expect(rich.lamps.get(lamp)).toEqual({ owner: 1, price: 15 });
    expect(rich.walk!.news).toMatchObject({ from: 0 });
  });

  it('is worth stopping at once it is yours, but not twice at once', () => {
    const lit = on(walking(t, 0, [lamp], { matches: 5 }), next, next);
    expect(lit.walkers[0]!.matches).toBe(0);
    const home = on(walking(lit, 0, [lamp]), next, next);
    expect(home.walk!.news).toEqual({ k: 'own' });
    expect(home.walkers[0]!.matches).toBe(3);
  });

  it('counts for two where the cat sits', () => {
    const lit = on(walking({ ...t, cat: lamp }, 2, [lamp]), next);
    expect(T.lightOf(lit, 2)).toBe(2);
    expect(T.leaders(lit)).toEqual([2]);
  });
});

describe('where they stop', () => {
  it('gives and takes matches, but never more than there are', () => {
    const t = begin(2);
    expect(on(walking(t, 0, [kind('matches')]), next, next).walkers[0]!.matches).toBe(8);
    const blown = on(walking(t, 0, [kind('gust')], { matches: 2 }), next, next);
    expect(blown.walkers[0]!.matches).toBe(0);
    expect(blown.walk!.news).toEqual({ k: 'gust', amount: -2 });
  });

  it('has something behind every door, and nobody ends up with less than nothing', () => {
    const seen = new Set<string>();
    for (let luck = 0; luck < 60; luck++) {
      const [lamp] = LAMPS as [number];
      let t = walking({ ...begin(4), luck }, 0, [kind('door')]);
      t = { ...change(t, 1, { matches: 1 }), lamps: new Map(t.lamps).set(lamp, { owner: 2, price: 10 }) };
      const total = (s: T.Town) => s.walkers.reduce((sum, w) => sum + w!.matches, 0);
      const after = on(t, next, next);
      const news = after.walk!.news!;
      if (news.k !== 'door') throw new Error('No door');
      seen.add(news.door);
      if (news.door === 'treat') expect([after.walkers.map((w) => w!.matches), total(after)]).toEqual([[10, 0, 3, 3], total(t)]);
      if (news.door === 'draught') expect(after.lamps.get(lamp)!.owner).toBeNull();
      if (news.door === 'tram') expect(after.walkers[0]!.place).toBe(after.cat);
      if (news.door === 'swap') expect(after.walkers[news.whom!]!.place).toBe(kind('door'));
      expect(Math.min(...after.walkers.map((w) => w!.matches))).toBeGreaterThanOrEqual(0);
    }
    expect([...seen].sort()).toEqual([...T.DOORS].sort());
  });
});

describe('a duel', () => {
  const stopped = on(walking(begin(4), 1, [kind('duel')]), next, next);

  it('is with whoever they like, and the others say who wins', () => {
    expect(stopped.walk!.news).toEqual({ k: 'duel', on: true });
    let t = on(stopped, next);
    expect(t.phase).toBe('challenge');
    expect(on(t, { k: 'challenge', seat: 0, whom: 2 })).toBe(t);
    expect(on(t, { k: 'challenge', seat: 1, whom: 1 })).toBe(t);
    t = on(t, { k: 'challenge', seat: 1, whom: 3 });
    expect(t).toMatchObject({ phase: 'bet', players: [1, 3], duel: { from: 1, to: 3 } });
    expect(DUELS.map((m) => m.slug)).toContain(t.game);
    // Not the two themselves.
    t = on(t, { k: 'bet', seat: 1, whom: 1 }, { k: 'bet', seat: 0, whom: 3 }, { k: 'bet', seat: 2, whom: 1 });
    expect([...t.duel!.bets]).toEqual([[0, 3], [2, 1]]);
    t = on(t, next, { k: 'result', result: { winners: [3], scores: new Map() } });
    expect(t).toMatchObject({ phase: 'pay' });
    expect(t.walkers.map((w) => w!.matches)).toEqual([8, 0, 5, 11]);
  });

  it('pays nothing when it was called off, and there isn’t another one the round after', () => {
    let t = on(stopped, next, next, next, { k: 'result', result: null });
    expect(t.pays).toEqual([]);
    t = on(t, next);
    expect(t).toMatchObject({ phase: 'plan', round: 2, challenger: null });
    t = on(walking(t, 0, [kind('duel')]), next, next);
    expect(t.walk!.news).toEqual({ k: 'duel', on: false });
  });
});

describe('a game between turns', () => {
  const spun = (n: number, round = 1) => until({ ...begin(n), round, phase: 'plan', duelled: round }, (t) => t.phase === 'spin');

  it('pays by place, a tie as the better one, and twice as much in the last round', () => {
    const t = on(spun(5), next);
    const scores = new Map([[0, 30], [1, 12], [2, 30], [3, 5], [4, 0]]);
    const paid = on(t, { k: 'result', result: { winners: [0, 2], scores } });
    expect(paid.pays.map((p) => [p.seat, p.place, p.amount])).toEqual([[0, 1, 10], [2, 1, 10], [1, 3, 4], [3, 4, 2], [4, 5, 2]]);
    const last = on({ ...t, round: 6 }, { k: 'result', result: { winners: [0, 2], scores } });
    expect(last.pays[0]!.amount).toBe(20);
    // A game that only says who won.
    const plain = on(t, { k: 'result', result: { winners: [3], scores: new Map() } });
    expect(plain.pays.map((p) => [p.seat, p.amount])).toEqual([[3, 10], [0, 2], [1, 2], [2, 2], [4, 2]]);
  });

  it('is another one until all have been on', () => {
    let t = begin(4, 3, 8);
    const seen: string[] = [];
    while (seen.length < 3) {
      t = until({ ...t, duelled: t.round }, (s) => s.phase === 'aside');
      seen.push(t.game!);
      t = on(t, { k: 'result', result: null }, next);
    }
    expect(new Set(seen).size).toBe(3);
  });

  it('is left out when only one of them is still there', () => {
    const t = until(on(begin(2), { k: 'away', seat: 1 }), (s) => s.phase === 'pay');
    expect(t.pays).toEqual([]);
  });
});

it('ends at dawn, with the most light ahead and matches after that', () => {
  let t = begin(2, 5, 4);
  for (let i = 0; i < 2000 && t.phase !== 'over'; i++) t = on(t, t.phase === 'aside' ? { k: 'result', result: { winners: [0], scores: new Map() } } : next);
  expect(t).toMatchObject({ phase: 'over', round: 4 });
  const [first, second] = T.standings(t);
  expect(first!.light >= second!.light).toBe(true);
  expect(T.leaders(t)).toContain(first!.seat);
});

it('lets somebody in later, with some matches to make up for it', () => {
  const t = on({ ...begin(2), round: 3 }, { k: 'join', seat: 4 });
  expect(T.seatsIn(t)).toEqual([0, 1, 4]);
  expect(t.walkers[4]!.matches).toBe(13);
  expect(t.plans).toHaveLength(5);
});

it('stands still while nobody is there, and doesn’t start the clock again for every throw', () => {
  const t = on(begin(3), next);
  expect(dueFor(on(t, { k: 'away', seat: 0 }, { k: 'away', seat: 1 }, { k: 'away', seat: 2 }))).toBeNull();
  const thrown = on(t, { k: 'throw', seat: 1 });
  expect(T.planned(thrown)).toBe(false);
  expect(dueKey(thrown)).toBe(dueKey(t));
});
