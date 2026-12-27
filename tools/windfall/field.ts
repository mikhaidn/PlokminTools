/**
 * The orchard: how big it is, and where each player's washing hangs. Units are arbitrary, with 0, 0
 * in the middle, x right and y up. Everything on a sheet counts x from the sheet's own middle. Pure.
 */
import type { Seat } from '../../src/motion/seats.ts';

export type Shape = 'wide' | 'tall';
export const MOST_PLAYERS = 2;

export interface Field {
  /** Half the width and half the height. */
  w: number;
  h: number;
  /** Half the width of what belongs to one player, and the middle of each. */
  lane: number;
  middles: readonly number[];
  /** Somebody's shadow: how long the upper body is, and how high the shoulders are. Arms reach about 1.6 of them. */
  body: number;
  shoulders: number;
  /** How big everything is that flies. */
  scale: number;
  /** Units a second, a second. */
  gravity: number;
}

const SIZES: Record<Shape, { w: number; h: number; gravity: number }> = { wide: { w: 8, h: 4.5, gravity: 10 }, tall: { w: 4.5, h: 7.5, gravity: 13 } };

export function fieldOf(shape: Shape, players: number): Field {
  const { w, h, gravity } = SIZES[shape];
  const lane = w / players;
  const body = Math.min(4.4, lane / 1.65);
  return {
    w, h, gravity, lane, body,
    middles: Array.from({ length: players }, (_, i) => (2 * i + 1 - players) * lane),
    shoulders: shape === 'wide' ? 0.55 : 0.8,
    scale: Math.min(1, 0.55 + lane * 0.075),
  };
}

/** Whichever fills more of the screen. */
export const shapeFor = (width: number, height: number): Shape => (width >= height ? 'wide' : 'tall');

/** Whose sheet a point is on, and where on it. */
export function laneAt(f: Field, x: number): { seat: Seat; x: number } {
  const seat = Math.min(f.middles.length - 1, Math.max(0, Math.floor((x + f.w) / (2 * f.lane))));
  return { seat, x: x - f.middles[seat]! };
}
