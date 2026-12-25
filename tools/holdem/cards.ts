/** A deck of cards, and what a poker hand is worth. A card is its rank and suit: "As", "Td", "7c". */
import type { SuitName } from '../../src/parlor/card.ts';

const SUITS = ['s', 'h', 'd', 'c'] as const;
type Suit = (typeof SUITS)[number];
export type Card = `${string}${Suit}`;

const RANKS = '23456789TJQKA';
const WORDS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'];
const SUIT_WORDS: Record<Suit, SuitName> = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };

export const DECK: readonly Card[] = SUITS.flatMap((s) => [...RANKS].map((r): Card => `${r}${s}`));
const known = new Set<unknown>(DECK);
export const isCard = (c: unknown): c is Card => known.has(c);

export const suitOf = (c: Card) => c[1] as Suit;
/** 2 to 14, where an ace is 14. */
const rankOf = (c: Card) => RANKS.indexOf(c[0]!) + 2;
/** What is printed on the corner. */
const indexOf = (c: Card) => (c[0] === 'T' ? '10' : c[0]!);
/** For the drawing of it. */
export const faceOf = (c: Card) => ({ rank: indexOf(c), suit: SUIT_WORDS[suitOf(c)] });
const word = (rank: number) => WORDS[rank - 2]!;
const many = (rank: number) => (rank === 6 ? 'sixes' : `${word(rank)}s`);

/** Every order is equally likely, and nothing a player can see says anything about the rest. */
export function shuffled(): Card[] {
  const deck = [...DECK];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = below(i + 1);
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return deck;
}

/** A fair whole number from 0 up to n. Numbers from the uneven end of the range are thrown back. */
function below(n: number): number {
  const box = new Uint32Array(1);
  const fair = 2 ** 32 - (2 ** 32 % n);
  do crypto.getRandomValues(box);
  while (box[0]! >= fair);
  return box[0]! % n;
}

export interface Worth {
  /** Higher beats lower; the same is a tie. */
  score: number;
  /** "Two pair, aces and eights". */
  name: string;
  /** The cards that make it, five at most. */
  cards: Card[];
}

/** What up to five cards are worth. Straights and flushes need all five. */
function worthOf(cards: Card[]): Worth {
  const ranks = cards.map(rankOf).sort((a, b) => b - a);
  // The biggest groups first, then the highest: [8, 8, K] is a pair of eights with a king.
  const groups = [...new Set(ranks)].map((r) => ({ r, n: ranks.filter((x) => x === r).length })).sort((a, b) => b.n - a.n || b.r - a.r);
  const [a, b] = groups;
  const five = cards.length === 5;
  const flush = five && cards.every((c) => suitOf(c) === suitOf(cards[0]!));
  const wheel = ranks.join() === '14,5,4,3,2';
  const straight = five && (wheel || (groups.length === 5 && ranks[0]! - ranks[4]! === 4));
  const high = wheel ? 5 : ranks[0]!;

  const is = (kind: number, name: string, order = groups.map((g) => g.r)): Worth => ({
    score: [0, 1, 2, 3, 4].reduce((sum, i) => sum * 15 + (order[i] ?? 0), kind),
    name,
    cards,
  });
  if (straight && flush) return is(8, high === 14 ? 'Royal flush' : `Straight flush, ${word(high)} high`, [high]);
  if (a!.n === 4) return is(7, `Four ${many(a!.r)}`);
  if (a!.n === 3 && b?.n === 2) return is(6, `Full house, ${many(a!.r)} over ${many(b.r)}`);
  if (flush) return is(5, `Flush, ${word(high)} high`);
  if (straight) return is(4, `Straight, ${word(high)} high`, [high]);
  if (a!.n === 3) return is(3, `Three ${many(a!.r)}`);
  if (a!.n === 2 && b?.n === 2) return is(2, `Two pair, ${many(a!.r)} and ${many(b.r)}`);
  if (a!.n === 2) return is(1, `Pair of ${many(a!.r)}`);
  return is(0, `${word(high)[0]!.toUpperCase()}${word(high).slice(1)} high`);
}

/** The best five of up to seven cards. */
export function best(cards: Card[]): Worth {
  if (cards.length <= 5) return worthOf(cards);
  return cards.map((_, i) => best(cards.toSpliced(i, 1))).reduce((a, b) => (b.score > a.score ? b : a));
}
