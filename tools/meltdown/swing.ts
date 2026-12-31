/**
 * The whole feel of the game: a heavy body, a light hammer head, and an arm between them that is quick
 * but not endlessly strong. Pure: (state, aim, ground) -> next state, always the same for the same input.
 * Units are metres and seconds, y is up.
 */
import { near, type Ground, type Stuff } from './ground.ts';

export const TICK = 1 / 120;
const SUBSTEPS = 4;
const DT = TICK / SUBSTEPS;
const ROUNDS = 14;

export const GRAVITY = 11;
/** From the middle of the snowman to the middle of the hammer's head, at most. */
export const REACH = 2.05;
const BODY_WEIGHT = 1;
const HEAD_WEIGHT = 0.14;
/** The arm goes to where it should be this much of the way per second, */
const EAGER = 17;
/** but no faster than this (which is what limits how high a push can throw him), */
const QUICKEST = 8.6;
/** and never harder than this: four times his weight. */
const STRENGTH = 46;
export const TOP_SPEED = 22;

/** What can touch the ground: where it is from the middle, and how big. */
export const BASE = { y: -0.34, r: 0.48 };
export const TOP = { y: 0.4, r: 0.27 };
export const HEAD_R = 0.15;
/** How low the middle is when he stands on something. */
export const STANDING = BASE.r - BASE.y;

/** [the snowman's base, the hammer] */
const GRIP: Readonly<Record<Stuff, readonly [base: number, hammer: number]>> = {
  turf: [0.55, 1.7],
  rock: [0.5, 1.6],
  wood: [0.5, 1.6],
  snow: [0.42, 1.4],
  ice: [0.04, 0.12],
};

export interface Swing {
  /** The middle of the snowman, which is also where his arm starts. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** The hammer's head. */
  hx: number;
  hy: number;
  hvx: number;
  hvy: number;
  /** What the hammer rests on, and what he does. */
  hold: Stuff | null;
  stand: Stuff | null;
  /** How hard each hit something during this tick, in m/s. 0 for not. */
  clang: number;
  thud: number;
  /** What pushed on what a moment ago, so that the next moment starts from there: [the arm x, y, then key, push, rub, …]. */
  pushes: readonly number[];
}

export interface Aim {
  /** Where the hammer should be, from the middle of the snowman. */
  x: number;
  y: number;
}

/** An aim that the arm can reach. */
export function within(aim: Aim, reach = REACH): Aim {
  const far = Math.hypot(aim.x, aim.y);
  return far <= reach ? aim : { x: (aim.x / far) * reach, y: (aim.y / far) * reach };
}

export function standing(x: number, y: number, aim: Aim = { x: 0.9, y: 0.7 }): Swing {
  return { x, y, vx: 0, vy: 0, hx: x + aim.x, hy: y + aim.y, hvx: 0, hvy: 0, hold: null, stand: null, clang: 0, thud: 0, pushes: [0, 0] };
}

interface Touch {
  key: number;
  hammer: boolean;
  nx: number;
  ny: number;
  /** How far apart they still are. */
  gap: number;
  grip: number;
  stuff: Stuff;
  push: number;
  rub: number;
}

const PARTS = [
  { hammer: false, y: BASE.y, r: BASE.r },
  { hammer: false, y: TOP.y, r: TOP.r },
  { hammer: true, y: 0, r: HEAD_R },
] as const;

export function step(s: Swing, wanted: Aim, ground: Ground): Swing {
  const aim = within(wanted);
  let { x, y, vx, vy, hx, hy, hvx, hvy } = s;
  let hold: Stuff | null = null;
  let stand: Stuff | null = null;
  let [ax = 0, ay = 0] = s.pushes;
  let before = new Map<number, readonly [number, number]>();
  for (let i = 2; i < s.pushes.length; i += 3) before.set(s.pushes[i]!, [s.pushes[i + 1]!, s.pushes[i + 2]!]);
  let clang = 0;
  let thud = 0;
  let touches: Touch[] = [];

  for (let sub = 0; sub < SUBSTEPS; sub++) {
    vy -= GRAVITY * DT;
    hvy -= GRAVITY * DT;

    // What is close enough to touch before the next look.
    touches = [];
    PARTS.forEach((part, p) => {
      const [cx, cy] = part.hammer ? [hx, hy] : [x, y + part.y];
      const [ux, uy] = part.hammer ? [hvx, hvy] : [vx, vy];
      const look = part.r + 0.02 + Math.hypot(ux, uy) * DT;
      near(ground, cx, cy, look, (id, nx, ny, away, stuff) => {
        const key = id * 4 + p;
        const [push, rub] = before.get(key) ?? [0, 0];
        // The top of him slides along things: getting stuck by the hat isn't funny twice.
        const grip = p === 1 ? 0.05 : GRIP[stuff][part.hammer ? 1 : 0];
        touches.push({ key, hammer: part.hammer, nx, ny, gap: away - part.r, grip, stuff, push, rub });
      });
    });

    const ox = hx - x;
    const oy = hy - y;
    let [wx, wy] = [(aim.x - ox) * EAGER, (aim.y - oy) * EAGER];
    const fast = Math.hypot(wx, wy);
    if (fast > QUICKEST) [wx, wy] = [(wx / fast) * QUICKEST, (wy / fast) * QUICKEST];
    const far = Math.hypot(ox, oy);
    const [rx, ry] = far > 0 ? [ox / far, oy / far] : [0, 0];
    let rope = 0;

    const [bi, hi] = [1 / BODY_WEIGHT, 1 / HEAD_WEIGHT];
    const both = 1 / (bi + hi);
    const strongest = STRENGTH * DT;

    // Begin with what held a moment ago.
    vx -= ax * bi;
    vy -= ay * bi;
    hvx += ax * hi;
    hvy += ay * hi;
    for (const c of touches) {
      const [jx, jy] = [c.nx * c.push - c.ny * c.rub, c.ny * c.push + c.nx * c.rub];
      if (c.hammer) [hvx, hvy] = [hvx + jx * hi, hvy + jy * hi];
      else [vx, vy] = [vx + jx * bi, vy + jy * bi];
      const into = -(c.hammer ? s.hvx * c.nx + s.hvy * c.ny : s.vx * c.nx + s.vy * c.ny);
      if (!before.has(c.key) && c.gap < 0.01) {
        if (c.hammer) clang = Math.max(clang, into);
        else thud = Math.max(thud, into);
      }
    }

    for (let round = 0; round < ROUNDS; round++) {
      // The arm.
      let [nx, ny] = [ax + (wx - (hvx - vx)) * both, ay + (wy - (hvy - vy)) * both];
      const hard = Math.hypot(nx, ny);
      if (hard > strongest) [nx, ny] = [(nx / hard) * strongest, (ny / hard) * strongest];
      const [dx, dy] = [nx - ax, ny - ay];
      [ax, ay] = [nx, ny];
      vx -= dx * bi;
      vy -= dy * bi;
      hvx += dx * hi;
      hvy += dy * hi;
      // It doesn't get longer, however hard he falls.
      if (far > REACH * 0.98) {
        const apart = (hvx - vx) * rx + (hvy - vy) * ry - (REACH - far) * 60;
        const next = Math.min(0, rope - apart * both);
        const d = next - rope;
        rope = next;
        vx -= d * rx * bi;
        vy -= d * ry * bi;
        hvx += d * rx * hi;
        hvy += d * ry * hi;
      }
      for (const c of touches) {
        const inv = c.hammer ? hi : bi;
        let [ux, uy] = c.hammer ? [hvx, hvy] : [vx, vy];
        const push = Math.max(0, c.push - (ux * c.nx + uy * c.ny + Math.max(0, c.gap) / DT) / inv);
        const dn = push - c.push;
        c.push = push;
        ux += dn * c.nx * inv;
        uy += dn * c.ny * inv;
        const most = c.grip * push;
        const rub = Math.min(most, Math.max(-most, c.rub - (-ux * c.ny + uy * c.nx) / inv));
        const dt = rub - c.rub;
        c.rub = rub;
        ux -= dt * c.ny * inv;
        uy += dt * c.nx * inv;
        if (c.hammer) [hvx, hvy] = [ux, uy];
        else [vx, vy] = [ux, uy];
      }
    }

    const speed = Math.hypot(vx, vy);
    if (speed > TOP_SPEED) [vx, vy] = [(vx / speed) * TOP_SPEED, (vy / speed) * TOP_SPEED];
    x += vx * DT;
    y += vy * DT;
    hx += hvx * DT;
    hy += hvy * DT;
    // Anything that sank in a little comes out again, without a shove.
    for (const c of touches) {
      const deep = Math.min(0.02, -c.gap - 0.004) * 0.25;
      if (deep <= 0) continue;
      if (c.hammer) [hx, hy] = [hx + c.nx * deep, hy + c.ny * deep];
      else [x, y] = [x + c.nx * deep, y + c.ny * deep];
    }
    for (const c of touches) {
      if (c.push <= 0) continue;
      if (c.hammer) hold = c.stuff;
      else if (c.ny > 0.3) stand = c.stuff;
    }
    before = new Map(touches.map((c) => [c.key, [c.push, c.rub] as const]));
  }

  const pushes = [ax, ay];
  for (const c of touches) if (c.push > 0) pushes.push(c.key, c.push, c.rub);
  return { x, y, vx, vy, hx, hy, hvx, hvy, hold, stand, clang, thud, pushes };
}
