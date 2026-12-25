/** What each player is called: the name their phone gave, or their number. */
import type { Seat } from './seats.ts';

const names: (string | null)[] = [];

export function setName(seat: Seat, name: string | null): void {
  names[seat] = name;
}

export const playerName = (seat: Seat): string => names[seat] ?? `Player ${seat + 1}`;
