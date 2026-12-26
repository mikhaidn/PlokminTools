/** What every part of the play agrees on. One tick is one frame, 60 a second; one unit is about a thirty-sixth of a fencer. */
export const TICKS_PER_SECOND = 60;
export const MS_PER_TICK = 1000 / TICKS_PER_SECOND;

export type Player = 0 | 1;
export const PLAYERS = [0, 1] as const;
export const other = (p: Player): Player => (p === 0 ? 1 : 0);
/** Which way somebody's exit is. */
export const wayOf = (p: Player): 1 | -1 => (p === 0 ? 1 : -1);

/** Where a blade is held. */
export type Guard = 0 | 1 | 2;
export const LOW: Guard = 0;
export const MID: Guard = 1;
export const HIGH: Guard = 2;

/** The understudy steps in when there is only one player. */
export type Kind = 'person' | 'understudy';
export const LEVELS = ['calm', 'keen', 'fierce'] as const;
export type Level = (typeof LEVELS)[number];
/** How many painted sets there are between the two exits. */
export const LENGTHS = [3, 5, 7] as const;
export type Length = (typeof LENGTHS)[number];

export const BUTTONS = ['lunge', 'throw', 'jump', 'duck'] as const;
export type Button = (typeof BUTTONS)[number];
export const bit = (b: Button): number => 1 << BUTTONS.indexOf(b);
export const ALL_BUTTONS = (1 << BUTTONS.length) - 1;

/** Everything a controller says. */
export interface Pad {
  /** Left or right: half of it is a walk, all of it a run. */
  x: number;
  /** Each push up or down moves the blade one height. */
  y: number;
  /** Or the height itself, from a thumb that is where the blade should be. */
  g: Guard | null;
  b: number;
}
export const WALKS = 0.5;
export const REST: Pad = { x: 0, y: 0, g: null, b: 0 };
export const samePad = (a: Pad, b: Pad): boolean => a.x === b.x && a.y === b.y && a.g === b.g && a.b === b.b;

/** Thumbs on glass say what a controller does in parts, which add up. Each part keeps its own order in time. */
export type Hand = 0 | 1 | 2;
export const HANDS: readonly Hand[] = [0, 1, 2];

export type Input =
  | { k: 'start'; kinds: readonly [Kind, Kind]; length: Length; level: Level }
  | { k: 'stop' }
  | { k: 'pad'; player: Player; pad: Pad; hand?: Hand };

export type EventKind =
  | 'ready' | 'go' | 'jump' | 'land' | 'roll' | 'lunge' | 'swish' | 'clash' | 'beat' | 'touch' | 'knock'
  | 'toss' | 'clang' | 'pick' | 'trap' | 'thud' | 'enter' | 'cross' | 'win' | 'bear';

export interface PlayEvent {
  /** The same event keeps its id when history is replayed, so it is heard once. */
  id: string;
  tick: number;
  kind: EventKind;
  player: Player;
  x: number;
  y: number;
  /** How strong, 0 to 1. */
  power: number;
}

export const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** `v` moved towards `to` by no more than `by`. */
export const ease = (v: number, to: number, by: number): number => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));
