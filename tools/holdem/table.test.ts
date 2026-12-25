import { describe, expect, it } from 'vitest';
import { DECK, shuffled, type Card } from './cards.ts';
import { blindsAt, canDeal, decided, leaders, liveSeats, newTable, optionsFor, potsOf, potTotal, step, TOURNAMENT, type Move, type Table, type TableEvent } from './table.ts';

const run = (t: Table, ...events: TableEvent[]) => events.reduce(step, t);
const chips = (t: Table) => t.players.reduce((sum, p) => sum + (p ? p.stack + (t.phase === 'betting' || t.phase === 'moving' ? p.put : 0) : 0), 0);

/** A table with these stacks, in seats 0, 1, 2… */
function seated(...stacks: number[]): Table {
  const t = run(newTable(), ...stacks.map((_, seat): TableEvent => ({ k: 'sit', seat, name: `P${seat}` })));
  return { ...t, players: t.players.map((p, i) => p && { ...p, stack: stacks[i]! }) };
}
/** A deck that deals `hands` (in the order cards go round, from the left of the button) and then `board`. */
function deckOf(hands: string[], board = ''): Card[] {
  const pairs = hands.map((h) => h.split(' ') as Card[]);
  const top = [...pairs.map((h) => h[0]!), ...pairs.map((h) => h[1]!), ...(board ? (board.split(' ') as Card[]) : [])];
  return [...top, ...DECK.filter((c) => !top.includes(c))];
}
const deal = (t: Table, deck: Card[] = shuffled()) => step(t, { k: 'deal', deck });
/** Whoever is up does each of these: "fold", "check", "call", or a number to raise to. */
function play(t: Table, ...moves: (Exclude<Move, 'raise'> | number)[]): Table {
  for (const m of moves) {
    expect(t.phase).toBe('betting');
    const before = t;
    t = step(t, { k: 'act', seat: t.turn!, turnNo: t.turnNo, ...(typeof m === 'number' ? { move: 'raise', to: m } : { move: m }) });
    expect(t, `${m} should be allowed`).not.toBe(before);
  }
  return t;
}
const next = (t: Table) => step(t, { k: 'next' });
function runOut(t: Table): Table {
  while (t.phase === 'moving') t = next(t);
  return t;
}
const stacks = (t: Table) => t.players.filter((p) => p !== null).map((p) => p.stack);

describe('a hand', () => {
  it('posts blinds left of the button and starts left of them', () => {
    const t = deal(seated(1000, 1000, 1000, 1000));
    expect(t.button).toBe(0);
    expect(t.players.slice(0, 4).map((p) => p!.bet)).toEqual([0, 10, 20, 0]);
    expect(t.turn).toBe(3);
    expect(liveSeats(t)).toEqual([0, 1, 2, 3]);
    expect(new Set([...t.deck, ...t.players.flatMap((p) => p?.cards ?? [])]).size).toBe(52);
  });

  it('with two players, the button is the small blind, first before the flop and last after it', () => {
    let t = deal(seated(1000, 1000));
    expect([t.button, t.players[0]!.bet, t.players[1]!.bet, t.turn]).toEqual([0, 10, 20, 0]);
    t = next(play(t, 'call', 'check'));
    expect(t.board).toHaveLength(3);
    expect(t.turn).toBe(1);
  });

  it('lets the big blind raise when everyone only called', () => {
    let t = play(deal(seated(1000, 1000, 1000)), 'call', 'call');
    expect(t.turn).toBe(2);
    expect(optionsFor(t, 2)).toEqual({ call: 0, raise: { min: 40, max: 1000 } });
    t = play(t, 'check');
    expect(t.phase).toBe('moving');
  });

  it('goes flop, turn, river, showdown, and pays the best hand', () => {
    let t = deal(seated(1000, 1000), deckOf(['Ah Kh', '7c 2d'], 'As Ks 9d 5c 3h'));
    t = next(play(t, 'call', 'check'));
    for (const n of [3, 4, 5]) {
      expect(t.board).toHaveLength(n);
      t = next(play(t, 'check', 'check'));
    }
    expect(t.phase).toBe('over');
    expect(t.wins).toEqual([{ amount: 40, seats: [0, 1], winners: [{ seat: 1, amount: 40 }] }]);
    expect(stacks(t)).toEqual([980, 1020]);
  });

  it('ends as soon as one player is left, and gives back what nobody called', () => {
    let t = play(deal(seated(1000, 1000, 1000)), 500, 'fold', 'fold');
    expect(t.phase).toBe('over');
    expect(t.wins[0]!).toMatchObject({ amount: 50, winners: [{ seat: 0, amount: 50 }] });
    expect(stacks(t)).toEqual([1030, 990, 980]);
    // The button has moved to seat 1. Everyone folds to the big blind, who wins the small one.
    t = play(deal(t), 'fold', 'fold');
    expect(stacks(t)).toEqual([1040, 990, 970]);
  });

  it('moves the button on, past empty chairs and people without chips', () => {
    let t = play(deal(seated(1000, 0, 1000, 1000)), 'fold', 'fold');
    expect(t.players[1]!.cards).toEqual([]);
    expect(t.button).toBe(0);
    t = deal(t);
    expect(t.button).toBe(2);
  });
});

describe('raising', () => {
  it('has to be by at least the last raise', () => {
    let t = play(deal(seated(1000, 1000, 1000)), 70); // up 50
    expect(optionsFor(t, 1)).toEqual({ call: 60, raise: { min: 120, max: 1000 } });
    const refuse = (to: number) => expect(step(t, { k: 'act', seat: 1, turnNo: t.turnNo, move: 'raise', to })).toBe(t);
    for (const to of [119, 1001, 120.5, NaN, -20]) refuse(to);
    t = play(t, 200); // up 130
    expect(optionsFor(t, 2)!.raise!.min).toBe(330);
  });

  it('is open to all-ins for less, which let nobody who already acted raise again', () => {
    // Seat 0 bets 100 on the flop, seat 1 goes all in for 150: a raise of only 50.
    let t = play(deal(seated(1000, 170, 1000)), 'call', 'call', 'check');
    t = play(next(t), 'check', 'check', 100, 150);
    expect(t.players[1]!.stack).toBe(0);
    expect(optionsFor(t, 2)).toEqual({ call: 150, raise: { min: 250, max: 980 } }); // only checked before
    t = play(t, 'call');
    expect(optionsFor(t, 0)).toEqual({ call: 50, raise: null });
    t = play(t, 'call');
    expect(t.phase).toBe('moving');
  });

  it('opens again when several short all-ins add up to a full raise', () => {
    let t = play(deal(seated(1000, 180, 240, 1000)), 'call', 'call', 'call', 'check');
    t = play(next(t), 'check', 'check', 100, 'call', 160, 220);
    expect(t.turn).toBe(3);
    expect(optionsFor(t, 3)!.raise).toEqual({ min: 320, max: 980 });
  });

  it('is pointless when everyone else is all in', () => {
    const t = play(deal(seated(1000, 1000, 50)), 'fold', 50);
    expect(t.turn).toBe(2);
    expect(optionsFor(t, 2)).toEqual({ call: 30, raise: null });
  });
});

describe('all in', () => {
  it('deals the rest of the board with nothing left to decide, hands open', () => {
    let t = play(deal(seated(1000, 400), deckOf(['Qs Qh', '7c 2d'], 'As Ks 9d 5c 3h')), 1000, 'call');
    expect(t).toMatchObject({ phase: 'moving', open: true });
    // What seat 1 couldn't match has already gone back.
    expect(stacks(t)).toEqual([600, 0]);
    expect(potTotal(t)).toBe(800);
    t = runOut(t);
    expect(t.board).toHaveLength(5);
    expect(stacks(t)).toEqual([600, 800]);
  });

  it('makes a side pot for each stack', () => {
    // From the left of the button: seats 1, 2, 0. The shortest stack has the best hand.
    let t = deal(seated(1000, 100, 400), deckOf(['As Ah', 'Ks Kh', '7c 2d'], 'Qd Jc 9s 5h 3c'));
    t = play(t, 1000, 'call', 'call');
    expect(potsOf(t)).toEqual([
      { amount: 300, seats: [0, 1, 2] },
      { amount: 600, seats: [0, 2] },
    ]);
    t = runOut(t);
    expect(stacks(t)).toEqual([600, 300, 600]);
  });

  it('leaves folded chips in the pot without letting them make a pot of their own', () => {
    let t = play(deal(seated(1000, 1000, 1000)), 100, 'call', 'call');
    t = play(next(t), 200, 'fold', 'call');
    expect(potsOf(t)).toEqual([{ amount: 700, seats: [0, 1] }]);
  });

  it('works when the blinds are more than someone has', () => {
    let t = deal(seated(1000, 1000, 5), deckOf(['Ks Kh', 'As Ah', '7c 2d'], 'Qd Jc 9s 5h 3c'));
    expect(t.players[2]).toMatchObject({ stack: 0, bet: 5, deed: 'allin' });
    // The bet to call is still the whole big blind.
    expect(optionsFor(t, 0)!.call).toBe(20);
    // The small blind already has more in than the five there is to win from seat 2.
    t = runOut(play(t, 'fold'));
    expect(stacks(t)).toEqual([1000, 995, 10]);
  });

  it('is over at once when a blind takes both players all in', () => {
    const t = runOut(deal(seated(10, 15)));
    expect(t.phase).toBe('over');
    expect(chips(t)).toBe(25);
  });
});

describe('ties', () => {
  it('share the pot, with odd chips going to the left of the button', () => {
    let t = deal(seated(1000, 1000, 1000), deckOf(['As Kd', '2c 3d', 'Ah Kc'], 'Qd Jc 9s 5h 5c'));
    t = play(t, 25 + 20, 'call', 'call'); // 45 each: 135
    t = play(next(t), 'check', 'check', 'check');
    t = play(next(t), 'check', 'check', 'check');
    t = next(play(next(t), 'check', 'fold', 'check'));
    expect(t.wins[0]!.winners).toEqual([{ seat: 1, amount: 68 }, { seat: 0, amount: 67 }]);
  });
});

describe('people', () => {
  it('who are away or new wait for the next hand', () => {
    let t = run(seated(1000, 1000, 1000), { k: 'away', seat: 2 });
    t = run(deal(t), { k: 'sit', seat: 5, name: 'New' });
    expect(liveSeats(t)).toEqual([0, 1]);
    t = deal(run(play(t, 'fold'), { k: 'sit', seat: 2, name: 'Back' }));
    expect(liveSeats(t)).toEqual([0, 1, 2, 5]);
    expect(t.players[2]!.name).toBe('Back');
  });

  it('who leave fold, and their chair is empty after the hand', () => {
    let t = play(deal(seated(1000, 1000, 1000)), 100, 'call');
    t = step(t, { k: 'leave', seat: 0 }); // not their turn
    expect(t.turn).toBe(2);
    t = play(t, 'fold');
    expect(t.phase).toBe('over');
    expect(t.wins[0]!).toMatchObject({ amount: 220, winners: [{ seat: 1, amount: 220 }] });
    t = deal(t);
    expect(t.players[0]).toBeNull();
    // On their turn, the turn passes on; with nothing bet, the chair is free straight away.
    t = deal(seated(1000, 1000, 1000, 1000));
    t = step(t, { k: 'leave', seat: 3 });
    expect([t.turn, t.players[3]]).toEqual([0, null]);
  });

  it('who raised most and then left don’t strand their chips', () => {
    let t = play(deal(seated(1000, 1000, 1000), deckOf(['Ks Kh', '7c 2d', 'As Ah'], 'Qd Jc 9s 5h 3c')), 300);
    t = run(t, { k: 'leave', seat: 0 });
    t = play(t, 'call', 'call');
    for (let i = 0; i < 3; i++) t = play(next(t), 'check', 'check');
    t = next(t);
    expect(t.wins).toEqual([{ amount: 900, seats: [1, 2], winners: [{ seat: 1, amount: 900 }] }]);
  });

  it('who run out of chips can have more', () => {
    let t = runOut(play(deal(seated(1000, 1000), deckOf(['Qs Qh', '7c 2d'], 'As Ks 9d 5c 3h')), 1000, 'call'));
    expect(stacks(t)).toEqual([0, 2000]);
    expect(canDeal(t)).toBe(false);
    expect(step(t, { k: 'rebuy', seat: 1 })).toBe(t);
    t = step(t, { k: 'rebuy', seat: 0 });
    expect(t.players[0]).toMatchObject({ stack: 1000, buyIns: 2 });
    expect(canDeal(t)).toBe(true);
  });

  it('can only act on their own turn, once, and only as the rules allow', () => {
    const t = deal(seated(1000, 1000, 1000));
    const act = (seat: number, turnNo: number, move: Move) => step(t, { k: 'act', seat, turnNo, move });
    expect(act(1, t.turnNo, 'fold')).toBe(t);
    expect(act(0, t.turnNo - 1, 'fold')).toBe(t);
    expect(act(0, t.turnNo, 'check')).toBe(t);
    expect(act(0, t.turnNo, 'fold')).not.toBe(t);
  });

  it('who take too long check if they can and fold if they can’t', () => {
    let t = step(deal(seated(1000, 1000, 1000)), { k: 'skip' });
    expect(t.players[0]!.folded).toBe(true);
    t = step(play(t, 'call'), { k: 'skip' });
    expect(t.players[2]).toMatchObject({ folded: false, deed: 'check' });
  });
});

describe('a knockout', () => {
  const knockout = (...given: number[]): Table => ({ ...seated(...given), config: TOURNAMENT });
  const BOARD = 'Qd Jc 9s 5h 3c';

  it('goes on without those who are out, who can’t buy back in, until one player has it all', () => {
    let t = runOut(play(deal(knockout(500, 500, 500), deckOf(['As Ah', 'Ks Kh', '7c 2d'], BOARD)), 500, 'call', 'fold'));
    expect(stacks(t)).toEqual([0, 1020, 480]);
    expect(step(t, { k: 'rebuy', seat: 0 })).toBe(t);
    expect([decided(t), canDeal(t)]).toEqual([false, true]);
    expect(step(t, { k: 'finish' })).toBe(t);

    // The aces are seat 2’s now, who doubles up, and then has the rest.
    t = deal(t, deckOf(['As Ah', '7c 2d'], BOARD));
    expect([t.button, ...liveSeats(t)]).toEqual([1, 1, 2]);
    t = runOut(play(t, 480, 'call'));
    expect([stacks(t), decided(t)]).toEqual([[0, 540, 960], false]);
    t = runOut(play(deal(t, deckOf(['7c 2d', 'As Ah'], BOARD)), 540, 'call'));
    expect([stacks(t), decided(t), canDeal(t)]).toEqual([[0, 0, 1500], true, false]);
    expect(leaders(t)).toEqual([2]);
  });

  it('has a last hand when time is up, and the most chips win', () => {
    let t = step(deal(knockout(500, 500, 500)), { k: 'last' });
    expect([t.phase, decided(t)]).toEqual(['betting', false]);
    t = play(t, 'fold', 'fold');
    expect([decided(t), canDeal(t)]).toEqual([true, false]);
    t = step(t, { k: 'finish' });
    expect(t).toMatchObject({ done: true, phase: 'over' });
    expect(leaders(t)).toEqual([2]);
    expect(leaders(knockout(500, 700, 700))).toEqual([1, 2]);
  });

  it('is won by whoever is still here when everybody else has gone', () => {
    let t = play(deal(knockout(300, 700)), 'fold');
    t = step(t, { k: 'away', seat: 1 });
    expect([decided(t), canDeal(t)]).toEqual([false, false]);
    expect(leaders(step(t, { k: 'finish' }))).toEqual([0]);
    expect(canDeal(step(t, { k: 'sit', seat: 1, name: 'P1' }))).toBe(true);
  });

  it('is only for knockouts', () => {
    const t = play(deal(seated(1000, 20)), 'fold');
    expect(step(t, { k: 'last' })).toBe(t);
    expect(step(t, { k: 'finish' })).toBe(t);
  });
});

describe('a game', () => {
  it('gives bets back when it is stopped in the middle, and fresh chips when it starts again', () => {
    let t = step(play(deal(seated(700, 1300)), 200), { k: 'end' });
    expect(t).toMatchObject({ phase: 'lobby', hand: 1 });
    expect(stacks(t)).toEqual([700, 1300]);
    t = step(t, { k: 'start' });
    expect(stacks(t)).toEqual([1000, 1000]);
  });

  it('raises the blinds if asked', () => {
    expect(blindsAt({ stack: 1000, rise: 0, knockout: false }, 99)).toEqual({ small: 10, big: 20 });
    expect([1, 10, 11, 21, 500].map((h) => blindsAt({ stack: 1000, rise: 10, knockout: false }, h).big)).toEqual([20, 20, 40, 60, 1000]);
  });

  it('never makes or loses a chip, or gets stuck, whatever people do', () => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let game = 0; game < 300; game++) {
      let t = seated(...Array.from({ length: 2 + rnd(7) }, () => 5 + rnd(1500)));
      const total = chips(t);
      for (let hand = 0; hand < 6 && canDeal(t); hand++) {
        t = deal(t, DECK.map((c) => ({ c, r: rnd(1e6) })).sort((a, b) => a.r - b.r).map(({ c }) => c));
        for (let i = 0; t.phase !== 'over'; i++) {
          expect(i).toBeLessThan(400);
          expect(chips(t)).toBe(total);
          expect(potsOf(t).reduce((sum, p) => sum + p.amount, 0)).toBe(potTotal(t));
          if (t.phase === 'moving') t = next(t);
          else {
            const { call, raise } = optionsFor(t, t.turn!)!;
            const roll = rnd(10);
            const to = raise && (roll === 0 ? raise.max : raise.min + rnd(raise.max - raise.min + 1));
            t = play(t, roll < 3 && to ? to : call === 0 ? 'check' : roll < 8 ? 'call' : 'fold');
          }
        }
        expect(chips(t)).toBe(total);
        expect(t.players.every((p) => !p || p.stack >= 0)).toBe(true);
      }
    }
  });
});
