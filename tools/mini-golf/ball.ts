/**
 * A ball rolling over a green: slopes, kerbs, posts, sand, water and the cup. Pure, and without
 * chance: the same putt always ends in the same place, which rollback needs.
 */
import { gateShut, inside, slopeAt, wallsOf, type Hole, type P2 } from './course.ts';

/** Bigger than real ones, so they can be seen from the sofa. */
export const BALL_R = 0.036;
export const CUP_R = 0.085;
/** How deep the ball lies in the cup. */
export const CUP_DEPTH = 0.13;
/** A full putt, in metres a second. */
export const FASTEST = 4.4;

const G = 9.81;
/** A rolling ball is this much slower to change its speed than a sliding one, because it has to spin up too. */
const ROLLS = 5 / 7;
/** What the felt and the sand take off its speed, in metres a second each second. */
export const FELT = 0.5;
const SAND = 3.2;
/** How much of its speed a ball keeps, straight into wood and into a rubber post. */
const WOOD = 0.66;
const RUBBER = 0.95;
/** A post gives a ball this much of its own. */
const SPRING = 0.35;
/** Softer than this it doesn't bounce, it leans. */
const LEAN = 0.05;
/** Slower than this for this long, it lies still, even where it leans on a kerb with the green sloping towards it. */
const CREEP = 0.03;
const CREEP_S = 0.4;
/** So the ball never moves further than its own radius at once. */
const PIECES = 2;

export interface Ball {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** How far it has dropped into the cup, and how fast it is dropping. */
  drop: number;
  fall: number;
  /** How long it has hardly moved, in seconds. */
  slow: number;
  /** Things it has hit since the putt, to tell one from the next. */
  hits: number;
  state: 'still' | 'rolling' | 'in' | 'wet';
}

export interface Bump {
  kind: 'wall' | 'post' | 'lip' | 'cup' | 'splash';
  /** Metres a second. */
  force: number;
  hits: number;
}

export const ballAt = ([x, z]: P2): Ball => ({ x, z, vx: 0, vz: 0, drop: 0, fall: 0, slow: 0, hits: 0, state: 'still' });
export const speedOf = (b: Ball): number => Math.hypot(b.vx, b.vz);

/** `heading` is in radians, clockwise from straight ahead. */
export const putt = (b: Ball, power: number, heading: number): Ball => ({ ...b, vx: Math.sin(heading) * power * FASTEST, vz: Math.cos(heading) * power * FASTEST, slow: 0, hits: 0, state: 'rolling' });

/** How far a putt this hard goes on the flat. */
export const reachOf = (power: number): number => (power * FASTEST) ** 2 / (2 * FELT);

/** `seconds` is the course's own time, which turns the windmill. */
export function rollBall(ball: Ball, hole: Hole, seconds: number, dt: number): { ball: Ball; bumps: Bump[] } {
  const b = { ...ball };
  const bumps: Bump[] = [];
  for (let i = 0; i < PIECES && b.state === 'rolling'; i++) piece(b, hole, seconds, dt / PIECES, bumps);
  b.slow = speedOf(b) < CREEP ? b.slow + dt : 0;
  if (b.state === 'rolling' && b.slow > CREEP_S) Object.assign(b, { vx: 0, vz: 0, state: 'still' });
  // In the cup it falls to the bottom.
  if (b.state === 'in' && b.drop < CUP_DEPTH) {
    b.fall += G * dt;
    b.drop = Math.min(CUP_DEPTH, b.drop + b.fall * dt);
  }
  return { ball: b, bumps };
}

/** Works on its own copy. */
function piece(b: Ball, hole: Hole, seconds: number, dt: number, bumps: Bump[]): void {
  const bump = (kind: Bump['kind'], force: number) => bumps.push({ kind, force, hits: ++b.hits });
  const [cx, cz] = [b.x - hole.cup[0], b.z - hole.cup[1]];
  const before = Math.hypot(cx, cz);

  if (before < CUP_R) {
    // Nothing under it: it drops while it crosses, and a slow one drops too far to get out again.
    b.fall += G * dt;
    b.drop += b.fall * dt;
    if (b.drop > BALL_R) {
      bump('cup', speedOf(b));
      Object.assign(b, { x: hole.cup[0] + cx * 0.4, z: hole.cup[1] + cz * 0.4, vx: 0, vz: 0, state: 'in' });
      return;
    }
  } else {
    const [sx, sz] = slopeAt(hole, b.x, b.z);
    const lean = (ROLLS * G) / (1 + sx * sx + sz * sz);
    const drag = hole.sand?.(b.x, b.z) ? SAND : FELT;
    b.vx -= sx * lean * dt;
    b.vz -= sz * lean * dt;
    const speed = speedOf(b);
    const left = speed - drag * dt;
    if (left <= 0) {
      Object.assign(b, { vx: 0, vz: 0 });
      // On a steep place it starts to roll again by itself.
      if (Math.hypot(sx, sz) * lean <= drag) b.state = 'still';
      return;
    }
    b.vx *= left / speed;
    b.vz *= left / speed;
  }

  b.x += b.vx * dt;
  b.z += b.vz * dt;
  rim(b, hole, before, bump);
  for (const { a, b: end } of wallsOf(hole)) against(b, a, end, bump);
  if (hole.mill && gateShut(seconds)) {
    const { at: [x, z], gate } = hole.mill;
    against(b, [x - gate / 2, z], [x + gate / 2, z], bump);
  }
  for (const { at: [x, z], r } of hole.posts) {
    const d = Math.hypot(b.x - x, b.z - z);
    if (d < r + BALL_R) bounce(b, (b.x - x) / d, (b.z - z) / d, r + BALL_R - d, RUBBER, SPRING, (force) => bump('post', force));
  }
  if (hole.water?.(b.x, b.z)) {
    bump('splash', speedOf(b));
    Object.assign(b, { vx: 0, vz: 0, state: 'wet' });
  } else if (!inside(hole.outline, b.x, b.z)) Object.assign(b, { vx: 0, vz: 0, state: 'wet' });
}

/** Leaving the cup again means climbing back over its edge, which costs speed and bends the path. */
function rim(b: Ball, hole: Hole, before: number, bump: (kind: 'lip', force: number) => void): void {
  if (before >= CUP_R) return;
  const [cx, cz] = [b.x - hole.cup[0], b.z - hole.cup[1]];
  const d = Math.hypot(cx, cz);
  if (d < CUP_R) return;
  const [nx, nz] = [cx / d, cz / d];
  const out = b.vx * nx + b.vz * nz;
  const left = out * out - 2 * G * b.drop;
  if (left > 0) {
    b.vx += (Math.sqrt(left) - out) * nx;
    b.vz += (Math.sqrt(left) - out) * nz;
    if (b.drop > BALL_R * 0.12) bump('lip', out);
    b.drop = b.fall = 0;
  } else {
    // Not enough to get out: back in, and further down.
    b.vx -= 1.4 * out * nx;
    b.vz -= 1.4 * out * nz;
    b.x = hole.cup[0] + nx * CUP_R * 0.98;
    b.z = hole.cup[1] + nz * CUP_R * 0.98;
  }
}

function against(b: Ball, a: P2, end: P2, bump: (kind: 'wall', force: number) => void): void {
  const [ex, ez] = [end[0] - a[0], end[1] - a[1]];
  const t = Math.min(1, Math.max(0, ((b.x - a[0]) * ex + (b.z - a[1]) * ez) / (ex * ex + ez * ez)));
  const [dx, dz] = [b.x - a[0] - t * ex, b.z - a[1] - t * ez];
  const d = Math.hypot(dx, dz);
  if (d < BALL_R && d > 0) bounce(b, dx / d, dz / d, BALL_R - d, WOOD, 0, (force) => bump('wall', force));
}

function bounce(b: Ball, nx: number, nz: number, deep: number, keeps: number, adds: number, hit: (force: number) => void): void {
  b.x += nx * deep;
  b.z += nz * deep;
  const into = -(b.vx * nx + b.vz * nz);
  if (into <= 0) return;
  const back = into < LEAN ? 0 : into * keeps + adds;
  b.vx += (into + back) * nx;
  b.vz += (into + back) * nz;
  if (into >= LEAN) hit(into);
}
