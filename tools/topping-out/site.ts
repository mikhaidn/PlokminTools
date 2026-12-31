/** Where people fight: something solid hanging from a crane, and what there is above it. Every stage is wider for more people. */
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
  /** How far it goes above and below `y`. Below zero it starts downwards. */
  rise?: number;
}

export interface Site {
  stage: StageId;
  /** The slab comes first. */
  floors: readonly Floor[];
  /** Past these, you're out. */
  edge: { side: number; top: number; bottom: number };
  /** Where there are more walls than the sides of the slab: which side of one the fighter is close to. 1 is its right. */
  wall?: 1 | -1 | 0;
}

export const SLAB = 0;
/** The slab is this thick, so nobody comes up through it or in from the side. */
export const DEPTH = 13;

const slab = (half: number): Floor => ({ x: 0, half, y: 0, thin: false });
const plank = (x: number, y: number, half: number): Floor => ({ x, half, y, thin: true });
const beam = (y: number, half: number, sway: number): Floor => ({ x: 0, half, y, thin: true, sway });
/** `first` is 1 for one that starts upwards, and -1 for one that starts downwards. */
const lift = (x: number, half: number, first: 1 | -1): Floor => ({ x, half, y: 38, thin: true, rise: 25 * first });

const site = (stage: StageId, top: number, ...floors: Floor[]): Site => ({ stage, floors, edge: { side: floors[0]!.half + 137, top, bottom: -100 } });

export type StageId = 'slab' | 'span' | 'lifts';
export interface Stage {
  name: string;
  about: string;
  /** For two, for three or four, and for a crowd. */
  sites: readonly [Site, Site, Site];
}
export const STAGES: Record<StageId, Stage> = {
  slab: {
    name: 'Slab', about: 'Planks to jump to, and a beam that slides',
    sites: [
      site('slab', 178, slab(68), plank(-39, 26, 15), plank(39, 26, 15), beam(52, 14, 30)),
      site('slab', 182, slab(92), plank(-56, 26, 18), plank(56, 26, 18), beam(52, 17, 38)),
      site('slab', 204, slab(124), plank(-86, 26, 18), plank(0, 26, 18), plank(86, 26, 18), plank(-43, 50, 16), plank(43, 50, 16), beam(76, 16, 56)),
    ],
  },
  span: {
    name: 'Span', about: 'Flat and bare, with nothing to hide under',
    sites: [site('span', 178, slab(80)), site('span', 182, slab(106)), site('span', 192, slab(140))],
  },
  lifts: {
    name: 'Lifts', about: 'Platforms that go up and down',
    sites: [
      site('lifts', 184, slab(58), lift(-34, 14, 1), lift(34, 14, -1)),
      site('lifts', 190, slab(84), lift(-58, 15, 1), lift(0, 15, -1), lift(58, 15, 1)),
      site('lifts', 204, slab(116), lift(-90, 16, 1), lift(-30, 16, -1), lift(30, 16, 1), lift(90, 16, -1)),
    ],
  },
};
export const STAGE_IDS = Object.keys(STAGES) as StageId[];
export const siteFor = (people: number, stage: StageId = 'slab'): Site => STAGES[stage].sites[people > 4 ? 2 : people > 2 ? 1 : 0];

const SWAY_TICKS = 960;
const RISE_TICKS = 640;

export function centreOf({ floors }: Site, floor: number, tick: number): number {
  const { x, sway } = floors[floor]!;
  return sway ? x + sway * Math.sin((2 * Math.PI * tick) / SWAY_TICKS) : x;
}
export function heightOf({ floors }: Site, floor: number, tick: number): number {
  const { y, rise } = floors[floor]!;
  return rise ? y + rise * Math.sin((2 * Math.PI * tick) / RISE_TICKS) : y;
}
/** As high as any floor gets. */
export const topOf = ({ floors }: Site): number => Math.max(...floors.map((f) => f.y + Math.abs(f.rise ?? 0)));

/** Whether `x` is over this floor. */
export const over = (site: Site, floor: number, x: number, tick: number): boolean => Math.abs(x - centreOf(site, floor, tick)) <= site.floors[floor]!.half;

/** Where the hook lets people down to: above everything. */
export const dropOf = (site: Site): number => Math.max(52, topOf(site)) + 22;

/** Where each of `count` people starts, from left to right. */
export function placeOf(player: number, count: number, { floors }: Site): number {
  if (count <= 2) return player ? 24 : -24;
  const far = floors[SLAB]!.half - 18;
  return -far + (2 * far * player) / (count - 1);
}
