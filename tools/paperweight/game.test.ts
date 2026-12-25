import { describe, expect, it } from 'vitest';
import { encode, type Stroke } from '../../src/drawing/ink.ts';
import { abandoned, blows, boutOn, canStart, cornerOf, ENTRANCE_MS, here, initial, reduce, tally, voters, waitingFor, winnerOf, type Bout, type Config, type Corner, type Event, type Fighter, type State } from './game.ts';
import { IDEAS } from './ideas.ts';

const CONFIG: Config = { titles: 'deal', pace: 'normal' };
const dot: Stroke = { c: 0, w: 0, p: encode([{ x: 5, y: 5 }]) };

/** A ring with a clock that only moves when told. */
class Hall {
  now = 1000;
  s: State;
  constructor(people: number, config: Partial<Config> = {}) {
    this.s = initial({ ...CONFIG, ...config }, this.now);
    for (let seat = 0; seat < people; seat++) this.do({ k: 'join', seat, name: `P${seat}` });
  }
  do(e: Event): this {
    this.s = reduce(this.s, e, this.now);
    return this;
  }
  wait(ms: number, step = 200): this {
    for (let t = 0; t < ms; t += step) {
      this.now += step;
      this.do({ k: 'tick' });
    }
    return this;
  }
  start(seed = 7): this {
    return this.do({ k: 'start', seed });
  }
  /** Hands in a page, or an empty one. */
  hand(seat: number, words = `P${seat} r${this.s.round}`, strokes = [dot]): this {
    const { turn } = this.s;
    if (this.s.phase === 'draw') this.do({ k: 'ink', seat, turn, from: 0, strokes });
    return this.do({ k: 'words', seat, turn, text: words }).do({ k: 'done', seat, turn, done: true });
  }
  everyone(): this {
    for (const seat of waitingFor(this.s)) this.hand(seat);
    return this;
  }
  drawAll(): this {
    return this.everyone().everyone();
  }
  /** Up to the vote, or past a bout without one. */
  toVote(): this {
    const { at } = this.s;
    while (this.s.phase === 'bout' && this.s.at === at && this.s.beat !== 'vote') this.wait(200);
    return this;
  }
  vote(choose: (seat: number, bout: Bout) => Corner): this {
    for (const seat of voters(this.s)) this.do({ k: 'vote', seat, turn: this.s.turn, corner: choose(seat, boutOn(this.s)!) });
    return this;
  }
  /** Until the next bout or the end. */
  finish(): this {
    const { at } = this.s;
    while (this.s.phase === 'bout' && this.s.at === at) this.wait(200);
    return this;
  }
}
const seatOf = (s: State, f: Fighter | null) => s.players[f!.by]!.seat;

describe('drawing', () => {
  it.each([3, 4, 5, 6, 7, 8])('with %i players, every title gets two fighters, and nobody draws for their own', (n) => {
    const hall = new Hall(n, { titles: 'write' }).start();
    expect(hall.s.phase).toBe('write');
    for (const seat of here(hall.s)) hall.hand(seat, `title ${seat}`);
    hall.drawAll();
    const { bouts, players } = hall.s;
    expect(bouts).toHaveLength(n);
    const rivals = players.map(() => new Set<number>());
    for (const { title, corners } of bouts) {
      const [a, b] = [corners[0]!.by, corners[1]!.by];
      expect(title.words).toBe(`title ${players[title.by!]!.seat}`);
      expect(new Set([a, b, title.by]).size).toBe(3);
      rivals[a]!.add(b);
      rivals[b]!.add(a);
    }
    for (const met of rivals) expect(met.size).toBe(2);
  });

  it('takes the box’s title from whoever has none, and can skip that step', () => {
    const hall = new Hall(3, { titles: 'write' }).start().do({ k: 'hurry' });
    expect(hall.s.titles.every((t) => t.by === null && IDEAS.includes(t.words))).toBe(true);
    expect(new Hall(3).start().s.phase).toBe('draw');
  });

  it('needs three', () => {
    expect(canStart(new Hall(2).s)).toBe(false);
    expect(new Hall(2).start().s.phase).toBe('idle');
  });

  it('goes on when time is up, with whatever is on the page', () => {
    const hall = new Hall(3).start();
    hall.do({ k: 'ink', seat: 0, turn: hall.s.turn, from: 0, strokes: [dot] }).wait(92_000);
    expect(hall.s.round).toBe(1);
    expect(hall.s.drawn[0]!.filter(Boolean)).toMatchObject([{ name: 'No Name' }]);
    // A page from the step before doesn't land in this one.
    hall.do({ k: 'done', seat: 0, turn: hall.s.turn - 1, done: true });
    expect(waitingFor(hall.s)).toHaveLength(3);
  });

  it('waits a while for a phone that has gone, but not for ever, and not with nobody there', () => {
    const hall = new Hall(4).start().do({ k: 'leave', seat: 3 });
    for (const seat of [0, 1, 2]) hall.hand(seat);
    expect(hall.wait(10_000).s.round).toBe(0);
    expect(hall.wait(6000).s.round).toBe(1);
    expect(abandoned(hall.wait(20_000).s)).toEqual([]);
    for (const seat of [0, 1, 2]) hall.do({ k: 'leave', seat });
    const { round, ends } = hall.s;
    hall.wait(200_000);
    expect(hall.s.round).toBe(round);
    expect(hall.s.ends).toBeGreaterThan(ends!);
  });
});

describe('a bout', () => {
  it('is voted on by everybody but the two who drew, and also by latecomers', () => {
    const hall = new Hall(4).start().do({ k: 'join', seat: 6, name: 'Late' }).drawAll().toVote();
    const bout = boutOn(hall.s)!;
    const artists = bout.corners.map((f) => seatOf(hall.s, f));
    expect(voters(hall.s)).toHaveLength(3);
    expect(voters(hall.s)).toContain(6);
    for (const seat of artists) {
      expect(voters(hall.s)).not.toContain(seat);
      hall.do({ k: 'vote', seat, turn: hall.s.turn, corner: 0 });
    }
    expect(tally(boutOn(hall.s)!)).toEqual([0, 0]);
    // People can change their minds until the last vote is in.
    const [first, ...rest] = voters(hall.s) as [number, ...number[]];
    const { turn } = hall.s;
    hall.do({ k: 'vote', seat: first, turn, corner: 0 }).do({ k: 'vote', seat: first, turn, corner: 1 });
    expect(hall.s.beat).toBe('vote');
    for (const seat of rest) hall.do({ k: 'vote', seat, turn, corner: 1 });
    expect(hall.s.beat).toBe('fight');
    expect(tally(boutOn(hall.s)!)).toEqual([0, 3]);
    expect(winnerOf(boutOn(hall.s)!)).toBe(1);
  });

  it('has no vote when only one turned up, and is left out when nobody did', () => {
    const hall = new Hall(3).start();
    // In both rounds, only the first player draws.
    const { seat } = hall.s.players[0]!;
    for (let round = 0; round < 2; round++) for (const s of waitingFor(hall.s)) hall.hand(s, 'x', s === seat ? [dot] : []);
    expect(hall.s.bouts).toHaveLength(2);
    hall.wait(4400);
    expect(hall.s.beat).toBe('entrance');
    hall.wait(ENTRANCE_MS);
    expect(hall.s.beat).toBe('result');
    // Nobody to meet in a final, so the belt goes to the only one who drew.
    hall.finish().finish();
    expect(hall.s).toMatchObject({ phase: 'end', champions: [0] });
  });

  it('ends without a winner when nobody votes, and the game does when nobody drew', () => {
    const hall = new Hall(3).start().drawAll().toVote().wait(26_400);
    expect(hall.s.beat).toBe('result');
    expect(winnerOf(boutOn(hall.s)!)).toBeNull();
    const empty = new Hall(3).start().do({ k: 'hurry' }).do({ k: 'hurry' });
    expect(empty.s).toMatchObject({ phase: 'end', champions: [] });
  });

  it('lands every vote as a blow, and the winner’s last', () => {
    const bout = (votes: Record<number, Corner>): Bout => {
      const f = { by: 0, name: '', ink: [] };
      return { title: { words: '', by: null }, corners: [f, f], votes, final: false, edge: null };
    };
    const order = (votes: Record<number, Corner>) => blows(bout(votes)).map((b) => b.corner).join('');
    expect(order({ 0: 1, 1: 1, 2: 0, 3: 1, 4: 1 })).toBe('11101');
    expect(order({ 0: 0, 1: 1 })).toBe('10');
    expect(order({ 5: 0 })).toBe('0');
    expect(blows(bout({ 3: 1, 4: 0, 6: 1 })).map((b) => b.seat).toSorted()).toEqual([3, 4, 6]);
  });
});

describe('the final', () => {
  /** Everybody votes for whoever this person drew, wherever they can. */
  const fans = (hall: Hall, of: number) => (_: number, bout: Bout): Corner => (cornerOf(bout, hall.s.players.findIndex((p) => p.seat === of)) ?? 0);

  it.each([3, 4, 5, 8])('with %i players, has the two best fighters of different people, and a new title', (n) => {
    const hall = new Hall(n).start(n).drawAll();
    for (let i = 0; i < n; i++) hall.toVote().vote(fans(hall, 1)).finish();
    const final = boutOn(hall.s)!;
    expect(final.final).toBe(true);
    const artists = final.corners.map((f) => seatOf(hall.s, f));
    expect(artists[0]).toBe(1);
    expect(artists[1]).not.toBe(1);
    expect(hall.s.titles.map((t) => t.words)).not.toContain(final.title.words);
    hall.toVote().vote(() => 1).finish();
    expect(hall.s.phase).toBe('end');
    expect(hall.s.champions.map((p) => hall.s.players[p]!.seat)).toEqual([artists[1]]);
  });

  it('gives a tie to the better record, and without one they share the belt', () => {
    const run = (first: (seat: number, bout: Bout) => Corner) => {
      const hall = new Hall(4).start().drawAll();
      for (let i = 0; i < 4; i++) hall.toVote().vote(first).finish();
      let n = 0;
      return hall.toVote().vote(() => (n++ % 2) as Corner);
    };
    // The same corner wins every bout by two to nothing, so the finalists are level.
    const level = run(() => 0);
    expect(winnerOf(boutOn(level.s)!)).toBeNull();
    expect(level.finish().s.champions).toHaveLength(2);
    // One bout goes two to nothing and the rest end in a tie.
    const hall = new Hall(4).start().drawAll();
    let split = 0;
    for (let i = 0; i < 4; i++) hall.toVote().vote(() => (i ? ((split++ % 2) as Corner) : 1)).finish();
    hall.toVote().vote(() => (split++ % 2) as Corner);
    expect(winnerOf(boutOn(hall.s)!)).toBe(0);
    expect(hall.finish().s.champions).toHaveLength(1);
  });

  it('can be played again, with other titles', () => {
    const hall = new Hall(3).start().drawAll();
    const before = hall.s.titles.map((t) => t.words);
    while (hall.s.phase !== 'end') hall.do({ k: 'hurry' });
    hall.start(8);
    expect(hall.s.phase).toBe('draw');
    for (const { words } of hall.s.titles) expect(before).not.toContain(words);
  });
});

it('stands still while the screen sleeps', () => {
  const hall = new Hall(3).start().drawAll();
  hall.wait(1000);
  hall.now += 60_000;
  hall.do({ k: 'tick' });
  expect(hall.s.beat).toBe('title');
  expect(hall.now - hall.s.since).toBe(1000);
});
