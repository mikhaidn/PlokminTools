/** The building site: a slab hanging from a crane, two planks, and a beam that slides from side to side. */
export interface Floor {
  /** Half its width. */
  half: number;
  y: number;
  /** Can be jumped up through, and dropped down through. */
  thin: boolean;
}

export const SLAB = 0;
export const BEAM = 3;
export const FLOORS: readonly Floor[] = [
  { half: 68, y: 0, thin: false },
  { half: 15, y: 26, thin: true },
  { half: 15, y: 26, thin: true },
  { half: 14, y: 52, thin: true },
];
const CENTRES = [0, -39, 39, 0];

/** The slab is this thick, so nobody comes up through it or in from the side. */
export const DEPTH = 13;
/** Past these, you're out. */
export const EDGE = { side: 205, top: 178, bottom: -100 };

const BEAM_REACH = 30;
const BEAM_TICKS = 960;

export const centreOf = (floor: number, tick: number): number => (floor === BEAM ? BEAM_REACH * Math.sin((2 * Math.PI * tick) / BEAM_TICKS) : CENTRES[floor]!);

/** Whether `x` is over this floor. */
export const over = (floor: number, x: number, tick: number): boolean => Math.abs(x - centreOf(floor, tick)) <= FLOORS[floor]!.half;
