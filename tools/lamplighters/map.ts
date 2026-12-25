/** The town: its spaces and which way the streets go. Units of a 1600 × 900 picture. Pure. */

export type Kind =
  /** Can be lit, by whoever gets there with enough matches. */
  | 'lamp'
  /** Somebody left matches here. */
  | 'matches'
  /** The wind takes some of yours. */
  | 'gust'
  /** Whoever stops here challenges somebody. */
  | 'duel'
  /** Nobody knows what is behind it. */
  | 'door';

export interface Space {
  x: number;
  y: number;
  kind: Kind;
  /** Where the street goes on. Two at a corner. */
  next: readonly number[];
}

/** The street around the town, clockwise from the top left, and then the lanes that cut through it. */
const PLACES: readonly (readonly [x: number, y: number, kind: Kind])[] = [
  [250, 196, 'matches'], [390, 162, 'lamp'], [530, 172, 'door'], [660, 210, 'matches'], [795, 184, 'gust'],
  [925, 162, 'lamp'], [1062, 178, 'matches'], [1198, 158, 'door'], [1332, 188, 'lamp'], [1438, 272, 'matches'],
  [1476, 384, 'duel'], [1420, 500, 'lamp'], [1310, 584, 'gust'], [1186, 634, 'matches'], [1056, 672, 'lamp'],
  [922, 700, 'matches'], [790, 682, 'gust'], [660, 708, 'lamp'], [530, 690, 'duel'], [400, 712, 'matches'],
  [270, 676, 'lamp'], [164, 596, 'door'], [124, 478, 'gust'], [176, 362, 'lamp'], [158, 260, 'matches'],
  // From the top, down through the old town and back to its western wall.
  [646, 324, 'duel'], [566, 424, 'matches'], [440, 470, 'lamp'], [312, 430, 'door'],
  // From the harbour, up past the market.
  [1160, 510, 'door'], [1062, 416, 'lamp'], [1086, 292, 'matches'],
  // Over the middle bridge.
  [694, 446, 'door'], [822, 428, 'lamp'], [944, 408, 'duel'],
];
const STREETS: readonly (readonly number[])[] = [
  [...Array(25).keys(), 0],
  [3, 25, 26, 27, 28, 23],
  [13, 29, 30, 31, 6],
  [26, 32, 33, 34, 30],
];

/** How many spaces the street around the town has. The first ones are on it. */
export const ROUND = 25;

export const TOWN: readonly Space[] = PLACES.map(([x, y, kind], i) => ({
  x,
  y,
  kind,
  next: [...new Set(STREETS.flatMap((street) => street.flatMap((at, k) => (at === i && k + 1 < street.length ? [street[k + 1]!] : []))))],
}));

export const LAMPS: readonly number[] = TOWN.flatMap((s, i) => (s.kind === 'lamp' ? [i] : []));

/** Every stretch of street, once. */
export const STRETCHES: readonly (readonly [number, number])[] = TOWN.flatMap((s, i) => s.next.map((n) => [i, n] as const));

/** Every way to go this many spaces from here. */
export function waysFrom(place: number, steps: number): number[][] {
  if (!steps) return [[]];
  return TOWN[place]!.next.flatMap((next) => waysFrom(next, steps - 1).map((rest) => [next, ...rest]));
}

/** Everybody sets out from another corner, as far apart as they can. */
export const doorstep = (seat: number, players: number): number => Math.round((seat * ROUND) / Math.max(1, players)) % ROUND;
