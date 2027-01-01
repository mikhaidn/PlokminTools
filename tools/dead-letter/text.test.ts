import { expect, it } from 'vitest';
import { FEEL } from './board.ts';
import { readFeel } from './feel.ts';
import { initial, reduce, REVEAL, type State } from './game.ts';
import { claimText, clock, culprits, list, notice, orders, plan, points } from './text.ts';
import { viewFor, type Table } from './wire.ts';

function table(n: number): State {
  let s = initial({ rounds: '3', pace: 'normal' }, 0);
  ['Ana', 'Bo', 'Cy', 'Di'].slice(0, n).forEach((name, seat) => (s = reduce(s, { k: 'join', seat, name }, 0)));
  return s;
}

it('says how many are missing', () => {
  expect(plan(table(0)).text).toBe('For three to eight, each with a phone. ');
  expect(plan(table(2)).text).toContain('1 more to go');
  expect(plan(table(3)).title).toBe('The spirits will see you now');
});
it('tells a fake what to make of it, and the others nothing of the kind', () => {
  const s = reduce(table(4), { k: 'start', seed: 2 }, 0);
  const { circle, fakes, lie } = s.word!;
  for (const seat of circle) {
    const says = orders(viewFor(s, seat) as Table);
    if (fakes.includes(seat)) expect(says.text).toContain(lie);
    else expect(says.title).toBe('Your letters');
  }
});
it('keeps the fake for after the word', () => {
  let s = reduce(table(4), { k: 'start', seed: 2 }, 0);
  while (s.phase !== 'reveal') s = reduce(s, { k: 'hurry' }, 0);
  const name = s.people[s.word!.fakes[0]!]!.name;
  expect(notice(s, REVEAL.who).title).not.toContain(name);
  expect(notice({ ...s, now: s.since + REVEAL.who }, REVEAL.who).title).toBe(`${name} was the fake`);
});
it('puts it into words', () => {
  expect(culprits([])).toBe('Nobody. It was all of you.');
  expect(culprits(['Ana', 'Bo'])).toBe('Ana and Bo were the fakes');
  expect(claimText({ slot: 1, right: false })).toBe('The second letter is wrong!');
  expect(claimText({ slot: null, right: true })).toBe('I only went along.');
  expect(list(['Ana', 'Bo', 'Cy'])).toBe('Ana, Bo and Cy');
  expect(clock(61_000)).toBe('1:01');
  expect(points(1)).toBe('1 point');
});
it('takes only sensible numbers for the feel', () => {
  expect(readFeel(JSON.stringify({ speed: 2, weight: 99, rest: 'x', other: 1 }))).toEqual({ speed: 2 });
  expect(readFeel('nonsense')).toEqual({});
  expect(FEEL.grip).toBe(1);
});
