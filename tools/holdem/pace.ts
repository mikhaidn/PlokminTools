/** When the table moves on by itself: cards turn over at a pace people can follow. */
import { canDeal, decided, liveSeats, playerAt, type Table } from './table.ts';

export interface Due {
  k: 'next' | 'deal' | 'skip' | 'finish';
  after: number;
}

/** Long enough for a phone that slept to come back. */
const AWAY_MS = 15_000;

/** A showdown takes longer to take in than everybody folding. */
const readingTime = (t: Table) => (liveSeats(t).length > 1 ? 9000 : 4500);

export function dueFor(t: Table): Due | null {
  switch (t.phase) {
    case 'moving':
      // With everyone all in, each card is the drama.
      return { k: 'next', after: t.open ? 2200 : 1100 };
    case 'over':
      if (canDeal(t)) return { k: 'deal', after: readingTime(t) };
      // A knockout goes on without somebody who has gone, once nobody else is left to play.
      return t.config.knockout && !t.done ? { k: 'finish', after: decided(t) ? readingTime(t) : AWAY_MS } : null;
    case 'betting':
      return playerAt(t, t.turn!)!.away ? { k: 'skip', after: AWAY_MS } : null;
    case 'lobby':
      return t.config.knockout && canDeal(t) ? { k: 'deal', after: 1500 } : null;
  }
}

/** Two tables with the same key are waiting for the same thing, so the clock keeps running. */
export const dueKey = (t: Table) => JSON.stringify([t.phase, t.hand, t.board.length, t.turnNo, dueFor(t)?.k]);
