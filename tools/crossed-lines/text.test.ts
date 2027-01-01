import { describe, expect, it } from 'vitest';
import { initial, reduce, type State } from './game.ts';
import { caption, clock, list, plan, progress, readSettings, stepTitle, turnText } from './text.ts';
import { readFromPhone, readFromScreen, taskFor, viewFor } from './wire.ts';

const table = (n: number, way: 'each' | 'around' = 'each') =>
  Array.from({ length: way === 'each' ? n : 0 }).reduce((s: State, _, seat) => reduce(s, { k: 'join', seat, name: `P${seat}` }, 0), initial({ way, start: 'write', pace: 'normal', people: n }, 0));

describe('words', () => {
  it('names people the way you would', () => {
    expect([[], ['Ana'], ['Ana', 'Bo'], ['Ana', 'Bo', 'Cy']].map(list)).toEqual(['', 'Ana', 'Ana and Bo', 'Ana, Bo and Cy']);
    expect(caption({ words: 'x', by: null, stamps: {} }, 0, [])).toBe('From the box');
    expect(caption({ words: 'x', by: 1, stamps: {} }, 2, ['Ana', 'Bo'])).toBe('Bo guessed');
    expect(clock(61_001)).toBe('1:02');
    expect(clock(-5)).toBe('0:00');
  });

  it('describes the game that is about to start', () => {
    expect(plan(table(0)).title).toBe('Everyone needs a phone');
    expect(plan(table(1)).text).toContain('P0 is in');
    expect(plan(table(2)).text).toContain('Everyone writes something or takes words from the box, then draws it. The next player says what they see, and so on: 1 drawing on each line');
    expect(plan(table(6)).text).toContain('takes words from the box. The next player draws it');
    expect(plan(reduce(table(6), { k: 'config', change: { start: 'deal' } }, 0)).text).toContain('dealt some words. The next player draws it');
    expect(plan(table(4)).text).toContain('go again: 3 rounds.');
    expect(plan(table(5)).text).not.toContain('rounds');
    expect(plan(table(4, 'around')).text).toContain('The first player writes something');
    expect(stepTitle(reduce(table(3), { k: 'start', seed: 1 }, 0))).toBe('Write something to draw');
  });

  it('says which round it is, when there are more', () => {
    const at = (n: number, way?: 'around') => reduce(table(n, way), { k: 'start', seed: 1 }, 0);
    expect(progress(at(3), 'Line', 1, 3)).toBe('Round 1 of 3 · Line 2 of 3');
    expect(progress(at(3, 'around'), 'Line', 0, 1)).toBe('Round 1 of 3');
    expect(progress(at(5), 'Page', 1, 5)).toBe('2 of 5');
    const turn = (lineOver: boolean, roundOver: boolean, gameOver: boolean) => turnText({ lineOver, roundOver, gameOver });
    expect([turn(false, true, true), turn(true, false, false), turn(true, true, false), turn(true, true, true)]).toEqual(['Next page', 'Next line', 'Next round', 'Finish']);
  });

  it('keeps good settings and replaces bad ones', () => {
    expect(readSettings('{"config":{"way":"each","pace":"slow","people":99}}', true).config).toEqual({ way: 'each', start: 'write', pace: 'slow', people: 4 });
    for (const bad of [null, '{', 'null', '5']) expect(readSettings(bad, true).config.way).toBe('around');
  });
});

describe('what a phone hears', () => {
  it('is only its own task', () => {
    let s = reduce(table(3), { k: 'start', seed: 1 }, 0);
    for (const player of [0, 1, 2]) {
      s = reduce(s, { k: 'words', player, turn: 1, text: `secret ${player}` }, 0);
      s = reduce(s, { k: 'done', player, turn: 1, done: true }, 0);
    }
    const heard = s.players.map(({ seat }) => JSON.stringify(viewFor(s, seat)).match(/secret \d/g));
    expect(heard.flat().toSorted()).toEqual(['secret 0', 'secret 1', 'secret 2']);
    expect(heard.every((h, player) => h!.length === 1 && h![0] !== `secret ${player}`)).toBe(true);
    expect(viewFor(s, 5)).toEqual({ k: 'late' });
    const task = taskFor(s, 0)!;
    expect(readFromScreen(JSON.parse(JSON.stringify(task)))).toEqual(task);
  });

  it('is offered the box’s words only while choosing, and knows its own words when it draws them', () => {
    let s = reduce(table(2), { k: 'start', seed: 1 }, 0);
    expect(s.players.map((_, p) => taskFor(s, p)!.offer)).toEqual(s.offers);
    s = reduce(s, { k: 'words', player: 0, turn: 1, text: 'mine' }, 0);
    for (const player of [0, 1]) s = reduce(s, { k: 'done', player, turn: 1, done: true }, 0);
    expect(taskFor(s, 0)).toMatchObject({ kind: 'draw', words: 'mine', from: 'you', offer: '' });
    expect(taskFor(s, 1)).toMatchObject({ kind: 'draw', words: s.offers[1], from: '', offer: '' });
  });

  it('and what it says is checked', () => {
    expect(readFromPhone({ k: 'words', turn: 2, text: 'a\n\tb' })).toEqual({ k: 'words', turn: 2, text: 'a b' });
    expect(readFromPhone({ k: 'stamp', seen: 2, stamp: 'love', extra: 1 })).toEqual({ k: 'stamp', seen: 2, stamp: 'love' });
    for (const bad of [null, 5, [], { k: 'stamp', seen: 1, stamp: '<b>' }, { k: 'done', turn: -1, done: true }, { k: 'words', turn: 1 }, { k: 'ink', turn: 1, from: 0, strokes: [{}] }, { k: 'free' }]) expect(readFromPhone(bad)).toBeNull();
    for (const bad of [{ k: 'toString' }, { k: 'task', turn: 1 }, { k: 'ink', turn: 1, which: 'yours', from: 0, strokes: [] }]) expect(readFromScreen(bad)).toBeNull();
  });
});
