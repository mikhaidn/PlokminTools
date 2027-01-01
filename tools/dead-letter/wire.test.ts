import { describe, expect, it } from 'vitest';
import { initial, isFake, reduce, type State } from './game.ts';
import { moveOf, readFromPhone, readFromScreen, viewFor, type Table } from './wire.ts';

function playing(): State {
  let s = initial({ rounds: '3', pace: 'normal' }, 0);
  ['Ana', 'Bo', 'Cy', 'Di'].forEach((name, seat) => (s = reduce(s, { k: 'join', seat, name }, 0)));
  return reduce(s, { k: 'start', seed: 5 }, 0);
}
const over = (s: State): State => {
  while (s.phase !== 'reveal') s = reduce(s, { k: 'hurry' }, 0);
  return s;
};

describe('what a phone hears', () => {
  it('tells everybody honest only their own letters, and nothing about a fake', () => {
    const s = playing();
    const { truth, lie, circle, shown } = s.word!;
    for (const seat of circle) {
      const view = viewFor(s, seat) as Table;
      if (isFake(s, seat)) {
        expect(view).toMatchObject({ secret: truth, lie });
        continue;
      }
      expect(view.lie).toBeNull();
      expect(view.secret).toBe([...truth].map((c, i) => (shown[circle.indexOf(seat)]![i] ? c : '·')).join(''));
      const said = JSON.stringify(view);
      expect(said).not.toContain(`"${truth}"`);
      expect(said).not.toContain(lie);
      expect(said).not.toContain('fakes');
    }
  });
  it('comes out with it at the end', () => {
    const s = over(playing());
    expect((viewFor(s, 0) as Table).reveal).toMatchObject({ truth: s.word!.truth, fakes: s.word!.fakes });
  });
  it('can read everything the screen says', () => {
    let s = playing();
    for (let i = 0; i < 60; i++) {
      for (const seat of [0, 1, 2, 3, 4]) expect(readFromScreen(JSON.parse(JSON.stringify(viewFor(s, seat))))).toEqual(JSON.parse(JSON.stringify(viewFor(s, seat))));
      expect(readFromScreen(moveOf(s))).toEqual(moveOf(s));
      if (s.phase === 'end') return;
      s = reduce(s, { k: 'hurry' }, 0);
    }
    expect.unreachable('It never ended');
  });
});

describe('what arrives from elsewhere', () => {
  it('reads a finger, a call and a vote', () => {
    for (const msg of [{ k: 'finger', n: 3, x: 0.2, y: -1 }, { k: 'lift', n: 4 }, { k: 'call', on: 2 }, { k: 'vote', turn: 3, on: null }, { k: 'vote', turn: 3, on: 1 }, { k: 'claim', claim: { slot: 2, right: false } }, { k: 'start' }]) expect(readFromPhone(msg)).toEqual(msg);
  });
  it.each([null, 'finger', {}, { k: 'finger', n: 1, x: 9, y: 0 }, { k: 'finger', n: 1, x: NaN, y: 0 }, { k: 'finger', n: -1, x: 0, y: 0 }, { k: 'call', on: 8 }, { k: 'vote', turn: 1 }, { k: 'claim', claim: { slot: 'x', right: true } }])('drops %j from a phone', (msg) => {
    expect(readFromPhone(msg)).toBeNull();
  });
  it('drops a table that isn’t one', () => {
    const good = viewFor(playing(), 0) as Table;
    for (const change of [{ phase: 'party' }, { letters: 'ABC' }, { others: [{ seat: 99, name: 'x', claim: null }] }, { off: { seat: 'x', by: 1 } }, { secret: 5 }, { left: 'soon' }]) expect(readFromScreen({ ...good, ...change })).toBeNull();
  });
});
