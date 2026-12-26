import { describe, expect, it } from 'vitest';
import { table } from './fixtures.ts';
import { initialMatch, stepMatch, winnersOf, type Input } from './match.ts';
import { choose, Monty, type Level } from './monty.ts';
import { groupsOf, release, restAt, rollOut, type Piece } from './rack.ts';
import { act, freshTable } from './table.ts';

function chance(seed: number): () => number {
  let s = seed;
  return () => (s = (Math.imul(s, 1_103_515_245) + 12_345) & 0x7fffffff) / 0x80000000;
}
const EXACT = { blur: 0, plans: 1 };

describe('Monty', () => {
  it('sees where three balls finish a shape', () => {
    // Three of a triangle are there already.
    const board = table('3300012', '4001', '5');
    const piece: Piece = { colours: [0, 0, 0], id: 900, x: 8, y: 12, turn: 0 };
    const { x, turn } = choose(board, piece, 1, EXACT, () => 0.5);
    const after = rollOut(release(board, { ...piece, x, turn, y: restAt(board, x, turn) }), x < 8 ? -1 : 1);
    expect(groupsOf(after)).toHaveLength(1);
  });

  it('moves a step at a time, no faster than a person, and then drops', () => {
    const monty = new Monty('calm', chance(3));
    let t = freshTable(5);
    const acts: number[] = [];
    let last = '';
    for (let tick = 0; tick < 900 && t.phase === 'falling'; tick++) {
      const a = monty.tick(t);
      if (!a) continue;
      acts.push(tick);
      last = a.do;
      if (a.do === 'shift') expect(Math.abs(a.by)).toBe(1);
      t = act(t, a);
    }
    expect(last).toBe('drop');
    expect(acts[0]).toBeGreaterThan(30);
    acts.slice(1).forEach((tick, i) => expect(tick - acts[i]!).toBeGreaterThanOrEqual(14));
    expect(monty.tick(t)).toBeNull();
  });

  it('is better the fiercer it is', () => {
    const duel = (a: Level, b: Level, seed: number) => {
      const montys = [new Monty(a, chance(seed)), new Monty(b, chance(seed + 50))];
      let inputs: Input[] = [{ k: 'start', kinds: ['monty', 'monty'], pace: 'normal', seed }];
      let m = initialMatch();
      for (let n = 0; n < 60 * 60 * 6 && m.phase !== 'over'; n++) {
        m = stepMatch(m, inputs);
        inputs = m.phase === 'play' ? montys.flatMap((monty, player) => {
          const a = monty.tick(m.sides[player]!.table);
          return a ? [{ k: 'act' as const, player, act: a }] : [];
        }) : [];
      }
      return winnersOf(m);
    };
    const wins = [1, 2, 3].filter((seed) => duel('calm', 'fierce', seed)[0] === 1);
    expect(wins.length).toBeGreaterThanOrEqual(2);
  });
});
