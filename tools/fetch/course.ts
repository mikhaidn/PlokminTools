/**
 * Nine holes in a birch wood by a lake, in metres: the tee at 0, 0, `z` straight ahead and `x` to
 * the right. Pure.
 */
import { random } from '../../src/motion/random.ts';

export interface Spot {
  x: number;
  z: number;
}
/** Birches have a bare trunk and leaves high up. Pines have branches down to the ground. */
export type Kind = 'birch' | 'pine';
export interface Tree extends Spot {
  kind: Kind;
  /** Of the trunk. */
  r: number;
  high: number;
  /** Where the branches begin, and how far they reach. */
  crown: number;
  wide: number;
}
/** An oval pond. */
export interface Pond extends Spot {
  rx: number;
  rz: number;
}
export interface Hole {
  name: string;
  par: number;
  /** The way from the tee to the basket, with its corners. */
  line: readonly Spot[];
  trees: readonly Tree[];
  ponds: readonly Pond[];
}

export const BASKET = {
  /** The tray, the chains above it, and the band around the top. */
  tray: 0.62, chains: 0.8, band: 1.42, top: 1.58, r: 0.34,
};
/** Half as wide as the grass is mown. */
export const FAIRWAY = 6;
/** A disc that ends up further away than this is carried back to here. */
export const EDGE = 24;

export const basketOf = (h: Hole): Spot => h.line.at(-1)!;
export const apart = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.z - b.z);
/** Radians to the right of straight ahead. */
export const bearing = (from: Spot, to: Spot): number => Math.atan2(to.x - from.x, to.z - from.z);
export const lengthOf = (h: Hole): number => h.line.slice(1).reduce((sum, p, i) => sum + apart(h.line[i]!, p), 0);
export const inWater = (h: Hole, { x, z }: Spot, margin = 0): boolean => h.ponds.some((p) => ((x - p.x) / (p.rx + margin)) ** 2 + ((z - p.z) / (p.rz + margin)) ** 2 < 1);

/** The nearest place on the way from the tee to the basket. */
export function onLine(line: readonly Spot[], p: Spot): Spot {
  let best = line[0]!;
  line.slice(1).forEach((b, i) => {
    const a = line[i]!;
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const part = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
    const at = { x: a.x + part * dx, z: a.z + part * dz };
    if (apart(at, p) < apart(best, p)) best = at;
  });
  return best;
}

/** What somebody standing here throws at: the basket, or the corner before it. */
export function targetFrom(h: Hole, from: Spot): Spot {
  const basket = basketOf(h);
  // A corner that is no longer closer to the basket than they are is behind them.
  return h.line.slice(1, -1).find((corner) => apart(corner, basket) < apart(from, basket) - 8) ?? basket;
}

const birch = (x: number, z: number, size = 1): Tree => ({ kind: 'birch', x, z, r: 0.2 * size, high: 11 * size, crown: 4.6 * size, wide: 2.5 * size });
const pine = (x: number, z: number, size = 1): Tree => ({ kind: 'pine', x, z, r: 0.26 * size, high: 10 * size, crown: 0.7, wide: 2.1 * size });

/** The wood on both sides, the same every time. */
function wood(seed: number, line: readonly Spot[], ponds: readonly Pond[], pines: number, clear = 10): Tree[] {
  let state = seed;
  const roll = (lo: number, hi: number) => {
    const { value, next } = random(state);
    state = next;
    return lo + (hi - lo) * value;
  };
  const xs = line.map((p) => p.x);
  const trees: Tree[] = [];
  const far = line.at(-1)!.z + 38;
  for (let i = 0; i < 420 && trees.length < 95; i++) {
    const [x, z, size, kind] = [roll(Math.min(...xs) - 42, Math.max(...xs) + 42), roll(-6, far), roll(0.8, 1.25), roll(0, 1)];
    const near = apart(onLine(line, { x, z }), { x, z });
    if (near < clear || trees.some((t) => apart(t, { x, z }) < 3.6) || inWater({ line, trees, ponds, name: '', par: 0 }, { x, z }, 1.5)) continue;
    trees.push(kind < pines ? pine(x, z, size) : birch(x, z, size));
  }
  return trees;
}

interface Plan {
  name: string;
  par: number;
  line: readonly (readonly [number, number])[];
  trees?: readonly Tree[];
  ponds?: readonly Pond[];
  pines?: number;
  clear?: number;
  /** No trees behind the basket either, so far to each side. */
  open?: number;
}
const build = ({ name, par, line: way, trees = [], ponds = [], pines = 0.25, clear, open = 0 }: Plan, n: number): Hole => {
  const line = [{ x: 0, z: 0 }, ...way.map(([x, z]) => ({ x, z }))];
  return { name, par, line, ponds, trees: [...trees, ...wood(77 + 13 * n, line, ponds, pines, clear).filter((t) => Math.abs(t.x) > open)] };
};

const PLANS: readonly Plan[] = [
  { name: 'Good Morning', par: 3, line: [[2, 42]] },
  { name: 'Ducks', par: 3, line: [[-4, 54]], ponds: [{ x: -3, z: 29, rx: 15, rz: 9.5 }] },
  { name: 'The Gate', par: 3, line: [[0, 58]], trees: [pine(-4.6, 30, 1.2), pine(4.6, 30, 1.2), pine(-8.4, 31), pine(8.4, 31)], pines: 0.5 },
  { name: 'Around the Corner', par: 4, line: [[0, 56], [40, 84]], trees: [pine(13, 40, 1.15), pine(16, 47, 1.2), pine(18, 34), pine(22, 42)], pines: 0.7 },
  { name: 'The Island', par: 3, line: [[3, 47]], ponds: [{ x: 3, z: 32, rx: 20, rz: 7.5 }, { x: -14, z: 48, rx: 8, rz: 13 }, { x: 20, z: 48, rx: 8, rz: 13 }], pines: 0.1, clear: 12 },
  { name: 'Birches', par: 3, line: [[-2, 64]], trees: [birch(-2.6, 18), birch(3.4, 24, 1.1), birch(-4, 34, 1.2), birch(2.6, 40), birch(-1.6, 49, 0.9), birch(5.5, 53)], pines: 0 },
  { name: 'Long Lake', par: 4, line: [[8, 62], [2, 112]], ponds: [{ x: -19, z: 62, rx: 17, rz: 40 }], pines: 0.2, clear: 11 },
  { name: 'Zigzag', par: 4, line: [[-9, 34], [9, 66], [0, 92]], trees: [pine(1, 40, 1.1), pine(4.5, 38), pine(-3, 71, 1.1), pine(-6.5, 69)], pines: 0.8, clear: 8.5 },
  { name: 'Home for Breakfast', par: 3, line: [[4, 72]], trees: [birch(-2, 30, 1.2), birch(8, 46, 1.2)], ponds: [{ x: 16, z: 62, rx: 9, rz: 8 }], pines: 0.3 },
];
export const COURSE: readonly Hole[] = PLANS.map(build);
/** To practise on: straight ahead, with nothing in the way. */
export const MEADOW: Hole = build({ name: 'Practice', par: 3, line: [[0, 34]], pines: 0.2, open: 19 }, COURSE.length);
