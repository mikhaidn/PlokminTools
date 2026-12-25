/** The fish in the lake: which there are, how heavy they get and how hard they fight. Pure. */

export const KINDS = ['perch', 'trout', 'pike', 'catfish', 'sturgeon'] as const;
export type Kind = (typeof KINDS)[number];

export interface Species {
  name: string;
  /** Lightest and heaviest, in tenths of a kilo, so that sums stay exact. */
  weight: readonly [number, number];
  /** Share of the fish that are this one. */
  common: number;
  /** How far out it keeps, in metres from the pier. */
  far: readonly [number, number];
  /** Metres from nose to tail at its lightest and heaviest, larger than life so that it can be seen. */
  length: readonly [number, number];
  /** 0 to 1. */
  fight: number;
}

export const SPECIES: Record<Kind, Species> = {
  perch: { name: 'Perch', weight: [3, 9], common: 0.4, far: [4, 15], length: [0.7, 1], fight: 0.15 },
  trout: { name: 'Trout', weight: [12, 28], common: 0.33, far: [6, 21], length: [1.1, 1.5], fight: 0.4 },
  pike: { name: 'Pike', weight: [32, 60], common: 0.18, far: [11, 25], length: [1.8, 2.3], fight: 0.7 },
  catfish: { name: 'Catfish', weight: [65, 105], common: 0.09, far: [16, 26], length: [2.3, 2.9], fight: 0.85 },
  /** There is only ever one of these, late in the game. */
  sturgeon: { name: 'Sturgeon', weight: [150, 220], common: 0, far: [17, 23], length: [3.8, 4.4], fight: 1 },
};

export function kindFor(roll: number): Kind {
  let left = roll;
  for (const kind of KINDS) {
    left -= SPECIES[kind].common;
    if (left < 0) return kind;
  }
  return 'perch';
}

const between = ([lo, hi]: readonly [number, number], part: number) => lo + (hi - lo) * part;
export const weightFor = (kind: Kind, roll: number): number => Math.round(between(SPECIES[kind].weight, roll));

export function lengthOf(kind: Kind, weight: number): number {
  const [lo, hi] = SPECIES[kind].weight;
  return between(SPECIES[kind].length, (weight - lo) / (hi - lo));
}

export const kilos = (weight: number): string => `${(weight / 10).toFixed(1)} kg`;
