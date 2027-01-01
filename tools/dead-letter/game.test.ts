import { describe, expect, it } from 'vitest';
import { letterSpot } from './board.ts';
import { accused, CALLS, CALLS_ALONE, fingerOf, here, initial, isFake, LETTERS, OFF_MS, reduce, REVEAL, score, shownAt, telling, waitingFor, winners, type Event, type State } from './game.ts';

const names = ['Ana', 'Bo', 'Cy', 'Di', 'Ed', 'Flo', 'Gus', 'Hal'];
class Table {
  s: State;
  now = 0;
  constructor(n: number, seed = 1, config: State['config'] = { rounds: '3', pace: 'normal' }, alone = false) {
    this.s = initial(config, 0);
    for (let seat = 0; seat < n; seat++) this.do({ k: 'join', seat, name: names[seat]! });
    this.do({ k: 'start', seed, alone });
  }
  do(event: Event): this {
    this.s = reduce(this.s, event, this.now);
    return this;
  }
  /** Lets time go by, with everybody's finger where `to` says. */
  run(ms: number, to: (seat: number) => { x: number; y: number } | null = () => null): this {
    const turn = this.s.turn;
    for (let t = 0; t < ms && this.s.turn === turn; t += 20) {
      this.now += 20;
      for (const seat of this.s.word?.circle ?? []) this.do({ k: 'finger', seat, at: to(seat) });
      this.do({ k: 'tick' });
    }
    return this;
  }
  /** Where this letter of a word is on the board. */
  spot(c: string) {
    return letterSpot(this.s.word!.letters.indexOf(c), LETTERS);
  }
  /** Spells the whole word, with everybody of one mind. */
  spell(word: string): this {
    this.run(5000, () => this.s.glide.at);
    for (const c of word) {
      expect(this.s.phase).toBe('slide');
      this.run(16_000, () => this.spot(c));
      expect(this.s.phase).toBe('stamp');
      this.run(5000);
    }
    return this;
  }
  get fake(): number {
    return this.s.word!.fakes[0]!;
  }
  get honest(): number[] {
    return this.s.word!.circle.filter((seat) => !isFake(this.s, seat));
  }
  vote(seat: number, on: number | null): this {
    return this.do({ k: 'vote', seat, turn: this.s.turn, on });
  }
}
/** Deals of every size, to look for one that breaks the rules. */
const deals = [3, 4, 5, 6, 7, 8].flatMap((n) => Array.from({ length: 40 }, (_, seed) => new Table(n, seed * 977 + n)));

describe('dealing', () => {
  it('puts the true letter and the other one side by side, with every letter of the word on the board once', () => {
    for (const { s } of deals) {
      const { truth, lie, weak, letters } = s.word!;
      expect(new Set(letters).size).toBe(LETTERS);
      for (const c of truth + lie) expect(letters).toContain(c);
      const apart = Math.abs(letters.indexOf(truth[weak]!) - letters.indexOf(lie[weak]!));
      expect([1, LETTERS - 1]).toContain(apart);
    }
  });
  it('has one fake, or two from seven people on, who were shown all of it', () => {
    for (const { s } of deals) {
      const { circle, fakes, shown } = s.word!;
      expect(fakes).toHaveLength(circle.length >= 7 ? 2 : 1);
      for (const fake of fakes) expect(shown[circle.indexOf(fake)]).not.toContain(false);
    }
  });
  it('shows every letter to somebody honest, and the whole word to none of them', () => {
    for (const { s } of deals) {
      const { circle, fakes, shown, truth, weak } = s.word!;
      const honest = shown.filter((_, i) => !fakes.includes(circle[i]!));
      for (let slot = 0; slot < truth.length; slot++) expect(honest.some((h) => h[slot])).toBe(true);
      for (const h of honest) expect(h).toContain(false);
      expect(honest.filter((h) => h[weak])).toHaveLength(fakes.length);
    }
  });
  it('makes everybody a fake sooner or later, and sometimes nobody, but not in the first round', () => {
    const table = new Table(5, 3, { rounds: '7', pace: 'normal' });
    const were = new Set<number>();
    let none = 0;
    for (let game = 0; game < 12; game++) {
      for (let round = 0; round < 7; round++) {
        if (round === 0) expect(table.s.word!.fakes).toHaveLength(1);
        if (!table.s.word!.fakes.length) none++;
        for (const fake of table.s.word!.fakes) were.add(fake);
        while (table.s.phase !== 'reveal') table.do({ k: 'hurry' });
        table.do({ k: 'hurry' });
      }
      expect(table.s.phase).toBe('end');
      table.do({ k: 'start', seed: game });
    }
    expect(were.size).toBe(5);
    expect(none).toBeGreaterThan(0);
  });
});

describe('spelling', () => {
  it('begins once every finger is on, and not before', () => {
    const table = new Table(3);
    table.run(4000, (seat) => (seat ? { x: 0, y: 0 } : null));
    expect(table.s.phase).toBe('touch');
    expect(waitingFor(table.s)).toEqual([0]);
    table.run(1500, () => ({ x: 0, y: 0 }));
    expect(table.s.phase).toBe('slide');
  });
  it('spells what they pull towards, and returns to the middle in between', () => {
    const table = new Table(4);
    const { truth } = table.s.word!;
    table.run(5000, () => ({ x: 0, y: 0 })).run(9000, () => table.spot(truth[0]!));
    expect(table.s.word!.got).toBe(truth[0]);
    expect(Math.hypot(shownAt(table.s).x, shownAt(table.s).y)).toBeGreaterThan(0.7);
    table.run(1600);
    expect(Math.hypot(shownAt(table.s).x, shownAt(table.s).y)).toBeLessThan(0.05);
  });
  it('takes the nearest letter when nobody can agree', () => {
    const table = new Table(3).run(5000, () => ({ x: 0, y: 0 }));
    table.run(20_000, (seat) => (seat ? { x: 0.3, y: 0 } : { x: -2, y: 0 }));
    expect(table.s.word!.got).toHaveLength(1);
  });
  it('forgets a finger it doesn’t hear of any more', () => {
    const table = new Table(3).run(5000, () => ({ x: 0, y: 0 }));
    table.do({ k: 'finger', seat: 1, at: { x: 1, y: 0 } });
    expect(fingerOf(table.s, 1)).not.toBeNull();
    for (let i = 0; i < 100; i++) {
      table.now += 20;
      table.do({ k: 'tick' });
    }
    expect(fingerOf(table.s, 1)).toBeNull();
  });
  it('holds everything still while the screen was asleep', () => {
    const table = new Table(3).run(5000, () => ({ x: 0, y: 0 }));
    const { ends, now } = table.s;
    table.now += 60_000;
    table.do({ k: 'tick' });
    expect(table.s.phase).toBe('slide');
    expect(table.s.ends! - table.s.now).toBe(ends! - now);
  });
});

describe('hands off', () => {
  it('makes somebody let go for a while, once for each word', () => {
    const table = new Table(4).run(5000, () => ({ x: 0, y: 0 }));
    expect(table.s.calls[0]).toBe(CALLS);
    table.do({ k: 'call', seat: 0, on: 2 });
    table.do({ k: 'finger', seat: 2, at: { x: 1, y: 0 } });
    expect(fingerOf(table.s, 2)).toBeNull();
    // Not two at once, and not twice.
    table.do({ k: 'call', seat: 1, on: 3 });
    expect(table.s.off).toMatchObject({ seat: 2, by: 0 });
    table.run(OFF_MS + 40, () => ({ x: 0, y: 0 }));
    expect(fingerOf(table.s, 2)).not.toBeNull();
    table.do({ k: 'call', seat: 0, on: 3 });
    expect(table.s.off!.seat).toBe(2);
    table.do({ k: 'call', seat: 1, on: 3 });
    expect(table.s.off!.seat).toBe(3);
  });
  it('is allowed more often for somebody alone', () => {
    expect(new Table(4, 1, undefined, true).s.calls[0]).toBe(CALLS_ALONE);
  });
});

describe('votes and points', () => {
  it('gives one for a right word and two for naming the fake, who gets nothing', () => {
    const table = new Table(4);
    table.spell(table.s.word!.truth);
    const { fake, honest } = table;
    table.vote(fake, honest[0]!).vote(honest[0]!, fake).vote(honest[1]!, fake);
    expect(table.s.phase).toBe('accuse');
    table.vote(honest[2]!, null);
    expect(table.s.phase).toBe('reveal');
    expect(table.s.gains).toEqual({ [fake]: 0, [honest[0]!]: 3, [honest[1]!]: 3, [honest[2]!]: 1 });
  });
  it('gives a fake three for getting away with a lie, and one when caught', () => {
    for (const caught of [false, true]) {
      const table = new Table(4);
      table.spell(table.s.word!.lie);
      const { fake, honest } = table;
      table.vote(fake, honest[0]!);
      for (const seat of honest) table.vote(seat, caught ? fake : seat === honest[0] ? honest[1]! : honest[0]!);
      expect(table.s.gains[fake]).toBe(caught ? 1 : 3);
      expect(table.s.gains[honest[0]!]).toBe(caught ? 2 : 0);
    }
  });
  it('accuses nobody in a tie, and lets nobody vote for themselves', () => {
    const table = new Table(4);
    while (table.s.phase !== 'accuse') table.do({ k: 'hurry' });
    table.vote(0, 0);
    expect(table.s.votes).toEqual({});
    table.vote(0, 1).vote(1, 0);
    expect(accused(table.s)).toBeUndefined();
    table.vote(2, 1);
    expect(accused(table.s)).toBe(1);
    // Anybody can change their mind until the last one has voted.
    table.vote(0, null).vote(2, null);
    expect(accused(table.s)).toBeNull();
  });
  it('rewards saying that it was nobody, when it was', () => {
    const table = new Table(4);
    table.spell(table.s.word!.truth);
    table.s = { ...table.s, word: { ...table.s.word!, fakes: [] }, votes: { 0: null, 1: 2, 2: null, 3: null } };
    expect(score(table.s)).toEqual({ 0: 3, 1: 1, 2: 3, 3: 3 });
  });
  it('goes on without the vote of somebody who has left', () => {
    const table = new Table(4);
    while (table.s.phase !== 'accuse') table.do({ k: 'hurry' });
    table.do({ k: 'leave', seat: 3 });
    table.vote(0, 1).vote(1, 0).vote(2, 0);
    expect(table.s.phase).toBe('accuse');
    table.run(9000);
    expect(table.s.phase).toBe('reveal');
  });
});

it('shows the letter that went wrong', () => {
  const table = new Table(4);
  const { lie, weak } = table.s.word!;
  table.spell(lie);
  expect(telling(table.s.word!)).toBe(weak);
  expect(table.s.word!.tape[weak]!.length).toBeGreaterThan(10);
});

it('shows another letter when the wrong one was skipped before anybody could pull', () => {
  const table = new Table(4);
  const word = table.s.word!;
  // The planchette stops in the middle then, which is nearest to the letter at the top.
  table.s = { ...table.s, word: { ...word, truth: word.letters.slice(1, 4) } };
  for (const _ of ['touch', 'slide', 'stamp']) table.do({ k: 'hurry' });
  table.run(1000, (seat) => letterSpot(seat ? 2 : 7, LETTERS));
  while (table.s.phase !== 'accuse') table.do({ k: 'hurry' });
  expect(table.s.word!.got[0]).not.toBe(table.s.word!.truth[0]);
  expect(table.s.word!.tape[0]).toHaveLength(0);
  expect(telling(table.s.word!)).toBe(1);
});

it('plays as many words as were asked for, and whoever comes late is in from the next', () => {
  const table = new Table(3);
  table.do({ k: 'join', seat: 3, name: 'Di' });
  expect(table.s.word!.circle).toEqual([0, 1, 2]);
  const over = () => {
    while (table.s.phase !== 'reveal') table.do({ k: 'hurry' });
    table.run(REVEAL.over + 100);
  };
  over();
  expect(table.s.word!.circle).toEqual([0, 1, 2, 3]);
  over();
  expect(table.s.round).toBe(2);
  over();
  expect(table.s.phase).toBe('end');
  expect(here(table.s)).toHaveLength(4);
  const best = Math.max(...table.s.people.map((p) => p?.points ?? 0));
  for (const seat of winners(table.s)) expect(table.s.people[seat]!.points).toBe(best);
});
