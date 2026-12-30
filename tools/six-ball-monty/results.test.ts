import { describe, expect, it } from 'vitest';
import type { Device } from './devices.ts';
import { initialMatch, stepMatch, type Kind, type Match } from './match.ts';
import { columnsFor, Wins } from './results.ts';

const over = (kinds: Kind[], places: number[]): Match => {
  const m = stepMatch(initialMatch(), [{ k: 'start', kinds, pace: 'normal', seed: 1 }]);
  return { ...m, phase: 'over', sides: m.sides.map((s, p) => ({ ...s, place: places[p]!, table: { ...s.table, tally: { popped: 10 + p, triangle: 1, line: 2, hexagon: p, sent: 7, chain: 3 } } })) };
};
const people = (n: number): Kind[] => Array.from({ length: n }, () => 'person');
const phones: Device[] = ['phone-0', 'phone-1', 'phone-2'];

describe('results', () => {
  it('say what everybody made, the winner first', () => {
    expect(new Wins().count(over(people(2), [2, 1]), phones, ['Ana', null])).toEqual([
      { name: 'Player 2', player: 1, place: 1, wins: 1, popped: 11, shapes: 4, sent: 7, chain: 3 },
      { name: 'Ana', player: 0, place: 2, wins: 0, popped: 10, shapes: 3, sent: 7, chain: 3 },
    ]);
  });
  it('count wins from game to game, for both in a tie, and for Monty', () => {
    const wins = new Wins();
    const play = (m: Match, names: string[]) => Object.fromEntries(wins.count(m, phones, names).map((r) => [r.name, r.wins]));
    play(over(people(2), [1, 2]), ['Ana', 'Ben']);
    expect(play(over(people(2), [1, 1]), ['Ana', 'Ben'])).toEqual({ Ana: 2, Ben: 1 });
    expect(play(over(['person', 'monty'], [2, 1]), ['Ana'])).toEqual({ Ana: 2, Monty: 1 });
  });
  it('stay with the person when places change, and don’t go to whoever takes the phone’s place', () => {
    const wins = new Wins();
    wins.count(over(people(2), [2, 1]), ['phone-0', 'phone-1'], ['Ana', 'Ben']);
    expect(wins.count(over(people(2), [1, 2]), ['phone-1', 'phone-0'], ['Ben', 'Ana']).map((r) => r.wins)).toEqual([2, 0]);
    expect(wins.count(over(people(2), [1, 2]), ['phone-1', 'phone-0'], ['Cleo', 'Ana']).map((r) => r.wins)).toEqual([1, 0]);
  });
  it('leave wins out alone and in the lobby', () => {
    const results = (n: number) => new Wins().count(over(people(n), [1, 2]), phones, []);
    expect(columnsFor(results(2), false).map((c) => c.of)).toContain('wins');
    expect(columnsFor(results(2), true).map((c) => c.of)).not.toContain('wins');
    expect(columnsFor(results(1), false).map((c) => c.of)).not.toContain('wins');
  });
});
