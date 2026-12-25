import { describe, expect, it } from 'vitest';
import { DECK, type Card } from './cards.ts';
import { tidyBet } from './hand.ts';
import { seatPlaces } from './layout.ts';
import { dueFor, dueKey } from './pace.ts';
import { newTable, step, TOURNAMENT, type Move, type Table, type TableEvent } from './table.ts';
import { afterText, handText, panelText, resultText, seatText } from './text.ts';
import { faceUp, readAsk, readSeatView, seatView, winningCards } from './view.ts';

const run = (t: Table, ...events: TableEvent[]) => events.reduce(step, t);
const people = (...names: string[]) => run(newTable(), ...names.map((name, seat): TableEvent => ({ k: 'sit', seat, name })));
/** Deals these hands to the left of the button first, then this board. */
function deal(t: Table, hands: string[], board = ''): Table {
  const h = hands.map((x) => x.split(' ') as Card[]);
  const top = [...h.map((x) => x[0]!), ...h.map((x) => x[1]!), ...((board && board.split(' ')) || [])] as Card[];
  return step(t, { k: 'deal', deck: [...top, ...DECK.filter((c) => !top.includes(c))] });
}
const act = (t: Table, move: Move, to?: number) => step(t, { k: 'act', seat: t.turn!, turnNo: t.turnNo, move, to });
const toEnd = (t: Table) => {
  while (t.phase === 'moving') t = step(t, { k: 'next' });
  return t;
};
const three = () => deal(people('Ana', 'Ben', 'Cleo'), ['As Ah', 'Ks Kh', '7c 2d'], 'Qd Jc 9s 5h 3c');
const everyCard = (value: unknown) => [...JSON.stringify(value).matchAll(/"([2-9TJQKA][shdc])"/g)].map((m) => m[1]!).toSorted();

describe('what a phone is told', () => {
  it('is its own two cards and nobody else’s, all through a hand', () => {
    let t = three();
    const own = [['7c', '2d'], ['As', 'Ah'], ['Ks', 'Kh']];
    const check = () => own.forEach((cards, seat) => expect(everyCard(seatView(t, seat))).toEqual([...cards, ...t.board].toSorted()));
    check();
    t = act(act(act(t, 'call'), 'call'), 'check');
    check();
    t = step(t, { k: 'next' });
    expect(t.board).toHaveLength(3);
    check();
    t = act(act(act(t, 'raise', 980), 'fold'), 'call');
    check();
  });

  it('is nothing for an empty chair, and no cards for someone who sat down late', () => {
    const t = step(three(), { k: 'sit', seat: 5, name: 'Late' });
    expect(seatView(t, 6)).toBeNull();
    expect(everyCard(seatView(t, 5))).toEqual([]);
  });

  it('survives the trip', () => {
    const v = seatView(three(), 0)!;
    expect(readSeatView(JSON.parse(JSON.stringify(v)))).toEqual(v);
    for (const bad of [null, 5, {}, { ...v, cards: ['Zz'] }, { ...v, stack: '5' }, { ...v, options: undefined }]) expect(readSeatView(bad)).toBeNull();
  });
});

describe('what a phone may ask', () => {
  it('is checked, and carries nothing extra', () => {
    expect(readAsk({ k: 'act', turnNo: 3, move: 'raise', to: 60, seat: 2 })).toEqual({ k: 'act', turnNo: 3, move: 'raise', to: 60 });
    expect(readAsk({ k: 'leave', seat: 2 })).toEqual({ k: 'leave' });
    for (const bad of [null, 'fold', { k: 'act', move: 'fold' }, { k: 'act', turnNo: 1, move: 'cheat' }, { k: 'config' }, { k: 'skip' }]) expect(readAsk(bad)).toBeNull();
  });
});

describe('what everybody sees', () => {
  it('is no hands before the showdown, and none if everyone folds', () => {
    let t = three();
    expect([0, 1, 2].map((s) => faceUp(t, s))).toEqual([null, null, null]);
    t = act(act(t, 'fold'), 'fold');
    expect(t.phase).toBe('over');
    expect(faceUp(t, 2)).toBeNull();
    expect(winningCards(t).size).toBe(0);
    t = step(t, { k: 'show', seat: 2 });
    expect(faceUp(t, 2)).toEqual(['Ks', 'Kh']);
  });

  it('is the hands still in it once nobody can bet, but not folded ones', () => {
    let t = act(act(act(three(), 'fold'), 'raise', 1000), 'call');
    expect(t.phase).toBe('moving');
    expect([0, 1, 2].map((s) => faceUp(t, s))).toEqual([null, ['As', 'Ah'], ['Ks', 'Kh']]);
    t = toEnd(t);
    expect([...winningCards(t)].toSorted()).toEqual(['9s', 'Ah', 'As', 'Jc', 'Qd']);
  });
});

describe('words', () => {
  it('say who won and how, from where you sit', () => {
    const t = toEnd(act(act(act(three(), 'fold'), 'raise', 1000), 'call'));
    expect(resultText(t)).toEqual({ title: 'Ben wins 2,000', detail: 'With a pair of aces' });
    expect(resultText(t, 1).title).toBe('You win 2,000');
    expect(seatText(t, 2)).toMatchObject({ detail: 'With a pair of aces. You’re out of chips.', buttons: { rebuy: 'Take another 1,000' } });
    // The one who folded may show; the others already did.
    expect([0, 1, 2].map((s) => seatText(t, s).buttons.show)).toEqual(['Show my cards', '', '']);
  });

  it('put you first in a split, and list different pots', () => {
    const tie = toEnd(act(act(act(deal(people('Ana', 'Ben', 'Cleo'), ['As Kd', 'Ah Kc', '7c 2d'], 'Qd Jc 9s 5h 5c'), 'fold'), 'raise', 1000), 'call'));
    expect(resultText(tie).title).toBe('Ben and Cleo split 2,000');
    expect(resultText(tie, 2).title).toBe('You and Ben split 2,000');
    let t = people('Ana', 'Ben', 'Cleo');
    t = { ...t, players: t.players.map((p, i) => p && (i === 1 ? { ...p, stack: 100 } : p)) };
    t = toEnd(act(act(act(deal(t, ['As Ah', 'Ks Kh', '7c 2d'], 'Qd Jc 9s 5h 3c'), 'raise', 1000), 'call'), 'call'));
    expect(resultText(t)).toEqual({ title: 'Ben and Cleo win', detail: 'Ben 300 with a pair of aces, Cleo 1,800 with a pair of kings' });
  });

  it('tell two people with one name apart', () => {
    expect(people('Sam', 'Sam', 'Sam').players.slice(0, 3).map((p) => p!.name)).toEqual(['Sam', 'Sam 2', 'Sam 3']);
  });

  it('count chips taken later when saying who finished ahead', () => {
    let t = toEnd(act(act(deal(people('Ana', 'Ben'), ['As Ah', '7c 2d'], 'Qd Jc 9s 5h 3c'), 'raise', 1000), 'call'));
    t = run(t, { k: 'rebuy', seat: 0 }, { k: 'end' });
    expect(panelText(t)).toMatchObject({ title: 'Ben finished ahead', standings: [{ name: 'Ben', net: '+1,000' }, { name: 'Ana', net: '−1,000' }] });
  });
});

describe('in a knockout', () => {
  const start = () => run(newTable(), { k: 'config', config: TOURNAMENT }, { k: 'sit', seat: 0, name: 'Ana' }, { k: 'sit', seat: 1, name: 'Ben' });
  const allIn = () => toEnd(act(act(deal(start(), ['As Ah', '7c 2d'], 'Qd Jc 9s 5h 3c'), 'raise', 500), 'call'));

  it('nobody has to press anything', () => {
    expect(seatView(start(), 0)!.buttons.deal).toBe('');
    expect(dueFor(start())?.k).toBe('deal');
    expect(dueFor(step(start(), { k: 'away', seat: 1 }))).toBeNull();
  });

  it('the last hand stays up for a while, says who won, and offers no chips', () => {
    const t = allIn();
    expect(afterText(t)).toBe('Ben has all the chips.');
    expect(seatView(t, 0)).toMatchObject({ detail: 'With a pair of aces. You’re out.', buttons: { rebuy: '', deal: '' } });
    expect(dueFor(t)).toEqual({ k: 'finish', after: 9000 });
    expect(dueFor(step(t, { k: 'finish' }))).toBeNull();
  });

  it('time running out is announced, and waiting for somebody doesn’t last for ever', () => {
    let t = step(deal(start(), ['As Ah', '7c 2d']), { k: 'last' });
    expect(handText(t)).toBe('Last hand · Blinds 10 and 20');
    t = act(t, 'fold');
    expect(afterText(t)).toBe('Time’s up, and Ben has the most chips.');
    const gone = step({ ...t, last: false }, { k: 'away', seat: 0 });
    expect(afterText(gone)).toBe('Waiting for someone to come back.');
    expect(dueFor(gone)).toEqual({ k: 'finish', after: 15_000 });
  });
});

describe('the pace', () => {
  it('waits for people, except for one whose phone is asleep', () => {
    let t = three();
    expect(dueFor(t)).toBeNull();
    t = step(t, { k: 'away', seat: 0 });
    expect(dueFor(t)?.k).toBe('skip');
    const key = dueKey(t);
    expect(dueKey(step(t, { k: 'sit', seat: 4, name: 'New' }))).toBe(key); // news about others doesn't restart the clock
    expect(dueKey(step(t, { k: 'skip' }))).not.toBe(key);
  });

  it('deals again by itself while two people have chips', () => {
    const t = act(act(three(), 'fold'), 'fold');
    expect(dueFor(t)?.k).toBe('deal');
    expect(dueFor(run(t, { k: 'away', seat: 0 }, { k: 'away', seat: 1 }))).toBeNull();
  });
});

it('rounds bets to a chip, but always allows the least and the most', () => {
  const range = { min: 45, max: 987 };
  expect([0, 45, 47, 52, 333, 976, 984, 5000].map((n) => tidyBet(n, range))).toEqual([45, 45, 50, 50, 330, 980, 980, 987]);
});

it('seats people round the whole table, clockwise from the bottom', () => {
  expect(seatPlaces(2)).toEqual([{ x: 0, y: 1 }, { x: 0, y: -1 }]);
  expect(seatPlaces(4).map((p) => [p.x, p.y])).toEqual([[0, 1], [-1, 0], [0, -1], [1, 0]]);
});
