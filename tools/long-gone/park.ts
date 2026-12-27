/**
 * The ballpark in the corn, in metres: home plate at 0, 0, `x` to the right, `z` out to the pitcher
 * and `y` up. Where a hit ball goes, and which crow gets to it. Pure.
 */
export interface Spot {
  x: number;
  y: number;
  z: number;
}

/** Where the scarecrow lets go, and the middle of the strike zone over the plate. */
export const RELEASE: Spot = { x: -0.45, y: 1.9, z: 16.8 };
export const ZONE = { y: 0.95, w: 0.3, h: 0.36 };

export const BASES: readonly Spot[] = [{ x: 19.4, y: 0, z: 19.4 }, { x: 0, y: 0, z: 38.8 }, { x: -19.4, y: 0, z: 19.4 }];
export const FENCE_HIGH = 2.4;
/** Further out in the middle than down the lines. The angle is from straight ahead, to the right. */
export const fenceAt = (angle: number): number => 84 + 16 * Math.cos(2 * angle) ** 2;

const rad = Math.PI / 180;
const polar = (degrees: number, far: number): Spot => ({ x: Math.sin(degrees * rad) * far, y: 0, z: Math.cos(degrees * rad) * far });
/** Pitcher's side first: four on the dirt, three on the grass. */
export const CROWS: readonly Spot[] = [polar(37, 30), polar(14, 41), polar(-14, 41), polar(-37, 30), polar(-28, 74), polar(0, 82), polar(28, 74)];
const INFIELD = 4;

/** Metres a second. Crows are quick, but they think about it first. */
const SPEED = { near: 3, far: 5 };
const THINKS = 0.5;
/** How far a wing reaches, and how high. */
const REACH = 1.2;
const HIGH = 2.2;

const GRAVITY = 9.8;
/** Air, by the square of the speed. */
const DRAG = 0.0052;
/** Steps a second, and how long anybody watches. */
export const STEPS = 60;
const LONGEST = 9;

export interface Struck {
  /** Metres a second. */
  speed: number;
  /** Degrees up, and to the right of straight ahead. */
  launch: number;
  spray: number;
}

export type Outcome = 'foul' | 'caught' | 'grounded' | 'single' | 'double' | 'triple' | 'homer';

export interface Flight {
  struck: Struck;
  outcome: Outcome;
  /** Where the ball is, STEPS times a second from the bat on. It lies still after the last. */
  path: readonly Spot[];
  /** Metres to where it came down, or would have without the fence. */
  far: number;
  /** Seconds until it is clear what it is. */
  decided: number;
  /** Which crow ends up with it, and when. */
  crow: { n: number; at: number } | null;
}

const between = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const covers = (n: number, seconds: number) => REACH + Math.max(0, seconds - THINKS) * (n < INFIELD ? SPEED.near : SPEED.far);

/** Bases for a ball that is picked up after so many seconds, this far from home. */
function basesFor(seconds: number, far: number): Outcome {
  const back = seconds + far / 34;
  return back < 5.6 ? 'single' : back < 7.8 ? 'double' : 'triple';
}

export function fly(struck: Struck): Flight {
  const [up, side] = [struck.launch * rad, struck.spray * rad];
  let v = { x: struck.speed * Math.cos(up) * Math.sin(side), y: struck.speed * Math.sin(up), z: struck.speed * Math.cos(up) * Math.cos(side) };
  let p: Spot = { x: 0, y: ZONE.y, z: 0.4 };
  const path: Spot[] = [p];
  const foul = Math.abs(struck.spray) > 45;
  let landed: number | null = null;
  let far = 0;
  let over = false;
  let end: Pick<Flight, 'outcome' | 'decided' | 'crow'> | null = null;
  const dt = 1 / STEPS;

  for (let i = 1; i <= LONGEST * STEPS; i++) {
    const t = i * dt;
    const drag = 1 - DRAG * Math.hypot(v.x, v.y, v.z) * dt;
    v = { x: v.x * drag, y: v.y * drag - GRAVITY * dt, z: v.z * drag };
    let next: Spot = { x: p.x + v.x * dt, y: p.y + v.y * dt, z: p.z + v.z * dt };
    const out = Math.hypot(next.x, next.z);
    const wall = fenceAt(Math.atan2(next.x, next.z));

    if (!foul && !over && out > wall && Math.hypot(p.x, p.z) <= wall) {
      if (landed === null && next.y > FENCE_HIGH) {
        over = true;
        end ??= { outcome: 'homer', decided: t, crow: null };
      } else {
        // Back off the boards.
        v = { x: -0.25 * v.x, y: 0.4 * v.y, z: -0.25 * v.z };
        next = { ...p, y: Math.max(0, next.y) };
      }
    }
    if (next.y <= 0) {
      next = { ...next, y: 0 };
      if (landed === null) {
        landed = t;
        far = Math.hypot(next.x, next.z);
      }
      v = Math.abs(v.y) > 1.6 ? { x: 0.72 * v.x, y: -0.42 * v.y, z: 0.72 * v.z } : { x: v.x * (1 - 0.55 * dt), y: 0, z: v.z * (1 - 0.55 * dt) };
    }
    p = next;
    path.push(p);

    if (foul && !end && (landed !== null || t > 1.4)) end = { outcome: 'foul', decided: t, crow: null };
    if (!foul && !end && p.y < HIGH) {
      const n = CROWS.findIndex((c, k) => between(c, p) < covers(k, t));
      const deep = Math.hypot(p.x, p.z);
      if (n >= 0 && t > THINKS) {
        const outcome = landed === null ? 'caught' : n < INFIELD && t < 2.6 ? 'grounded' : basesFor(t, deep);
        end = { outcome, decided: t, crow: { n, at: t } };
      }
    }
    // Long enough to see it come down in the corn, or be carried off.
    if (end && t > end.decided + (over ? 2.4 : 0.1) && (!over || landed !== null || t > end.decided + 4)) break;
  }
  if (landed === null) far = Math.hypot(p.x, p.z);
  return { struck, path, far, ...(end ?? { outcome: 'single', decided: LONGEST, crow: null }) };
}

/** Where the ball is so many seconds after the bat. */
export function ballAt({ path }: Flight, seconds: number): Spot {
  const at = Math.min(path.length - 1, Math.max(0, seconds * STEPS));
  const [a, b] = [path[Math.floor(at)]!, path[Math.ceil(at)]!];
  const part = at - Math.floor(at);
  return { x: a.x + part * (b.x - a.x), y: a.y + part * (b.y - a.y), z: a.z + part * (b.z - a.z) };
}

/** Where each crow is by then: on its way to the ball, if it is the one that gets it. */
export function crowAt(flight: Flight | null, n: number, seconds: number): Spot {
  const home = CROWS[n]!;
  if (!flight?.crow || flight.crow.n !== n) return home;
  const to = ballAt(flight, flight.crow.at);
  const part = Math.min(1, Math.max(0, (seconds - THINKS * 0.6) / Math.max(0.1, flight.crow.at - THINKS * 0.6)));
  return { x: home.x + part * (to.x - home.x), y: part * to.y, z: home.z + part * (to.z - home.z) };
}
