import { expect, it } from 'vitest';
import * as T from './town.ts';
import { choiceFor, readAsk, readView, viewFor } from './view.ts';

const name = (seat: number) => ['Ana', 'Ben', 'Cleo'][seat]!;
const wire = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
const begin = (luck = 7) => T.step(T.newTown(), { k: 'start', players: [0, 1, 2], rounds: 6, luck });
const plan = () => {
  let t = begin();
  while (t.phase !== 'plan') t = T.step(t, { k: 'next' });
  return t;
};

it('brings the town to a phone in one piece, whatever is going on', () => {
  let t = begin();
  for (let i = 0; i < 300 && t.phase !== 'over'; i++) {
    for (const seat of [0, 1, 2]) {
      const view = viewFor(t, seat, name);
      expect(readView(wire(view))).toEqual(view);
      if (view.choice?.k === 'throw') t = T.step(t, { k: 'throw', seat });
    }
    t = T.step(t, t.phase === 'aside' ? { k: 'result', result: null } : { k: 'next' });
  }
  expect(t.phase).toBe('over');
});

it('asks a player only for what they can do now', () => {
  const t = plan();
  expect(choiceFor(t, 0, name)).toEqual({ k: 'throw' });
  expect(choiceFor(t, 5, name)).toBeNull();
  const thrown = T.step(t, { k: 'throw', seat: 0 });
  expect(choiceFor(thrown, 0, name)?.k).not.toBe('throw');
  expect(choiceFor(thrown, 1, name)).toEqual({ k: 'throw' });
});

it('believes nothing that makes no sense', () => {
  const view = wire(viewFor(plan(), 0, name)) as Record<string, unknown>;
  for (const bad of [{ me: 9 }, { die: 7 }, { cat: 99 }, { title: 3 }, { pawns: [null] }, { lamps: [{ at: 1, owner: 'x', price: 5 }] }, { choice: { k: 'take', ways: [{ way: [], title: '', detail: '' }] } }]) expect(readView({ ...view, ...bad })).toBeNull();
  for (const bad of [null, 3, { k: 'pick', i: -1 }, { k: 'pick' }, { k: 'turn', by: 2 }, { k: 'next' }]) expect(readAsk(bad)).toBeNull();
  expect(readAsk({ k: 'pick', i: 1, x: 2 })).toEqual({ k: 'pick', i: 1 });
});
