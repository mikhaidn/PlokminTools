/**
 * Tilting the phone, turned into where the hammer goes: it rolls the way a marble would on the screen.
 * Only "down" counts, never north, so there is nothing that can drift. Pure.
 */
import { conj, fromDeviceOrientation, rotate } from '../../src/motion/quat.ts';
import { REACH, within, type Aim } from './swing.ts';

/** How the phone is held, in radians: to the right, and up from lying flat. */
export interface Held {
  roll: number;
  pitch: number;
}

/** This much from level puts the hammer as far out as it goes. */
export const FULL = (20 * Math.PI) / 180;

/** From a `deviceorientation` reading in degrees, and how far the picture is turned on the phone. */
export function heldAs(alpha: number, beta: number, gamma: number, turned: number): Held {
  const [gx, gy, gz] = rotate(conj(fromDeviceOrientation(alpha, beta, gamma)), [0, 0, -1]);
  const a = (turned * Math.PI) / 180;
  const x = gx * Math.cos(a) - gy * Math.sin(a);
  const y = gx * Math.sin(a) + gy * Math.cos(a);
  return { roll: Math.asin(Math.max(-1, Math.min(1, x))), pitch: Math.atan2(-y, -gz) };
}

/** The short way around. */
const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Tip the right edge down and the hammer goes right, tip the top edge away and it goes up. */
export function aimOf(level: Held, now: Held, sensitivity: number): Aim {
  const k = (REACH / FULL) * sensitivity;
  return within({ x: turn(level.roll, now.roll) * k, y: -turn(level.pitch, now.pitch) * k });
}
