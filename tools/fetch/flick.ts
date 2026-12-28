/** A swipe upwards as a throw: where to, how hard, and bent the way it bends. Pure. */
import { swingFromSwipe, type SwipePoint } from '../../src/motion/swing.ts';

export interface Flick {
  power: number;
  /** -1 (left) to 1. */
  aim: number;
  curve: number;
}

/** Radians from straight up for an aim that is all the way over. */
const WIDEST = 0.75;

/** Null for anything that doesn't go up. `size` is the shorter side of what is swiped on. */
export function flickFrom(points: readonly SwipePoint[], size: number): Flick | null {
  const swing = swingFromSwipe(points, size);
  if (!swing) return null;
  const [a, b] = [points[0]!, points.at(-1)!];
  const angle = Math.atan2(b.x - a.x, a.y - b.y);
  if (Math.abs(angle) > 1.2) return null;
  return { power: swing.power, aim: Math.min(1, Math.max(-1, angle / WIDEST)), curve: swing.curve };
}
