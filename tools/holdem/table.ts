/**
 * No-limit Texas Hold'em as a pure `(table, event) -> table`. It knows nothing about phones, screens
 * or time: the deck comes in with the deal, and `next` says when to turn the next card.
 */
import { best, type Card } from './cards.ts';

export const MOST_PLAYERS = 8;
export const STACKS = [500, 1000, 2000] as const;
export const SMALL_BLIND = 10;
/** Hands between one rise of the blinds and the next. 0 is never. */
export const RISES = [0, 10, 5] as const;
const LEVELS = [1, 2, 3, 5, 8, 10, 15, 20, 30, 50];

export interface Config {
  stack: (typeof STACKS)[number];
  rise: (typeof RISES)[number] | 2;
  /** No more chips once yours are gone, and the game ends when one player has them all. */
  knockout: boolean;
}

export type Move = 'fold' | 'check' | 'call' | 'raise';
/** What a player did last, for the label beside their name. */
export type Deed = 'small' | 'big' | 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'allin';

export interface Player {
  name: string;
  stack: number;
  /** Their phone has gone quiet. They keep their chips and aren't dealt in. */
  away: boolean;
  /** Got up in the middle of a hand; the chair is empty from the next one. */
  left: boolean;
  /** How many times they have been given chips. */
  buyIns: number;
  /** Two cards, or none when not in this hand. Secret: see view.ts for who may see them. */
  cards: Card[];
  folded: boolean;
  /** In front of them on this street, and put in over the whole hand. */
  bet: number;
  put: number;
  /** The bet to match when they last acted on this street, or null if they haven't yet. */
  actedAt: number | null;
  deed: Deed | null;
  /** Chose to show a hand nobody paid to see. */
  shows: boolean;
}

export interface Pot {
  amount: number;
  /** Who can win it. */
  seats: number[];
}
export interface Win extends Pot {
  winners: { seat: number; amount: number }[];
}

export interface Table {
  config: Config;
  players: (Player | null)[];
  /**
   * `lobby`: no game. `betting`: waiting for `turn`. `moving`: betting is done and the next card or
   * the showdown is due. `over`: the hand is finished and paid out.
   */
  phase: 'lobby' | 'betting' | 'moving' | 'over';
  /** Hands dealt so far. In the lobby, how many the last game had. */
  hand: number;
  button: number;
  board: Card[];
  /** What is left to deal. Secret. */
  deck: Card[];
  turn: number | null;
  /** Goes up with every turn, so an answer to an old one can be told apart. */
  turnNo: number;
  /** The bet to match, and the least it can be raised by. */
  toMatch: number;
  minRaise: number;
  /** Nobody can bet any more, so the hands left are face up while the rest of the board is dealt. */
  open: boolean;
  wins: Win[];
  /** In a knockout: time is up, so nothing is dealt after this hand. */
  last: boolean;
  /** In a knockout: it's over, and everyone has had time to see the last hand. */
  done: boolean;
}

export type TableEvent =
  | { k: 'config'; config: Config }
  /** Someone sits down, or comes back. */
  | { k: 'sit'; seat: number; name: string }
  | { k: 'away'; seat: number }
  | { k: 'leave'; seat: number }
  /** Fresh chips for everyone. Then deal. */
  | { k: 'start' }
  | { k: 'end' }
  | { k: 'deal'; deck: Card[] }
  | { k: 'act'; seat: number; turnNo: number; move: Move; to?: number }
  /** Whoever's turn it is checks if they can, and folds if they can't. */
  | { k: 'skip' }
  | { k: 'next' }
  | { k: 'rebuy'; seat: number }
  /** For a knockout: time is up, and then the end of it. */
  | { k: 'last' }
  | { k: 'finish' }
  | { k: 'show'; seat: number };

export const DEFAULTS: Config = { stack: 1000, rise: 0, knockout: false };
/** A game short enough for the lobby. */
export const TOURNAMENT: Config = { stack: 500, rise: 2, knockout: true };

export function newTable(config: Config = DEFAULTS): Table {
  return { config, players: Array.from({ length: MOST_PLAYERS }, () => null), phase: 'lobby', hand: 0, button: -1, board: [], deck: [], turn: null, turnNo: 0, toMatch: 0, minRaise: 0, open: false, wins: [], last: false, done: false };
}

const NOT_IN_HAND = { cards: [], folded: false, bet: 0, put: 0, actedAt: null, deed: null, shows: false } satisfies Partial<Player>;

// ---------- Questions ----------

export const playerAt = (t: Table, seat: number): Player | null => t.players[seat] ?? null;
const seats = (t: Table, which: (p: Player) => boolean) => t.players.flatMap((p, seat) => (p && which(p) ? [seat] : []));
/** Still in the hand, betting or all in. */
export const isLive = (p: Player) => p.cards.length > 0 && !p.folded;
export const liveSeats = (t: Table) => seats(t, isLive);
/** Would be dealt into the next hand. */
export const readySeats = (t: Table) => seats(t, (p) => p.stack > 0 && !p.away && !p.left);
export const canDeal = (t: Table) => t.phase !== 'betting' && t.phase !== 'moving' && !decided(t) && readySeats(t).length > 1;
/** Whether a knockout has had its last hand. */
export const decided = (t: Table) => t.done || (t.config.knockout && t.phase === 'over' && (t.last || seats(t, (p) => p.stack > 0 && !p.left).length < 2));
/** Who has the most chips. Those who went away without coming back don't count while anyone is here. */
export function leaders(t: Table): number[] {
  const among = readySeats(t).length ? readySeats(t) : seats(t, () => true);
  const most = Math.max(...among.map((s) => t.players[s]!.stack));
  return among.filter((s) => t.players[s]!.stack === most);
}

/** The blinds for a hand, counting from 1. */
export function blindsAt({ rise }: Config, hand: number): { small: number; big: number } {
  const level = rise ? Math.min(LEVELS.length - 1, Math.floor(Math.max(0, hand - 1) / rise)) : 0;
  const small = SMALL_BLIND * LEVELS[level]!;
  return { small, big: small * 2 };
}

/** Seats in playing order, starting to the left of one of them and ending with it. */
function leftOf(t: Table, seat: number, among: number[]): number[] {
  const n = t.players.length;
  const distance = (s: number) => (s - seat - 1 + 2 * n) % n;
  return among.toSorted((a, b) => distance(a) - distance(b));
}

export interface Options {
  /** What calling costs. 0 means they can check. */
  call: number;
  /** The least and most they can make the bet, or null when they can't raise. */
  raise: { min: number; max: number } | null;
}

export function optionsFor(t: Table, seat: number): Options | null {
  const p = playerAt(t, seat);
  if (!p || t.phase !== 'betting' || t.turn !== seat) return null;
  const all = p.bet + p.stack;
  const call = Math.min(p.stack, t.toMatch - p.bet);
  // An all-in for less than a full raise doesn't let those who already acted raise again.
  const mayRaise = p.actedAt === null || t.toMatch - p.actedAt >= t.minRaise;
  const someoneCanAnswer = liveSeats(t).some((s) => s !== seat && t.players[s]!.stack > 0);
  if (!mayRaise || !someoneCanAnswer || all <= t.toMatch) return { call, raise: null };
  return { call, raise: { min: Math.min(all, t.toMatch + t.minRaise), max: all } };
}

/** The pots as they stand: one for everybody, and one more for each player who is all in for less. */
export function potsOf(t: Table): Pot[] {
  const pots: Pot[] = [];
  let paid = 0;
  for (const level of [...new Set(t.players.map((p) => p?.put ?? 0))].filter(Boolean).sort((a, b) => a - b)) {
    const amount = t.players.reduce((sum, p) => sum + Math.max(0, Math.min(p?.put ?? 0, level) - paid), 0);
    paid = level;
    const able = seats(t, (p) => isLive(p) && p.put >= level);
    const last = pots.at(-1);
    // Chips nobody left can win on their own, such as a folded raise, go to the pot below.
    if (last && (!able.length || able.length === last.seats.length)) last.amount += amount;
    else pots.push({ amount, seats: able.length ? able : liveSeats(t) });
  }
  return pots;
}

export const potTotal = (t: Table) => t.players.reduce((sum, p) => sum + (p?.put ?? 0), 0);

// ---------- Changes ----------

const edit = (t: Table, seat: number, change: Partial<Player>): Table => ({ ...t, players: t.players.map((p, s) => (s === seat && p ? { ...p, ...change } : p)) });
const editAll = (t: Table, change: (p: Player) => Partial<Player>): Table => ({ ...t, players: t.players.map((p) => p && { ...p, ...change(p) }) });

function pay(t: Table, seat: number, amount: number, deed: Deed): Table {
  const p = t.players[seat]!;
  const paid = Math.min(amount, p.stack);
  return edit(t, seat, { stack: p.stack - paid, bet: p.bet + paid, put: p.put + paid, deed: paid > 0 && paid === p.stack ? 'allin' : deed });
}

function deal(t: Table, deck: Card[]): Table {
  // Empty the chairs of those who left, and clear away the last hand.
  t = { ...t, players: t.players.map((p) => (p && !p.left ? { ...p, ...NOT_IN_HAND } : null)) };
  const ready = readySeats(t);
  const button = leftOf(t, t.button, ready)[0]!;
  const order = leftOf(t, button, ready);
  const { small, big } = blindsAt(t.config, t.hand + 1);
  order.forEach((seat, i) => (t = edit(t, seat, { cards: [deck[i]!, deck[i + order.length]!] })));
  // With two players the button is the small blind.
  const [first, second] = order.length === 2 ? [button, order[0]!] : [order[0]!, order[1]!];
  t = pay(pay(t, first, small, 'small'), second, big, 'big');
  return passTurn({ ...t, hand: t.hand + 1, button, board: [], deck: deck.slice(order.length * 2), toMatch: big, minRaise: big, open: false, wins: [] }, second);
}

/** Whatever nobody could match goes back to whoever bet it. */
function returnUncalled(t: Table): Table {
  const [top, second] = seats(t, () => true).sort((a, b) => t.players[b]!.put - t.players[a]!.put);
  if (top === undefined || !isLive(t.players[top]!)) return t;
  const p = t.players[top]!;
  const extra = p.put - (second === undefined ? 0 : t.players[second]!.put);
  if (extra === 0) return t;
  return edit(t, top, { stack: p.stack + extra, bet: p.bet - extra, put: p.put - extra, deed: p.deed === 'allin' ? 'raise' : p.deed });
}

/** Finds who acts after a seat, or ends the street, or the hand. */
function passTurn(t: Table, after: number): Table {
  const live = liveSeats(t);
  if (live.length === 1) return finish(t);
  const withChips = live.filter((s) => t.players[s]!.stack > 0);
  const owes = (s: number) => t.players[s]!.bet < Math.max(...live.filter((o) => o !== s).map((o) => t.players[o]!.bet));
  // One player alone has nobody to bet against, unless they still have an all-in to answer.
  const betting = withChips.length > 1 || withChips.some(owes);
  const waiting = betting ? withChips.filter((s) => t.players[s]!.actedAt === null || t.players[s]!.bet < t.toMatch) : [];
  const turn = leftOf(t, after, waiting)[0];
  if (turn !== undefined) return { ...t, phase: 'betting', turn, turnNo: t.turnNo + 1 };
  return { ...returnUncalled(t), phase: 'moving', turn: null, open: t.open || withChips.length < 2 };
}

function act(t: Table, seat: number, move: Move, to = 0): Table {
  const can = optionsFor(t, seat);
  if (!can) return t;
  const p = t.players[seat]!;
  if (move === 'fold') t = edit(t, seat, { folded: true, deed: 'fold' });
  else if (move === 'check') {
    if (can.call > 0) return t;
    t = edit(t, seat, { deed: 'check' });
  } else if (move === 'call') {
    if (can.call === 0) return t;
    t = pay(t, seat, can.call, 'call');
  } else {
    if (!can.raise || !Number.isInteger(to) || to < can.raise.min || to > can.raise.max) return t;
    const deed = t.toMatch === 0 ? 'bet' : 'raise';
    const by = to - t.toMatch;
    t = pay({ ...t, toMatch: to, minRaise: Math.max(t.minRaise, by) }, seat, to - p.bet, deed);
  }
  return passTurn(edit(t, seat, { actedAt: t.toMatch }), seat);
}

/** The next street, or the showdown after the last one. */
function next(t: Table): Table {
  if (t.board.length === 5) return finish(t);
  const n = t.board.length ? 1 : 3;
  t = editAll(t, (p) => ({ bet: 0, actedAt: null, deed: p.deed === 'fold' || p.deed === 'allin' ? p.deed : null }));
  return passTurn({ ...t, board: [...t.board, ...t.deck.slice(0, n)], deck: t.deck.slice(n), toMatch: 0, minRaise: blindsAt(t.config, t.hand).big }, t.button);
}

function finish(t: Table): Table {
  t = returnUncalled(t);
  const live = liveSeats(t);
  const score = (s: number) => (live.length > 1 ? best([...t.players[s]!.cards, ...t.board]).score : 0);
  const wins = potsOf(t).map((pot): Win => {
    const top = Math.max(...pot.seats.map(score));
    // Chips that don't divide go one each to the first winners left of the button.
    const winners = leftOf(t, t.button, pot.seats.filter((s) => score(s) === top));
    const share = Math.floor(pot.amount / winners.length);
    return { ...pot, winners: winners.map((seat, i) => ({ seat, amount: share + (i < pot.amount % winners.length ? 1 : 0) })) };
  });
  for (const { seat, amount } of wins.flatMap((w) => w.winners)) t = edit(t, seat, { stack: t.players[seat]!.stack + amount });
  return { ...t, phase: 'over', turn: null, wins };
}

/** Out of the hand, whether or not it is their turn. */
function drop(t: Table, seat: number): Table {
  const p = t.players[seat]!;
  if ((t.phase !== 'betting' && t.phase !== 'moving') || !isLive(p)) return t;
  if (t.turn === seat) return act(t, seat, 'fold');
  t = edit(t, seat, { folded: true, deed: 'fold' });
  return liveSeats(t).length === 1 ? finish(t) : t;
}

/** Two people called Sam are Sam and Sam 2. */
function nameFor(t: Table, seat: number, name: string): string {
  const taken = new Set(t.players.flatMap((p, s) => (p && s !== seat ? [p.name] : [])));
  let n = 1;
  let own = name;
  while (taken.has(own)) own = `${name} ${++n}`;
  return own;
}

export function step(t: Table, e: TableEvent): Table {
  switch (e.k) {
    case 'config':
      return t.phase === 'lobby' ? { ...freshChips(t, e.config), config: e.config } : t;
    case 'sit': {
      const own = playerAt(t, e.seat);
      const name = nameFor(t, e.seat, e.name);
      if (own) return edit(t, e.seat, { name, away: false, left: false });
      const player: Player = { name, stack: t.config.stack, away: false, left: false, buyIns: 1, ...NOT_IN_HAND };
      return { ...t, players: t.players.map((p, s) => (s === e.seat ? player : p)) };
    }
    case 'away':
      return edit(t, e.seat, { away: true });
    case 'leave': {
      if (!playerAt(t, e.seat)) return t;
      const left = edit(drop(t, e.seat), e.seat, { left: true });
      // Nothing of theirs is on the table, so the chair is free at once.
      return left.players[e.seat]!.put === 0 || left.phase === 'lobby' ? { ...left, players: left.players.with(e.seat, null) } : left;
    }
    case 'start':
      return freshChips(cleared(t), t.config);
    case 'end': {
      // Bets in a hand that is cut short go back. Everyone's chips stay, to see how they did.
      const unfinished = t.phase === 'betting' || t.phase === 'moving';
      return { ...cleared(editAll(t, (p) => ({ stack: p.stack + (unfinished ? p.put : 0) }))), hand: t.hand };
    }
    case 'deal':
      return canDeal(t) ? deal(t, e.deck) : t;
    case 'act':
      return e.turnNo === t.turnNo ? act(t, e.seat, e.move, e.to) : t;
    case 'skip':
      return t.turn === null ? t : act(t, t.turn, optionsFor(t, t.turn)!.call > 0 ? 'fold' : 'check');
    case 'next':
      return t.phase === 'moving' ? next(t) : t;
    case 'rebuy': {
      const p = playerAt(t, e.seat);
      const broke = p && !t.config.knockout && p.stack === 0 && (t.phase === 'over' || !isLive(p));
      return broke ? edit(t, e.seat, { stack: t.config.stack, buyIns: p.buyIns + 1 }) : t;
    }
    case 'last':
      return t.config.knockout ? { ...t, last: true } : t;
    case 'finish':
      return t.config.knockout && t.phase === 'over' && !canDeal(t) ? { ...t, done: true } : t;
    case 'show':
      return t.phase === 'over' && playerAt(t, e.seat)?.cards.length ? edit(t, e.seat, { shows: true }) : t;
  }
}

/** The same people, with nothing on the table. */
const cleared = (t: Table): Table => ({ ...newTable(t.config), players: t.players.map((p) => (p && !p.left ? { ...p, ...NOT_IN_HAND } : null)), button: t.button, turnNo: t.turnNo });
const freshChips = (t: Table, { stack }: Config): Table => ({ ...editAll(t, () => ({ stack, buyIns: 1 })), hand: 0 });
