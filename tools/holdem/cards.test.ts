import { describe, expect, it } from 'vitest';
import { best, DECK, faceOf, isCard, shuffled, type Card } from './cards.ts';

const cards = (text: string) => text.split(' ') as Card[];
const name = (text: string) => best(cards(text)).name;

describe('best', () => {
  it('knows every kind of hand', () => {
    expect(name('As Ks Qs Js Ts 2d 3c')).toBe('Royal flush');
    expect(name('9h 8h 7h 6h 5h Ah Kd')).toBe('Straight flush, nine high');
    expect(name('7s 7h 7d 7c Ks Kh Kd')).toBe('Four sevens');
    expect(name('Ks Kh Kd 4c 4s 2d 9h')).toBe('Full house, kings over fours');
    expect(name('Ad 9d 7d 3d 2d Ks Kh')).toBe('Flush, ace high');
    expect(name('Ts 9h 8d 7c 6s 6h 2d')).toBe('Straight, ten high');
    expect(name('Qs Qh Qd 9c 7s 3h 2d')).toBe('Three queens');
    expect(name('As Ah 8d 8c 5s 5h Kd')).toBe('Two pair, aces and eights');
    expect(name('6s 6h Ad Kc 9s 4h 2d')).toBe('Pair of sixes');
    expect(name('As Jh 9d 7c 5s 3h 2d')).toBe('Ace high');
  });

  it('plays an ace low in a straight, but not around the corner', () => {
    expect(name('As 2h 3d 4c 5s Kh Kd')).toBe('Straight, five high');
    expect(name('Qs Kh Ad 2c 3s 7h 8d')).toBe('Ace high');
    expect(best(cards('As 2h 3d 4c 5s')).score).toBeLessThan(best(cards('2h 3d 4c 5s 6s')).score);
  });

  it('picks the higher of two trips for a full house', () => {
    expect(name('Ks Kh Kd 9c 9s 9d 2h')).toBe('Full house, kings over nines');
  });

  it('orders hands, kickers included, and ties the ones that differ only in suit', () => {
    const order = ['As Kh 9d 7c 5s', '2s 2h Ad Kc Qs', 'Ks Kh 9d 7c 5s', 'Ks Kh Ad 7c 5s', '3s 3h 2d 2c 4s', '2s 2h 2d 3c 4s', 'As 2h 3d 4c 5s', '7d 5d 4d 3d 2d', '2s 2h 2d 3c 3s', '2s 2h 2d 2c 3s', '5s 4s 3s 2s As'];
    const scores = order.map((h) => best(cards(h)).score);
    expect(scores).toEqual(scores.toSorted((a, b) => a - b));
    expect(new Set(scores).size).toBe(order.length);
    expect(best(cards('As Kh 9d 7c 5s')).score).toBe(best(cards('Ad Kc 9s 7h 5d')).score);
    // Only five cards count: the third pair and the last kicker don't break a tie.
    expect(best(cards('As Ah Ks Kh Qd 2c 2d')).score).toBe(best(cards('As Ah Ks Kh Qd 9c 4d')).score);
  });

  it('says which five cards it used, and what two cards are worth before the board', () => {
    expect(best(cards('Ks Kh Kd 4c 4s 2d 9h')).cards.toSorted()).toEqual(cards('4c 4s Kd Kh Ks'));
    expect(name('Js Jh')).toBe('Pair of jacks');
    expect(name('Js 4h')).toBe('Jack high');
  });

  it('deals every kind of five-card hand as often as it should', () => {
    // Over all 2,598,960 hands this is slow, so take every hand with the ace of spades in it.
    const rest = DECK.filter((c) => c !== 'As');
    let flushes = 0;
    let fours = 0;
    for (let a = 0; a < 51; a++) for (let b = a + 1; b < 51; b++) for (let c = b + 1; c < 51; c++) for (let d = c + 1; d < 51; d++) {
      const kind = Math.floor(best(['As', rest[a]!, rest[b]!, rest[c]!, rest[d]!]).score / 15 ** 5);
      if (kind === 5) flushes++;
      if (kind === 7) fours++;
    }
    expect(flushes).toBe(495 - 2); // C(12,4), less the ace-high and five-high straight flushes
    expect(fours).toBe(48 + 12 * 4 / 4); // four aces with any other card, or four of another rank with this ace
  });
});

describe('shuffled', () => {
  it('has every card once, in a new order', () => {
    const deck = shuffled();
    expect(deck.toSorted()).toEqual(DECK.toSorted());
    expect(deck).not.toEqual(shuffled());
  });
});

it('knows a card when it sees one', () => {
  expect(faceOf('Td')).toEqual({ rank: '10', suit: 'diamonds' });
  expect(isCard('Td')).toBe(true);
  for (const bad of ['10d', 'Tx', '', null, 5]) expect(isCard(bad)).toBe(false);
});
