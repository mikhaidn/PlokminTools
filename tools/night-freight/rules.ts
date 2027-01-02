/** Sizes, the ladder of gifts and the three timetables. Pure. */

/** The picture, in units. Everything is in these, and the y axis points down. */
export const W = 480;
export const H = 270;
export const TICKS = 60;
export const MS_PER_TICK = 1000 / TICKS;
/** Engines in one run. */
export const MOST_ENGINES = 4;

export type CarKind = 'lantern' | 'rocket' | 'beam';
export type Gift = 'coal' | CarKind | 'whistle';
/** What is in the parcels: open one for the first of these, or wait until you hold enough for the last. */
export const LADDER: readonly Gift[] = ['coal', 'lantern', 'rocket', 'beam', 'whistle'];
export const MOST_PARCELS = LADDER.length;
export const MOST_CARS = 4;
export const MOST_COAL = 4;
export const giftFor = (parcels: number): Gift | null => LADDER[Math.min(parcels, MOST_PARCELS) - 1] ?? null;

export const LEVEL_IDS = ['milk', 'mail', 'redeye'] as const;
export type LevelId = (typeof LEVEL_IDS)[number];
export interface Level {
  name: string;
  about: string;
  /** Engines in reserve. */
  spare: number;
  /** How fast what they fire flies, and how long they wait between shots. */
  speed: number;
  wait: number;
  /** How much everything takes. */
  tough: number;
  /** Walls only push. */
  soft: boolean;
  /** Cars coupled on at the start. */
  cars: readonly CarKind[];
}
export const LEVELS: Readonly<Record<LevelId, Level>> = {
  milk: { name: 'Milk run', about: 'Slow fire, and walls only bump you', spare: 5, speed: 0.72, wait: 1.6, tough: 0.75, soft: true, cars: ['lantern'] },
  mail: { name: 'Night mail', about: 'As it was meant to be', spare: 3, speed: 1, wait: 1, tough: 1, soft: false, cars: [] },
  redeye: { name: 'Red-eye', about: 'More of them, and they mean it', spare: 2, speed: 1.3, wait: 0.7, tough: 1.25, soft: false, cars: [] },
};
export const isLevel = (v: unknown): v is LevelId => LEVEL_IDS.includes(v as LevelId);

/** What counts of an engine, which is much less than what is drawn. */
export const CORE = 3.6;
/** It may go this far in one tick, and the rest of a fast swipe in the next. */
export const STRIDE = 13;
/** A stick pushed all the way goes this far in a tick. */
export const STICK_SPEED = 3.7;
/** Couplings between cars. */
export const LINK = 17;
export const FIRST_LINK = 23;
/** A parcel that is delivered instead of opened. */
export const DELIVERED = 1000;

export const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
