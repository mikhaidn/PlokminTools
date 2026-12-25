import { expect, it } from 'vitest';
import { encode, type Stroke } from '../../src/drawing/ink.ts';
import { initial, reduce, voters, type Event, type State } from './game.ts';
import { choiceFor, readFromPhone, readFromScreen, viewFor } from './wire.ts';

const stroke = (x: number): Stroke => ({ c: 0, w: 0, p: encode([{ x, y: 5 }]) });

/** Four players who have drawn everything, at the first vote. */
function voting(): State {
  let s = initial({ titles: 'deal', pace: 'normal' }, 0);
  const act = (e: Event) => (s = reduce(s, e, 0));
  for (let seat = 0; seat < 4; seat++) act({ k: 'join', seat, name: `P${seat}` });
  act({ k: 'start', seed: 3 });
  for (let round = 0; round < 2; round++) {
    const { turn } = s;
    for (let seat = 0; seat < 4; seat++) act({ k: 'ink', seat, turn, from: 0, strokes: [stroke(seat * 10 + round)] });
    for (let seat = 0; seat < 4; seat++) act({ k: 'words', seat, turn, text: `F${seat}${round}` });
    for (let seat = 0; seat < 4; seat++) act({ k: 'done', seat, turn, done: true });
  }
  act({ k: 'hurry' });
  return act({ k: 'hurry' });
}

it('shows a phone its own title only, and the two drawings only to whoever may vote', () => {
  const s = voting();
  const may = voters(s);
  for (let seat = 0; seat < 4; seat++) {
    const view = viewFor(s, seat);
    expect(view).toMatchObject({ k: 'ring', beat: 'vote', winner: null });
    expect(view.k === 'ring' && view.corner === null).toBe(may.includes(seat));
    expect(choiceFor(s, seat)).toHaveLength(may.includes(seat) ? 2 : 0);
  }
  // Who drew them is for later.
  expect(JSON.stringify(viewFor(s, may[0]!))).not.toMatch(/P\d/);
});

it('gives every view all the fields a phone checks for', () => {
  const s = voting();
  const views = [viewFor(s, 0), viewFor(initial({ titles: 'deal', pace: 'normal' }, 0), 0)];
  let w = initial({ titles: 'write', pace: 'off' }, 0);
  for (let seat = 0; seat < 3; seat++) w = reduce(w, { k: 'join', seat, name: 'x' }, 0);
  w = reduce(w, { k: 'start', seed: 1 }, 0);
  views.push(viewFor(w, 0), viewFor(w, 5), viewFor(reduce(w, { k: 'hurry' }, 0), 0));
  expect(views.map((v) => v.k)).toEqual(['ring', 'lobby', 'write', 'late', 'draw']);
  for (const v of views) expect(readFromScreen(JSON.parse(JSON.stringify(v)))).toEqual(v);
});

it('takes nothing on trust', () => {
  expect(readFromPhone({ k: 'vote', turn: 3, corner: 1 })).toEqual({ k: 'vote', turn: 3, corner: 1 });
  expect(readFromPhone({ k: 'words', turn: 1, text: ' a\n b ' })).toEqual({ k: 'words', turn: 1, text: ' a b ' });
  for (const bad of [null, 'x', {}, { k: 'vote', turn: 3, corner: 2 }, { k: 'vote', corner: 1 }, { k: 'done', turn: 1 }, { k: 'words', turn: -1, text: '' }, { k: 'ink', turn: 1, from: 0, strokes: [{ c: 99, w: 0, p: '0000' }] }]) expect(readFromPhone(bad)).toBeNull();
  for (const bad of [null, { k: 'ring' }, { k: 'toString' }, { k: 'ink', turn: 1, which: 2, from: 0, strokes: [] }]) expect(readFromScreen(bad)).toBeNull();
});
