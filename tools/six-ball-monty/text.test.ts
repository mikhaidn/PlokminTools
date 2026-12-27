import { expect, it } from 'vitest';
import { initialMatch, stepMatch, type Kind, type Match } from './match.ts';
import { callFor, nameOf, panelFor, phoneCall, readSettings, tallied, waiting } from './text.ts';

const match = (kinds: Kind[], places: (number | null)[]): Match => {
  const m = stepMatch(initialMatch(), [{ k: 'start', kinds, pace: 'normal', seed: 1 }]);
  return { ...m, phase: 'over', sides: m.sides.map((s, p) => ({ ...s, place: places[p] ?? null })) };
};
const settings = readSettings(null);

it('says who won, in words that fit', () => {
  expect(callFor(match(['person', 'monty'], [1, 2]), [null])!.title).toBe('You win');
  expect(callFor(match(['person', 'monty'], [2, 1]), ['Ana'])!.title).toBe('Monty wins');
  expect(callFor(match(['person', 'person'], [1, 1]), ['Ana', null])).toEqual({ title: 'A tie', detail: 'Ana and Player 2 went down together' });
  expect(panelFor(match(['person', 'monty'], [1, 2]), 1, [null], settings)).toMatchObject({ title: 'You won', start: 'Play Monty' });
  expect(nameOf(match(['person'], [1]), 0, [null])).toBe('Practice');
});

it('tells a phone how it went', () => {
  const m = match(['person', 'person', 'person'], [3, 1, 2]);
  const names = ['Ana', 'Ben', 'Cleo'];
  expect(phoneCall(m, 1, 3, names).title).toBe('You win!');
  expect(phoneCall(m, 0, 3, names)).toEqual({ title: 'Ben wins', detail: 'You came 3rd' });
  expect(phoneCall(m, null, 3, names).title).toBe('Watching');
});

it('counts what somebody made', () => {
  const none = { popped: 1, triangle: 0, line: 0, hexagon: 0, sent: 0, chain: 0 };
  expect(tallied(none)).toBe('1 ball popped');
  expect(tallied({ ...none, popped: 30, triangle: 2, line: 1, hexagon: 1 })).toBe('30 balls popped, with 2 triangles, 1 line and 1 hexagon');
});

it('falls back when what was kept is broken', () => {
  expect(readSettings('{"level":"fierce","pace":"warp"}')).toEqual({ mode: 'monty', level: 'fierce', pace: 'normal' });
  expect(readSettings('no')).toEqual(settings);
});

it('before the start every phone says how many are in, and who', () => {
  const m = initialMatch();
  expect(phoneCall(m, 1, 3, []).detail).toBe('3 of 8 are in. Anybody can start.');
  expect(phoneCall(m, 1, 8, []).detail).toBe('All eight are in. Anybody can start.');
  expect(waiting([null, 'Ana', null])).toEqual(['Player 1', 'Ana', 'Player 3']);
});
