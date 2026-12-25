import type { StageId } from './site.ts';

/** What every part of the fight agrees on. One tick is one frame, 60 a second; one unit is about a tenth of a fighter's reach. */
export const TICKS_PER_SECOND = 60;
export const MS_PER_TICK = 1000 / TICKS_PER_SECOND;
/** How many each of them has, unless the fight is to be a short one. */
export const STOCKS = 3;

/** As many as can fight at once. */
export const MOST = 8;
/** Counts from 0. */
export type Player = number;
/** The Sandbag takes whatever is coming and does nothing back. `nobody` is an empty place, for target test. */
export type Kind = 'rigger' | 'sandbag' | 'nobody';

/** `slide` is a jump straight into an air dodge along the ground, and nothing in the air, `cx` and `cy` say which way. Only a thumb swiping diagonally down has it. */
export const BUTTONS = ['hit', 'special', 'heavy', 'jump', 'shield', 'grab', 'slide'] as const;
export type Button = (typeof BUTTONS)[number];
export const bit = (b: Button): number => 1 << BUTTONS.indexOf(b);
export const ALL_BUTTONS = (1 << BUTTONS.length) - 1;

/** Everything a controller says: a stick, a second stick that aims whatever is pressed, and which buttons are down. Up is positive. */
export interface Pad {
  x: number;
  y: number;
  cx: number;
  cy: number;
  b: number;
}
export const REST: Pad = { x: 0, y: 0, cx: 0, cy: 0, b: 0 };
export const samePad = (a: Pad, b: Pad): boolean => a.x === b.x && a.y === b.y && a.cx === b.cx && a.cy === b.cy && a.b === b.b;

export type Input =
  | { k: 'start'; kinds: readonly Kind[]; stage?: StageId; stocks?: number }
  /** Between fights: goes and stands somewhere else. */
  | { k: 'stage'; stage: StageId }
  | { k: 'stop' }
  /** Puts the Sandbag back in the middle, unhurt. In target test, starts the run again. */
  | { k: 'reset' }
  /** What a controller looks like from now on. Thumbs on glass say it in parts, a `hand` each, which add up. */
  | { k: 'pad'; player: Player; pad: Pad; hand?: 0 | 1 | 2 };

export type EventKind = 'ready' | 'go' | 'jump' | 'land' | 'swing' | 'hit' | 'guard' | 'break' | 'clean' | 'shot' | 'weld' | 'grab' | 'throw' | 'ledge' | 'tech' | 'out' | 'over' | 'target';

export interface FightEvent {
  /** The same event keeps its id when history is replayed, so it is heard once. */
  id: string;
  tick: number;
  kind: EventKind;
  player: Player;
  /** Who a hit landed on. */
  whom?: Player;
  x: number;
  y: number;
  /** How strong, 0 to 1. */
  power: number;
  /** Which way it goes, in radians. */
  angle: number;
}

export const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
export const mix = (a: number, b: number, k: number): number => a + (b - a) * k;
/** `v` moved towards `to` by no more than `by`. */
export const ease = (v: number, to: number, by: number): number => (v < to ? Math.min(to, v + by) : Math.max(to, v - by));
