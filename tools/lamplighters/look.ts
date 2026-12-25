/** Small pictures that both pages use. */
import type { Seat } from '../../src/motion/seats.ts';

export const player = (seat: Seat): string => `var(--player-${seat + 1})`;

const PIPS: Record<number, readonly (readonly [number, number])[]> = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
};
export const dieFace = (n: number): string =>
  `<svg class="die" viewBox="-32 -32 64 64" aria-hidden="true"><rect x="-27" y="-27" width="54" height="54" rx="13" fill="#fff0cf" stroke="#121826" stroke-width="5"/><g fill="#121826">${(PIPS[n] ?? []).map(([x, y]) => `<circle cx="${x * 14}" cy="${y * 14}" r="5.500"/>`).join('')}</g></svg>`;
