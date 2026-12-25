/** When the table moves on by itself: cards turn over at a pace people can follow. */
import { canDeal, liveSeats, playerAt, type Table } from './table.ts';

export interface Due {
  k: 'next' | 'deal' | 'skip';
  after: number;
}

/** Long enough for a phone that slept to come back. */
const AWAY_MS = 15_000;

export function dueFor(t: Table): Due | null {
  switch (t.phase) {
    case 'moving':
      // With everyone all in, each card is the drama.
      return { k: 'next', after: t.open ? 2200 : 1100 };
    case 'over':
      return canDeal(t) ? { k: 'deal', after: liveSeats(t).length > 1 ? 9000 : 4500 } : null;
    case 'betting':
      return playerAt(t, t.turn!)!.away ? { k: 'skip', after: AWAY_MS } : null;
    case 'lobby':
      return null;
  }
}

/** Two tables with the same key are waiting for the same thing, so the clock keeps running. */
export const dueKey = (t: Table) => JSON.stringify([t.phase, t.hand, t.board.length, t.turnNo, dueFor(t)?.k]);
