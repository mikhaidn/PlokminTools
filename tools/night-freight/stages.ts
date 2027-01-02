/** The line: four stretches of sky, what stands in the way on each, and who comes along. Pure. */
import { H } from './rules.ts';
import type { BossKind } from './bosses.ts';
import type { FoeKind } from './foes.ts';

export type StageId = 'yard' | 'orchard' | 'tide' | 'line';
/** Where it is along the stage, then how far the ground comes up and the ceiling comes down. Straight in between. */
export type Ground = readonly [at: number, floor: number, ceiling: number];
export interface Spawn {
  /** It comes into the picture when the stage has got this far. */
  at: number;
  kind: FoeKind;
  /** For whatever flies. What stands on something finds its own height. */
  y: number;
  /** Hangs from the ceiling. */
  up?: boolean;
  /** All of the same number gone, and the last one leaves a parcel. */
  group?: number;
  /** Where in its movement it starts. */
  turn?: number;
  /** Some nights it is the other way up. Everybody in a group agrees. */
  flip?: number;
  /** Not on the Milk run. */
  extra?: boolean;
}
export interface Stage {
  id: StageId;
  name: string;
  note: string;
  /** Units a tick. */
  pace: number;
  length: number;
  ground: readonly Ground[];
  spawns: readonly Spawn[];
  boss: BossKind;
  /** The ground is water, and it comes and goes this far. */
  tide?: { height: number; period: number };
}

let groups = 0;
/** One after the other, so that whoever gets all of them gets a parcel. */
function row(at: number, kind: FoeKind, n: number, y: number, { gap = 24, step = 0, extra = false, fixed = false } = {}): Spawn[] {
  const group = ++groups;
  return Array.from({ length: n }, (_, i) => ({ at: at + i * gap, kind, y: y + i * step, group, turn: 0, extra, ...(fixed ? {} : { flip: group }) }));
}
const one = (at: number, kind: FoeKind, y = 0, more: Partial<Spawn> = {}): Spawn => ({ at, kind, y, ...more });
/** Crates piled from the ground or hanging from above. */
const pile = (at: number, ys: readonly number[]): Spawn[] => ys.map((y) => one(at, 'crate', y));
const posts = (ats: readonly number[], up = false, extra = false): Spawn[] => ats.map((at) => one(at, 'signal', 0, { up, extra }));
const sorted = (...all: readonly (Spawn | Spawn[])[]): Spawn[] => all.flat().sort((a, b) => a.at - b.at);

const yard: Stage = {
  id: 'yard', name: 'Lantern Yard', note: 'Drag anywhere. She shoots by herself.', pace: 1, length: 3500, boss: 'clock',
  ground: [[0, 12, 0], [700, 12, 0], [800, 34, 0], [1150, 34, 0], [1250, 14, 0], [1500, 14, 26], [1900, 14, 26], [2000, 44, 26], [2300, 44, 14], [2400, 16, 40], [2750, 16, 40], [2850, 30, 20], [3200, 30, 0], [3400, 10, 0]],
  spawns: sorted(
    row(60, 'moth', 5, 90), one(260, 'porter', 130), row(380, 'moth', 5, 180), one(560, 'lamp', 80), one(600, 'lamp', 170),
    posts([820, 980]), row(860, 'moth', 6, 70), one(1060, 'porter', 110), one(1180, 'lamp', 120, { extra: true }),
    row(1260, 'kite', 4, 40, { gap: 34 }), pile(1480, [205, 227, 249]), pile(1560, [40, 62]), one(1620, 'porter', 140),
    posts([1700, 1840], true), row(1720, 'moth', 6, 190), pile(1960, [95, 117, 139]), one(1960, 'lamp', 190, { extra: true }),
    posts([2060, 2200]), row(2100, 'bat', 4, 90, { gap: 30 }), one(2320, 'porter', 130), posts([2450, 2620], true), posts([2540], false, true),
    row(2500, 'kite', 5, 70, { gap: 30 }), pile(2740, [60, 82, 190, 212, 234]), row(2860, 'moth', 7, 130, { gap: 20 }), one(3000, 'lamp', 90), one(3040, 'lamp', 180), one(3120, 'porter', 130),
    row(3160, 'bat', 4, 170, { gap: 26 }),
  ),
};

const orchard: Stage = {
  id: 'orchard', name: 'The High Orchard', note: 'Burrs burst. Stand back, or be quick.', pace: 1.05, length: 3900, boss: 'moth',
  ground: [[0, 14, 14], [400, 40, 14], [650, 20, 46], [900, 20, 46], [1100, 66, 20], [1350, 66, 20], [1550, 24, 74], [1850, 24, 74], [2000, 50, 50], [2450, 50, 50], [2600, 20, 22], [2900, 84, 22], [3050, 84, 30], [3250, 22, 84], [3450, 22, 84], [3650, 16, 10], [3800, 10, 0]],
  spawns: sorted(
    row(60, 'bat', 4, 80, { gap: 28 }), one(220, 'burr', 150), one(320, 'porter', 100), row(400, 'moth', 6, 110), one(540, 'burr', 70), one(560, 'burr', 180, { extra: true }),
    posts([680, 800], true), row(740, 'kite', 5, 200, { gap: 28, step: -6 }), one(960, 'porter', 150), posts([1120, 1240, 1330]), one(1160, 'burr', 90), row(1260, 'bat', 5, 70, { gap: 24 }),
    one(1440, 'lamp', 150), one(1500, 'lamp', 110, { extra: true }), posts([1580, 1720, 1840], true), one(1640, 'burr', 160), one(1700, 'porter', 190), row(1780, 'moth', 7, 180, { gap: 20 }),
    pile(1990, [70, 92, 114]), one(2080, 'burr', 180), one(2160, 'burr', 100), posts([2140, 2300]), posts([2220, 2380], true), one(2340, 'porter', 135), row(2440, 'kite', 5, 90, { gap: 26 }),
    one(2620, 'lamp', 80), one(2660, 'lamp', 190), row(2700, 'bat', 5, 120, { gap: 22 }), posts([2920, 3040]), one(2960, 'burr', 100), one(3060, 'porter', 110), one(3120, 'burr', 140, { extra: true }),
    posts([3270, 3400], true), row(3290, 'moth', 7, 200, { gap: 20 }), one(3440, 'burr', 150), one(3560, 'porter', 130), row(3600, 'kite', 6, 60, { gap: 22 }),
  ),
};

const tide: Stage = {
  id: 'tide', name: 'Tidewater', note: 'The water comes up as far as it went last time.', pace: 1.05, length: 3900, boss: 'glim', tide: { height: 46, period: 600 },
  ground: [[0, 20, 0], [500, 24, 0], [700, 24, 50], [1000, 24, 50], [1200, 24, 8], [1500, 30, 70], [1700, 30, 70], [1900, 20, 20], [2300, 34, 84], [2600, 34, 84], [2800, 20, 10], [3200, 36, 60], [3500, 36, 60], [3700, 16, 0], [3900, 10, 0]],
  spawns: sorted(
    row(60, 'kite', 5, 70, { gap: 26 }), one(240, 'puffer', 130), one(300, 'porter', 80), one(460, 'puffer', 90), row(520, 'moth', 7, 120, { gap: 20 }),
    posts([720, 860, 980], true), one(780, 'puffer', 170), one(900, 'porter', 150), row(1020, 'bat', 5, 90, { gap: 24 }), one(1220, 'puffer', 80), one(1240, 'puffer', 160), one(1320, 'lamp', 110),
    posts([1510, 1610, 1700], true), one(1560, 'porter', 150), row(1620, 'kite', 5, 140, { gap: 26, fixed: true }), pile(1860, [40, 62, 84, 150, 172]), one(1960, 'puffer', 120), row(2020, 'moth', 8, 100, { gap: 18 }),
    one(2200, 'porter', 120), posts([2320, 2440, 2560], true), one(2380, 'puffer', 150), one(2500, 'puffer', 170, { extra: true }), row(2460, 'bat', 5, 130, { gap: 22, fixed: true }),
    one(2720, 'lamp', 60), one(2760, 'lamp', 120), one(2800, 'lamp', 180, { extra: true }), one(2860, 'porter', 100), row(2920, 'kite', 6, 50, { gap: 24 }), one(3080, 'puffer', 90), one(3110, 'puffer', 150),
    posts([3220, 3340, 3460], true), row(3260, 'moth', 8, 150, { gap: 18, fixed: true }), one(3420, 'porter', 130), one(3560, 'puffer', 110), row(3600, 'bat', 6, 80, { gap: 20 }),
  ),
};

const line: Stage = {
  id: 'line', name: 'The Main Line', note: 'You are sharing it with the 3:15.', pace: 1.5, length: 5200, boss: 'express',
  ground: [[0, 20, 20], [500, 40, 40], [1100, 40, 40], [1300, 70, 20], [1600, 70, 20], [1800, 20, 70], [2100, 20, 70], [2300, 56, 56], [2900, 56, 56], [3100, 24, 24], [3500, 90, 24], [3700, 90, 40], [3950, 30, 96], [4200, 30, 96], [4450, 50, 50], [4900, 50, 50], [5050, 12, 0], [5200, 10, 0]],
  spawns: sorted(
    row(80, 'bat', 5, 90, { gap: 30 }), one(300, 'porter', 135), posts([540, 700, 860]), posts([620, 780, 940], true), row(700, 'moth', 6, 135, { gap: 26 }), one(1000, 'porter', 130),
    one(1120, 'crusher', 0, { turn: 0 }), one(1240, 'crusher', 0, { turn: 60 }), row(1340, 'kite', 6, 50, { gap: 30 }), posts([1380, 1500]), one(1560, 'burr', 100), one(1660, 'porter', 130),
    one(1780, 'crusher', 0, { turn: 30 }), posts([1860, 1960, 2060], true), row(1880, 'bat', 6, 180, { gap: 26, fixed: true }), one(2140, 'lamp', 150), one(2160, 'lamp', 200), one(2240, 'porter', 135),
    one(2360, 'crusher', 0, { turn: 0 }), one(2460, 'crusher', 0, { turn: 50 }), one(2560, 'crusher', 0, { turn: 100 }), one(2680, 'porter', 135), posts([2720, 2840]), posts([2780], true), pile(2880, [80, 102, 124, 146, 168]),
    row(2960, 'moth', 9, 110, { gap: 22 }), one(3140, 'burr', 80), one(3180, 'burr', 180), one(3260, 'burr', 130, { extra: true }), one(3340, 'porter', 120), posts([3520, 3640]), row(3540, 'kite', 6, 60, { gap: 28, fixed: true }),
    one(3780, 'crusher', 0, { turn: 20 }), posts([3980, 4080, 4180], true), one(4060, 'burr', 190), one(4160, 'porter', 180), row(4220, 'bat', 6, 150, { gap: 24 }),
    one(4440, 'crusher', 0, { turn: 0 }), one(4560, 'crusher', 0, { turn: 70 }), one(4680, 'porter', 135), one(4700, 'lamp', 90, { extra: true }), one(4740, 'lamp', 180), row(4800, 'moth', 9, 135, { gap: 20 }), one(5020, 'porter', 120),
  ),
};

export const STAGES: readonly Stage[] = [yard, orchard, tide, line];

/** How far the ground and the ceiling reach into the picture here. */
export function groundAt(stage: Stage, along: number, tick: number): { floor: number; ceiling: number } {
  const { ground } = stage;
  let i = 1;
  while (i < ground.length - 1 && ground[i]![0] < along) i++;
  const [a, b] = [ground[i - 1]!, ground[i]!];
  const part = Math.min(1, Math.max(0, (along - a[0]) / (b[0] - a[0])));
  const floor = a[1] + (b[1] - a[1]) * part;
  return { floor: floor + tideAt(stage, tick), ceiling: a[2] + (b[2] - a[2]) * part };
}
/** Water only ever comes up from where the ground is. */
export const tideAt = ({ tide }: Stage, tick: number): number => (tide ? (tide.height * (1 - Math.cos((2 * Math.PI * tick) / tide.period))) / 2 : 0);
/** The gap between the two, as heights in the picture. */
export function gapAt(stage: Stage, along: number, tick: number): { top: number; bottom: number } {
  const { floor, ceiling } = groundAt(stage, along, tick);
  return { top: ceiling, bottom: H - floor };
}
