/**
 * How long after somebody moves the page knows about it, measured from what they were answering:
 * the picture and the sound reach them late, and the camera sees them late. Games take all of it off
 * at once, so it is one number. It belongs to this screen and camera, so every camera game shares it.
 */
import { screenDelay } from '../motion/delay.ts';

const KEY = 'plokmin:camera-lag';
export const MOST_LAG = 600;
/** What most webcams and their drivers take, for when nobody has measured it. */
const USUAL = 90;

/** `camera` is its name, because another one has a lag of its own. Null if it hasn't been measured. */
export function measuredLag(camera: string): number | null {
  try {
    const { ms, of } = JSON.parse(localStorage.getItem(KEY) ?? '') as { ms?: unknown; of?: unknown };
    return typeof ms === 'number' && ms >= 0 && ms <= MOST_LAG && of === camera ? ms : null;
  } catch {
    return null;
  }
}

export const saveLag = (camera: string, ms: number): void => localStorage.setItem(KEY, JSON.stringify({ ms: Math.round(ms), of: camera }));

/** In milliseconds. Take it off the time of anything the camera saw. */
export const cameraLag = (camera: string): number => measuredLag(camera) ?? USUAL + screenDelay();
