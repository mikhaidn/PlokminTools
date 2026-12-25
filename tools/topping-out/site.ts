/** The building site: a slab hanging from a crane, planks above it, and a beam that slides from side to side. It is wider for more people. */
export interface Floor {
  /** Where its middle is. */
  x: number;
  /** Half its width. */
  half: number;
  y: number;
  /** Can be jumped up through, and dropped down through. */
  thin: boolean;
  /** How far it slides to either side of `x`. */
  sway?: number;
}

export interface Site {
  /** The slab comes first. */
  floors: readonly Floor[];
  /** Past these, you're out. */
  edge: { side: number; top: number; bottom: number };
}

export const SLAB = 0;
/** The slab is this thick, so nobody comes up through it or in from the side. */
export const DEPTH = 13;

const slab = (half: number): Floor => ({ x: 0, half, y: 0, thin: false });
const plank = (x: number, y: number, half: number): Floor => ({ x, half, y, thin: true });
const beam = (y: number, half: number, sway: number): Floor => ({ x: 0, half, y, thin: true, sway });

/** For two, for three or four, and for a crowd. */
export const SITES: readonly [Site, Site, Site] = [
  { floors: [slab(68), plank(-39, 26, 15), plank(39, 26, 15), beam(52, 14, 30)], edge: { side: 205, top: 178, bottom: -100 } },
  { floors: [slab(92), plank(-56, 26, 18), plank(56, 26, 18), beam(52, 17, 38)], edge: { side: 229, top: 182, bottom: -100 } },
  { floors: [slab(124), plank(-86, 26, 18), plank(0, 26, 18), plank(86, 26, 18), plank(-43, 50, 16), plank(43, 50, 16), beam(76, 16, 56)], edge: { side: 261, top: 204, bottom: -100 } },
];
export const siteFor = (people: number): Site => SITES[people > 4 ? 2 : people > 2 ? 1 : 0];

const SWAY_TICKS = 960;

export function centreOf({ floors }: Site, floor: number, tick: number): number {
  const { x, sway } = floors[floor]!;
  return sway ? x + sway * Math.sin((2 * Math.PI * tick) / SWAY_TICKS) : x;
}

/** Whether `x` is over this floor. */
export const over = (site: Site, floor: number, x: number, tick: number): boolean => Math.abs(x - centreOf(site, floor, tick)) <= site.floors[floor]!.half;

/** Where the hook lets people down to: above everything. */
export const dropOf = ({ floors }: Site): number => Math.max(...floors.map((f) => f.y)) + 22;

/** Where each of `count` people starts, from left to right. */
export function placeOf(player: number, count: number): number {
  if (count <= 2) return player ? 24 : -24;
  const far = siteFor(count).floors[SLAB]!.half - 18;
  return -far + (2 * far * player) / (count - 1);
}
