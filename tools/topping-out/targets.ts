/** Target test: ten targets around the slab, always in the same places, against the clock. */
import { TICKS_PER_SECOND } from './rules.ts';

export interface Run {
  /** The targets still up, a bit each. */
  left: number;
  /** Since the start. Stops with the last target. */
  ticks: number;
}

interface Target {
  x: number;
  y: number;
  /** How far it swings to either side of that, and how long there and back takes. */
  sway?: { x: number; y: number; ticks: number };
}
export const TARGET_SIZE = 4.6;

/** Each asks for something else: a step, a hop, a rivet, both jumps, a drop past the edge and the way back. */
export const TARGETS: readonly Target[] = [
  { x: 52, y: 9 },
  { x: -39, y: 17 },
  { x: -39, y: 40 },
  { x: 39, y: 40, sway: { x: 14, y: 0, ticks: 240 } },
  { x: 0, y: 72 },
  { x: 0, y: 112, sway: { x: 44, y: 0, ticks: 420 } },
  { x: -112, y: 30 },
  { x: 112, y: 46, sway: { x: 0, y: 26, ticks: 300 } },
  { x: -80, y: -30 },
  { x: 60, y: -26 },
];
export const ALL_TARGETS = (1 << TARGETS.length) - 1;

export const isUp = (run: Run, i: number): boolean => (run.left & (1 << i)) !== 0;
export const howMany = (run: Run): number => TARGETS.filter((_, i) => isUp(run, i)).length;

/** Where it is. It goes by the time of the run, so every run is the same. */
export function spotOf({ x, y, sway }: Target, ticks: number): { x: number; y: number } {
  if (!sway) return { x, y };
  const k = Math.sin((2 * Math.PI * ticks) / sway.ticks);
  return { x: x + sway.x * k, y: y + sway.y * k };
}

/** 83.456 seconds is "1:23.45". */
export function clockText(ticks: number): string {
  const hundredths = Math.floor((ticks * 100) / TICKS_PER_SECOND);
  const seconds = (hundredths / 100) % 60;
  const minutes = Math.floor(hundredths / 6000);
  return minutes ? `${minutes}:${seconds.toFixed(2).padStart(5, '0')}` : seconds.toFixed(2);
}
