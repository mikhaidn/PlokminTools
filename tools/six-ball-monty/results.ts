/** What everybody made in the game that has just ended, and who has won how many since the page was opened. Pure. */
import type { Device } from './devices.ts';
import { winnersOf, type Match } from './match.ts';
import type { Tally } from './table.ts';
import { nameOf, type Names } from './text.ts';

export interface Result extends Pick<Tally, 'popped' | 'sent' | 'chain'> {
  readonly name: string;
  /** Which table it was, and so which colour. Null for Monty. */
  readonly player: number | null;
  readonly place: number;
  /** Games won so far. */
  readonly wins: number;
  readonly shapes: number;
}

/** Games won, by person. A phone that drops out and comes back goes on counting, and somebody else in its place starts at none. */
export class Wins {
  private readonly won = new Map<string, number>();

  /** Call it once for every game that is over. The best comes first. */
  count(m: Match, who: readonly Device[], names: Names): readonly Result[] {
    const winners = winnersOf(m);
    return m.sides
      .map((side, p): Result => {
        const monty = side.kind === 'monty';
        const key = monty ? 'monty' : `${who[p]}/${names[p] ?? ''}`;
        const wins = (this.won.get(key) ?? 0) + Number(winners.includes(p));
        this.won.set(key, wins);
        const { popped, triangle, line, hexagon, sent, chain } = side.table.tally;
        return { name: nameOf(m, p, names), player: monty ? null : p, place: side.place ?? 1, wins, popped, shapes: triangle + line + hexagon, sent, chain };
      })
      .sort((a, b) => a.place - b.place);
  }
}

export interface Column {
  readonly of: 'wins' | 'popped' | 'shapes' | 'sent' | 'chain';
  readonly name: string;
  readonly about: string;
}
/** What there is to tell. Alone nobody wins, and the lobby counts that over all its games. */
export const columnsFor = (results: readonly Result[], inLobby: boolean): readonly Column[] =>
  ([
    { of: 'wins', name: 'Wins', about: 'Games won since this page was opened' },
    { of: 'popped', name: 'Popped', about: 'Balls popped in this game' },
    { of: 'shapes', name: 'Shapes', about: 'Triangles, lines and hexagons in this game' },
    { of: 'sent', name: 'Eights', about: 'Eight-balls sent or turned back in this game' },
    { of: 'chain', name: 'Chain', about: 'Most pops in a row in this game' },
  ] as const).filter(({ of }) => of !== 'wins' || (!inLobby && results.length > 1));
