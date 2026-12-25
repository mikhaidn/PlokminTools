/**
 * Who may see what. The table's cards and deck are secret; everything a phone is told goes through
 * `seatView`, and every card the big screen draws goes through `faceUp`.
 */
import { best, isCard, type Card } from './cards.ts';
import { blindsAt, canDeal, isLive, liveSeats, optionsFor, playerAt, potTotal, type Move, type Options, type Table } from './table.ts';
import { seatText } from './text.ts';

/** The cards of a seat that everybody may see, or null while they are face down. */
export function faceUp(t: Table, seat: number): Card[] | null {
  const p = playerAt(t, seat);
  if (!p?.cards.length) return null;
  const live = liveSeats(t);
  const showdown = t.phase === 'over' && live.length > 1;
  return p.shows || (isLive(p) && live.length > 1 && (t.open || showdown)) ? p.cards : null;
}

/** The cards that won, to pick out on the table. Empty when nobody had to show. */
export function winningCards(t: Table): Set<Card> {
  if (t.phase !== 'over' || liveSeats(t).length < 2) return new Set();
  return new Set(t.wins.flatMap((w) => w.winners).flatMap(({ seat }) => best([...t.players[seat]!.cards, ...t.board]).cards));
}

/** All one phone needs to draw its page. */
export interface SeatView {
  name: string;
  stack: number;
  bet: number;
  pot: number;
  hand: number;
  board: Card[];
  cards: Card[];
  folded: boolean;
  /** Everyone can see their cards. */
  open: boolean;
  /** What their cards make with the board: "Pair of kings". */
  worth: string;
  title: string;
  detail: string;
  tone: 'turn' | 'won' | '';
  turnNo: number;
  options: Options | null;
  big: number;
  /** Buttons besides betting, by what they would say. Empty ones aren't there. */
  buttons: { rebuy: string; show: string; deal: string };
}

export function seatView(t: Table, seat: number): SeatView | null {
  const p = playerAt(t, seat);
  if (!p) return null;
  const { title, detail, tone, buttons } = seatText(t, seat);
  return {
    name: p.name,
    stack: p.stack,
    bet: p.bet,
    pot: t.phase === 'lobby' ? 0 : potTotal(t),
    hand: t.hand,
    board: t.board,
    cards: p.cards,
    folded: p.folded,
    open: faceUp(t, seat) !== null,
    worth: p.cards.length ? best([...p.cards, ...t.board]).name : '',
    title,
    detail,
    tone,
    turnNo: t.turnNo,
    options: optionsFor(t, seat),
    big: blindsAt(t.config, t.hand).big,
    buttons: { ...buttons, deal: canDeal(t) ? buttons.deal : '' },
  };
}

/** What a phone may ask for. */
export type Ask = { k: 'act'; turnNo: number; move: Move; to?: number } | { k: 'rebuy' } | { k: 'show' } | { k: 'deal' } | { k: 'leave' };

const record = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null);
const MOVES: readonly unknown[] = ['fold', 'check', 'call', 'raise'] satisfies Move[];

/** From another device, so nothing is taken on trust. Whether it is allowed is for the table to say. */
export function readAsk(data: unknown): Ask | null {
  const m = record(data);
  switch (m?.k) {
    case 'act': {
      const { turnNo, move, to } = m;
      if (typeof turnNo !== 'number' || !MOVES.includes(move)) return null;
      return { k: 'act', turnNo, move: move as Move, ...(typeof to === 'number' ? { to } : {}) };
    }
    case 'rebuy':
    case 'show':
    case 'deal':
    case 'leave':
      return { k: m.k };
    default:
      return null;
  }
}

/** Enough of a check that a page from another version is ignored and not drawn half right. */
export function readSeatView(data: unknown): SeatView | null {
  const m = record(data);
  const numbers = ['stack', 'bet', 'pot', 'hand', 'turnNo', 'big'].every((k) => typeof m?.[k] === 'number');
  const words = ['name', 'worth', 'title', 'detail', 'tone'].every((k) => typeof m?.[k] === 'string');
  const cards = [m?.board, m?.cards].every((list) => Array.isArray(list) && list.every(isCard));
  return m && numbers && words && cards && record(m.buttons) && (m.options === null || record(m.options)) ? (m as unknown as SeatView) : null;
}
