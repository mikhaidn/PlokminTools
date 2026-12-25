import { expect, it } from 'vitest';
import type { Bout, Corner } from './game.ts';
import { initial, reduce } from './game.ts';
import { IDEAS } from './ideas.ts';
import { LONGEST_TITLE } from './game.ts';
import { list, plan, readSettings, resultText, ringText } from './text.ts';
import type { Ring } from './wire.ts';

const players = [{ seat: 0, name: 'Ana' }, { seat: 1, name: 'Ben' }];
const bout = (votes: Record<number, Corner>, more: Partial<Bout> = {}): Bout => ({ title: { words: 'soup', by: null }, corners: [{ by: 0, name: 'Toast', ink: [] }, { by: 1, name: 'Gary', ink: [] }], votes, final: false, edge: null, ...more });

it('says how a bout went and who drew what', () => {
  expect(resultText(bout({ 2: 0, 3: 0, 4: 1 }), players)).toEqual({ title: 'Toast wins!', detail: 'Drawn by Ana, against Ben’s Gary' });
  expect(resultText(bout({ 2: 1, 3: 1 }), players).title).toBe('Gary by knockout!');
  expect(resultText(bout({ 2: 1 }), players).title).toBe('Gary wins!');
  expect(resultText(bout({ 2: 1, 3: 0 }), players)).toEqual({ title: 'Both still standing!', detail: 'Toast by Ana, Gary by Ben' });
  expect(resultText(bout({}), players).title).toBe('Nobody voted');
  expect(resultText(bout({}, { corners: [null, { by: 1, name: 'Gary', ink: [] }] }), players)).toEqual({ title: 'Gary wins!', detail: 'Drawn by Ben. Nobody turned up to fight it.' });
  expect(resultText(bout({ 2: 1, 3: 1 }, { final: true }), players).title).toBe('Gary takes the belt!');
  expect(resultText(bout({ 2: 1, 3: 0 }, { final: true, edge: 0 }), players).detail).toMatch(/^Level on votes/);
  expect(resultText(bout({ 2: 1, 3: 0 }, { final: true }), players).title).toBe('They share the belt!');
});

it('tells an artist about their own fighter, and a voter about the winner', () => {
  const ring: Ring = { k: 'ring', turn: 1, left: null, beat: 'result', title: 'soup', final: false, names: ['Toast', 'Gary'], corner: 0, vote: null, winner: 1 };
  expect(ringText(ring).title).toBe('Crumpled');
  expect(ringText({ ...ring, winner: 0 }).title).toBe('Toast wins!');
  expect(ringText({ ...ring, corner: null }).title).toBe('Gary wins');
  expect(ringText({ ...ring, beat: 'vote' }).title).toBe('Toast is in the ring');
});

it('counts who is still missing', () => {
  let s = initial({ titles: 'write', pace: 'normal' }, 0);
  expect(plan(s).title).toBe('Everyone needs a phone');
  s = reduce(s, { k: 'join', seat: 0, name: 'Ana' }, 0);
  expect(plan(s)).toMatchObject({ title: 'Two more to go', text: expect.stringMatching(/^Ana is in\. /) });
  s = reduce(s, { k: 'join', seat: 1, name: 'Ben' }, 0);
  expect(plan(s)).toMatchObject({ title: 'One more to go', text: expect.stringMatching(/^Ana and Ben are in\. /) });
  expect(plan(reduce(s, { k: 'join', seat: 2, name: 'Cy' }, 0)).title).toBe('3 are in');
  expect(list(['a', 'b', 'c'])).toBe('a, b and c');
});

it('reads settings, and survives damaged ones', () => {
  expect(readSettings('{"titles":"deal","pace":"off"}')).toEqual({ titles: 'deal', pace: 'off' });
  for (const bad of [null, '', 'null', '{"pace":7}', '[']) expect(readSettings(bad)).toEqual({ titles: 'write', pace: 'normal' });
});

it('has no title twice in the box, and none too long', () => {
  expect(new Set(IDEAS).size).toBe(IDEAS.length);
  for (const idea of IDEAS) expect(idea.length).toBeLessThanOrEqual(LONGEST_TITLE);
});
