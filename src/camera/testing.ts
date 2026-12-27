/** For tests: somebody in front of the camera, made of points. */
import type { Body, Pair, Point } from './body.ts';

export interface Pose {
  /** Between the shoulders, and the length of the upper body, in heights of the picture. */
  x?: number;
  y?: number;
  size?: number;
  /** Where the hands are, in upper bodies from there: right and up. */
  left?: readonly [number, number];
  right?: readonly [number, number];
}

export function body({ x = 0.89, y = 0.45, size = 0.3, left = [-0.5, -0.9], right = [0.5, -0.9] }: Pose = {}): Body {
  const at = (dx: number, dy: number): Point => ({ x: x + dx * size, y: y - dy * size, seen: 1 });
  const pair = (dx: number, dy: number): Pair => [at(-dx, dy), at(dx, dy)];
  const hands: Pair = [at(...left), at(...right)];
  return { head: at(0, 0.4), shoulders: pair(0.36, 0), elbows: pair(0.5, -0.5), wrists: hands, hands, hips: pair(0.18, -1), knees: pair(0.2, -1.8), ankles: pair(0.2, -2.6) };
}
export const hide = (p: Point): Point => ({ ...p, seen: 0.1 });
