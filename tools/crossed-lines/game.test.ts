import { describe, expect, it } from 'vitest';
import { abandoned, allRounds, canStart, favourite, gotThrough, holder, initial, kindOf, lastRound, lineOf, pageShown, presenter, reduce, stepsFor, waitingFor, wordsAt, type Config, type Event, type Page, type State } from './game.ts';
import { IDEAS } from './ideas.ts';
import { encode, type Stroke } from '../../src/drawing/ink.ts';
import { LONGEST_WORDS } from './game.ts';

const CONFIG: Config = { way: 'each', start: 'write', pace: 'normal', people: 3 };
const dot: Stroke = { c: 0, w: 0, p: encode([{ x: 5, y: 5 }]) };

/** A table with a clock that only moves when told. */
class Table {
  now = 1000;
  s: State;
  constructor(players: number, config: Partial<Config> = {}) {
    this.s = initial({ ...CONFIG, ...config }, this.now);
    if (this.s.config.way === 'each') for (let seat = 0; seat < players; seat++) this.do({ k: 'join', seat, name: `P${seat}` });
  }
  do(e: Event): this {
    this.s = reduce(this.s, e, this.now);
    return this;
  }
  wait(ms: number, step = 250): this {
    for (let t = 0; t < ms; t += step) {
      this.now += step;
      this.do({ k: 'tick' });
    }
    return this;
  }
  start(seed = 7): this {
    return this.do({ k: 'start', seed });
  }
  /** Player p does what the line asks, saying which player and step it was. */
  play(player: number, text = `p${player} s${this.s.step}`): this {
    const { turn } = this.s;
    if (kindOf(this.s.lines[lineOf(this.s, player)!]!) === 'draw') this.do({ k: 'ink', player, turn, from: 0, strokes: [dot] });
    else this.do({ k: 'words', player, turn, text });
    return this.do({ k: 'done', player, turn, done: true });
  }
  round(): this {
    for (const p of waitingFor(this.s)) this.play(p);
    return this;
  }
  playAll(): this {
    while (this.s.phase === 'play') this.round();
    return this;
  }
  turnAll(): this {
    while (this.s.phase === 'reveal') this.do({ k: 'next' });
    return this;
  }
}
const kinds = (line: readonly Page[]) => line.map((p) => ('words' in p ? 'w' : 'd')).join('');

describe('passing lines around', () => {
  it.each([3, 4, 5, 6, 7, 8])('with %i players, everyone has one line at a time and never the same one twice', (n) => {
    const { s } = new Table(n).start();
    const seen = s.lines.map(() => new Set<number>());
    for (let step = 0; step < s.steps; step++) {
      const holders = s.lines.map((_, line) => holder(s, line, step));
      expect(new Set(holders).size).toBe(n);
      holders.forEach((p, line) => seen[line]!.add(p));
    }
    for (const players of seen) expect(players.size).toBe(s.steps);
    expect(s.lines.map((_, line) => holder(s, line, 0))).toEqual(s.players.map((_, p) => p));
  });

  it('always ends on words, with as many turns as fit', () => {
    const steps = (config: Partial<Config>, sizes = [2, 3, 4, 5, 6, 7, 8]) => sizes.map((n) => stepsFor({ ...CONFIG, ...config }, n));
    // Two draw their own words, so that is a turn more than there are players.
    expect(steps({ start: 'write' })).toEqual([3, 3, 3, 5, 5, 7, 7]);
    expect(steps({ start: 'deal' })).toEqual([2, 2, 4, 4, 6, 6, 8]);
    // One phone going around: everybody gets a turn, and the first of an even number gets two.
    expect(steps({ way: 'around' }, [2, 3, 4, 5])).toEqual([3, 3, 5, 5]);
  });

  it('two draw what they chose themselves, and guess at each other’s', () => {
    const t = new Table(2).start();
    expect(t.s.lines.map(kindOf)).toEqual(['write', 'write']);
    t.round().round().round();
    expect(t.s.phase).toBe('reveal');
    expect(t.s.lines.map((line) => line.map((p) => p.by))).toEqual([[0, 0, 1], [1, 1, 0]]);
  });
});

describe('a whole game', () => {
  it.each([2, 3, 4])('with %i players, has three rounds and keeps every line', (n) => {
    const t = new Table(n).start();
    for (let round = 0; round < 3; round++) {
      expect(t.s).toMatchObject({ phase: 'play', step: 0, rounds: 3 });
      expect(t.s.past).toHaveLength(round);
      t.playAll().turnAll();
    }
    expect(t.s.phase).toBe('end');
    expect(allRounds(t.s).map(({ lines }) => lines.length)).toEqual([n, n, n]);
    // Another game starts from nothing.
    expect(t.start().s.past).toEqual([]);
  });

  it.each([5, 8])('with %i players, has one round', (n) => {
    expect(new Table(n).start().playAll().turnAll().s.phase).toBe('end');
  });

  it('on one device, somebody else starts each round', () => {
    const t = new Table(0, { way: 'around', people: 3 }).start();
    const starters: string[] = [];
    while (t.s.phase === 'play') {
      starters.push(t.s.players[holder(t.s, 0)]!.name);
      t.playAll().turnAll();
    }
    expect(starters).toEqual(['Player 1', 'Player 2', 'Player 3']);
  });

  it('lets people in and out between rounds', () => {
    const t = new Table(3).start();
    const seats = () => t.s.players.map((p) => p.seat).toSorted();
    t.playAll().do({ k: 'join', seat: 5, name: 'late' }).do({ k: 'leave', seat: 0 }).wait(26_000).do({ k: 'leave', seat: 1 }).wait(5000).turnAll();
    // Seat 1 has only just gone, and may be back in a moment.
    expect(seats()).toEqual([1, 2, 5]);
    t.playAll().do({ k: 'leave', seat: 5 }).wait(26_000);
    expect(lastRound(t.s)).toBe(true);
    expect(t.turnAll().s.phase).toBe('end');
    expect(t.s.past).toHaveLength(1);
  });

  it('goes from words to drawings and back, then shows every page once', () => {
    const t = new Table(5).start();
    for (let i = 0; i < 5; i++) t.round();
    expect(t.s.phase).toBe('reveal');
    expect(t.s.lines.map(kinds)).toEqual(Array(5).fill('wdwdw'));
    // Each page was made by whoever had the line then.
    t.s.lines.forEach((line, n) => line.forEach((page, step) => expect(page.by).toBe(holder(t.s, n, step))));
    let shown = 1;
    while (t.do({ k: 'next' }).s.phase === 'reveal') shown++;
    expect(shown).toBe(25);
    expect(t.s.phase).toBe('end');
    expect(canStart(t.s)).toBe(true);
  });

  it('deals different words to everyone, and new ones next time', () => {
    const t = new Table(4, { start: 'deal' }).start();
    const first = t.s.lines.map((l) => wordsAt(l, 0));
    expect(new Set(first).size).toBe(4);
    for (const w of first) expect(IDEAS).toContain(w);
    const again = t.do({ k: 'stop' }).start(7).s.lines.map((l) => wordsAt(l, 0));
    expect(again.filter((w) => first.includes(w))).toEqual([]);
  });

  it('offers everyone different words from the box, and says where the ones they start with came from', () => {
    const t = new Table(3).start();
    const { offers } = t.s;
    expect(new Set(offers).size).toBe(3);
    for (const w of offers) expect(IDEAS).toContain(w);
    t.play(0, offers[0]).play(1, 'my own').play(2, offers[1]);
    expect(t.s.lines.map(([page]) => page)).toEqual([
      { words: offers[0], by: null, stamps: {} },
      { words: 'my own', by: 1, stamps: {} },
      { words: offers[1], by: 2, stamps: {} },
    ]);
  });

  it('one device goes from player to player, one line for all', () => {
    const t = new Table(0, { way: 'around', people: 4 }).start();
    expect(t.s.lines).toHaveLength(1);
    expect(t.s.ends).toBeNull();
    for (const i of [0, 0, 1, 2, 3]) {
      expect(waitingFor(t.s)).toEqual([i]);
      t.play(i);
    }
    expect(t.s.phase).toBe('reveal');
    expect(kinds(t.s.lines[0]!)).toBe('wdwdw');
  });

  it('needs two', () => {
    expect(new Table(1).start().s.phase).toBe('idle');
    expect(kindOf(new Table(2, { start: 'deal' }).start().s.lines[0]!)).toBe('draw');
  });
});

describe('time and absence', () => {
  it('takes whatever is there when time is up, and gives a slow line back its last page', () => {
    const t = new Table(3).start();
    t.play(0).play(1).do({ k: 'words', player: 2, turn: t.s.turn, text: ' half a th' });
    expect(t.s.step).toBe(0);
    t.wait(47_000);
    expect(t.s.step).toBe(1);
    expect(wordsAt(t.s.lines[2]!, 0)).toBe('half a th');
    // Nobody draws: the next ones get the words again, and draw them instead of guessing at nothing.
    t.wait(92_000);
    expect(t.s.step).toBe(2);
    expect(t.s.lines.map(kindOf)).toEqual(['draw', 'draw', 'draw']);
  });

  it('starts a line with the box’s words for someone who chose nothing', () => {
    const t = new Table(3).start();
    t.play(0).play(1).wait(47_000);
    expect(wordsAt(t.s.lines[2]!, 0)).toBe(t.s.offers[2]);
    expect(t.s.lines[2]![0]!.by).toBeNull();
  });

  it('lets you change your mind until everyone is done', () => {
    const t = new Table(3, { pace: 'off' }).start();
    const { turn } = t.s;
    t.play(0).do({ k: 'done', player: 0, turn, done: false }).play(1).play(2).wait(200_000);
    expect(t.s.step).toBe(0);
    t.play(0, 'better');
    expect(t.s.step).toBe(1);
    expect(wordsAt(t.s.lines[0]!, 0)).toBe('better');
    // Something from the last turn that arrives now changes nothing.
    const before = t.s;
    expect(t.do({ k: 'ink', player: 1, turn, from: 0, strokes: [dot] }).s.drafts).toBe(before.drafts);
  });

  it('waits a little for a phone that drops out, but not for long', () => {
    const t = new Table(3, { pace: 'off' }).start();
    t.play(0).play(1).do({ k: 'leave', seat: t.s.players[2]!.seat }).wait(10_000);
    expect(t.s.step).toBe(0);
    t.wait(6000);
    expect(t.s.step).toBe(1);
  });

  it('stops the clock while nobody is there or the screen sleeps', () => {
    const t = new Table(3).start();
    for (const seat of [0, 1, 2]) t.do({ k: 'leave', seat });
    t.wait(300_000);
    expect(t.s.step).toBe(0);
    for (const seat of [0, 1, 2]) t.do({ k: 'join', seat, name: 'back' });
    t.wait(3_600_000, 3_600_000);
    expect(t.s.step).toBe(0);
    t.wait(47_000);
    expect(t.s.step).toBe(1);
  });

  it('keeps a seat during a game, and gives it up between games', () => {
    const t = new Table(4).start();
    t.do({ k: 'join', seat: 6, name: 'late' });
    expect(t.s.players).toHaveLength(4);
    t.do({ k: 'leave', seat: 0 }).do({ k: 'leave', seat: 6 }).wait(26_000);
    expect(abandoned(t.s)).toEqual([6]);
    t.do({ k: 'stop' });
    expect(abandoned(t.s)).toEqual([0, 6]);
    expect(t.do({ k: 'free', seat: 0 }).s.people[0]).toBeNull();
  });

  it('keeps words short', () => {
    const t = new Table(3).start();
    t.do({ k: 'words', player: 0, turn: t.s.turn, text: 'x'.repeat(500) });
    expect(t.s.drafts[0]!.words).toHaveLength(LONGEST_WORDS);
  });
});

describe('the reveal', () => {
  const shown = () => {
    const t = new Table(3).start();
    return t.round().round().round();
  };
  it('turns one page for two taps meant for the same one', () => {
    const t = shown();
    const seen = pageShown(t.s);
    t.do({ k: 'next', seen }).do({ k: 'next', seen });
    expect(t.s.showing).toEqual({ line: 0, page: 1 });
  });

  it('belongs to whoever started the line, or to anyone once they are gone', () => {
    const t = shown();
    expect(presenter(t.s)).toBe(0);
    t.do({ k: 'leave', seat: t.s.players[0]!.seat });
    expect(presenter(t.s)).toBeNull();
  });

  it('counts one stamp each, and none on your own page', () => {
    const t = shown();
    t.do({ k: 'next' });
    const by = t.s.lines[0]![1]!.by!;
    for (const player of [0, 1, 2]) for (const stamp of ['ha', 'love'] as const) t.do({ k: 'stamp', player, seen: pageShown(t.s), stamp });
    expect(t.s.lines[0]![1]!.stamps).toEqual(Object.fromEntries([0, 1, 2].filter((p) => p !== by).map((p) => [p, 'love'])));
    expect(favourite(t.s)).toEqual({ round: 0, line: 0, page: 1, stamps: 2 });
    // It is still the favourite after a round without stamps.
    t.turnAll().playAll();
    expect(favourite(t.s)).toEqual({ round: 0, line: 0, page: 1, stamps: 2 });
  });

  it('knows when the words got through', () => {
    const line = (...words: string[]): Page[] => words.map((w) => ({ words: w, by: 0, stamps: {} }));
    expect(gotThrough(line('A cat, late for work!', 'the cat late for WORK'))).toBe(true);
    expect(gotThrough(line('A cat late for work', 'A cat'))).toBe(false);
    expect(gotThrough(line('A cat'))).toBe(false);
    expect(gotThrough(line('?!', '...'))).toBe(false);
  });
});
