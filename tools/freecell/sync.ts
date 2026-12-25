/**
 * One game on several screens. The big screen's copy is the one that counts: a phone shows its own
 * move at once and sends it, and gets the big screen's game back if somebody else was faster. Pure.
 */

/** A game as The Parlor says it (site/js/shared.js there). It checks the moves against the rules itself. */
export interface Game {
  deal: number;
  moves: string[];
  /** Milliseconds played. */
  time: number;
}

/** What a phone says. `on` is the version it changed. */
export type Ask = { k: 'game'; on: number; game: Game } | { k: 'hold'; cards: string[] };
/** Cards somebody has picked up. */
export interface Hold {
  seat: number;
  name: string;
  colour: string;
  cards: string[];
}
/** What the big screen says to every phone. */
export type News = { k: 'game'; n: number; game: Game } | { k: 'holds'; holds: Hold[] };

const record = (v: unknown): Record<string, unknown> | null => (typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : null);
const count = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const words = (v: unknown, most: number, length: number): v is string[] => Array.isArray(v) && v.length <= most && v.every((w) => typeof w === 'string' && w.length <= length);
/** A run is at most king to ace. */
const isHold = (v: unknown): v is string[] => words(v, 13, 3);

function readGame(v: unknown): Game | null {
  const g = record(v);
  return g && count(g.deal) && count(g.time) && words(g.moves, 1000, 40) ? { deal: g.deal, moves: g.moves, time: g.time } : null;
}

export function readAsk(data: unknown): Ask | null {
  const m = record(data);
  if (m?.k === 'hold') return isHold(m.cards) ? { k: 'hold', cards: m.cards } : null;
  const game = m?.k === 'game' && count(m.on) ? readGame(m.game) : null;
  return game && { k: 'game', on: m!.on as number, game };
}

export function readNews(data: unknown): News | null {
  const m = record(data);
  if (m?.k === 'holds' && Array.isArray(m.holds)) {
    const holds = m.holds.flatMap((v: unknown): Hold[] => {
      const h = record(v);
      return h && count(h.seat) && typeof h.name === 'string' && typeof h.colour === 'string' && isHold(h.cards) ? [{ seat: h.seat, name: h.name, colour: h.colour, cards: h.cards }] : [];
    });
    return { k: 'holds', holds };
  }
  const game = m?.k === 'game' && count(m.n) ? readGame(m.game) : null;
  return game && { k: 'game', n: m!.n as number, game };
}

export const sameGame = (a: Game | null, b: Game | null): boolean => a?.deal === b?.deal && a?.moves.join() === b?.moves.join();

/** The phone's side: what to send, and what to show. */
export class Mirror {
  private version = 0;
  /** What this phone's player has made of it, still unanswered. */
  private sent: Game | null = null;
  private next: Game | null = null;

  constructor(private readonly send: (ask: Ask) => boolean) {}

  /** The player changed something here. A change on top of one still on its way waits for the answer. */
  changed(game: Game): void {
    if (this.sent) this.next = game;
    else if (this.send({ k: 'game', on: this.version, game })) this.sent = game;
  }

  /** The big screen's game. Returns what to show instead of what is there, or null to leave it. */
  heard(n: number, game: Game): Game | null {
    const { sent, next } = this;
    this.version = n;
    this.sent = this.next = null;
    if (!sent || !sameGame(sent, game)) return game;
    if (next) this.changed(next);
    return null;
  }

  /** The connection is gone, and any answer with it. The big screen says how things are when it is back. */
  lost(): void {
    this.sent = this.next = null;
  }
}
