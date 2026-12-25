/**
 * A ball, ten pins and what happens when they meet. Everything moves on the floor plan, and each
 * pin also leans: past its tipping point it falls, and a falling pin is as long as a pin, so it
 * takes others with it. No chance is involved, so the same ball always does the same thing.
 *
 * Metres and seconds: x right, z down the lane from the foul line, y up. Pure.
 */
import { PINS } from './score.ts';

export const LANE_HALF = 0.525;
export const GUTTER = 0.235;
export const GUTTER_DEPTH = 0.09;
export const HEAD_PIN = 18.29;
const SPACING = 0.3048;
const ROW = 0.264;
/** The lane ends behind the last row, and pins go over the edge into the pit. */
export const DECK_END = HEAD_PIN + 3 * ROW + 0.2;
export const PIT_END = DECK_END + 0.75;
const PIT_DEPTH = 0.3;
export const BALL_R = 0.108;
/** A pin's height, and how much of it is below the point it turns about. */
export const PIN_H = 0.381;
export const PIN_LOW = 0.147;

const PIN_R = 0.06;
const HEAD_R = 0.033;
/** The ball weighs this many pins. The heaviest real one is four and a half; more keeps it going through them, which is what looks heavy. */
const BALL_MASS = 6.5;
const BOUNCE = 0.55;
/** Tipping rate (radians a second) from each metre a second of push, and the fastest a pin tips. */
const TIP = 3.5;
const TIP_MAX = 9;
/** How much of a push lifts a pin, and the fastest it goes up: a few centimetres, because pins that hop look hollow. */
const HOP = 0.06;
const HOP_MAX = 0.7;
/** The lean a pin comes back from. */
export const TIPPING = 0.17;
const FLAT = Math.PI / 2;
const SLIDE = 4.2;
const SUBSTEPS = 4;

export interface Pin {
  /** 0 to 9: pin number less one. */
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** Lean, as an angle along the floor, and how fast it changes. */
  tx: number;
  tz: number;
  wx: number;
  wz: number;
  /** Turning flat on the floor. */
  spin: number;
  down: boolean;
}

export interface Ball {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  hook: number;
  gutter: boolean;
  /** Over the back edge. */
  gone: boolean;
}

/** Where a pin stands: 1 at the front, then 2 3, 4 5 6 and 7 8 9 10, left to right. */
export function spot(id: number): { x: number; z: number } {
  const row = id < 1 ? 0 : id < 3 ? 1 : id < 6 ? 2 : 3;
  const first = (row * (row + 1)) / 2;
  return { x: (id - first - row / 2) * SPACING, z: HEAD_PIN + row * ROW };
}

export function rack(): Pin[] {
  return Array.from({ length: PINS }, (_, id) => ({ id, ...spot(id), y: 0, vx: 0, vy: 0, vz: 0, tx: 0, tz: 0, wx: 0, wz: 0, spin: 0, down: false }));
}

export const SLOWEST = 5.5;
export const FASTEST = 10.5;
/** How far across a ball aimed all the way over gets by the head pin's row. */
export const AIM_REACH = 0.66;
/** Oil lets the ball slide straight; it bites where the oil runs out. */
const OIL_END = 9;
const HOOK = 1.15;

/** How far one step to the side goes, and how far it is to the last one. */
export const STEP = 0.07;
export const STEPS = 5;

/** `feet` is where the ball starts, across the lane. The aim is an angle, so stepping aside moves the whole line. */
export function throwBall(power: number, aim: number, hook: number, feet = 0): Ball {
  const vz = SLOWEST + (FASTEST - SLOWEST) * power;
  return { x: feet, y: 0, z: 0, vx: (vz * aim * AIM_REACH) / HEAD_PIN, vz, hook, gutter: false, gone: false };
}

function rollBall(b: Ball, dt: number): Ball {
  if (b.gone) return b;
  let { x, y, z, vx, vz, gutter } = b;
  if (!gutter && z < HEAD_PIN - 0.3) vx += b.hook * HOOK * Math.min(1, Math.max(0, (z - OIL_END) / 3)) * dt;
  x += vx * dt;
  z += vz * dt;
  if (!gutter && Math.abs(x) > LANE_HALF && z < DECK_END) {
    gutter = true;
    vx = 0;
  }
  if (gutter) {
    x += (Math.sign(x) * (LANE_HALF + GUTTER / 2) - x) * Math.min(1, 14 * dt);
    y = Math.max(-GUTTER_DEPTH, y - 1.2 * dt);
  }
  if (z > DECK_END) y = Math.max(-PIT_DEPTH, y - 2.2 * dt);
  return { ...b, x, y, z: Math.min(z, PIT_END), vx, vz: Math.max(vz, 1.5), gutter, gone: z >= PIT_END };
}

// ---------- Contacts ----------

/** Something round on the floor plan that can be pushed. `turn` is how easily it turns, per unit of mass. */
interface Body {
  x: number;
  z: number;
  vx: number;
  vz: number;
  spin: number;
  mass: number;
  turn: number;
}

/** A pin's footprint: a line from its foot to its head, which is a point while it stands. */
function footprint(p: Pin): { ax: number; az: number; dx: number; dz: number; sin: number } {
  const lean = Math.hypot(p.tx, p.tz);
  const sin = Math.sin(lean);
  const k = lean > 1e-6 ? sin / lean : 0;
  return { ax: p.x - p.tx * k * PIN_LOW, az: p.z - p.tz * k * PIN_LOW, dx: p.tx * k * PIN_H, dz: p.tz * k * PIN_H, sin };
}

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const thickness = (along: number) => PIN_R + (HEAD_R - PIN_R) * clamp((along - 0.35) / 0.4);

function nearest(px: number, pz: number, f: { ax: number; az: number; dx: number; dz: number }): number {
  const len = f.dx * f.dx + f.dz * f.dz;
  return len < 1e-6 ? 0.3 : clamp(((px - f.ax) * f.dx + (pz - f.az) * f.dz) / len);
}

/** Pushes two bodies apart along n (from a to b) and returns the change in b's speed. */
function collide(a: Body, b: Body, nx: number, nz: number, atX: number, atZ: number): number {
  const [rax, raz, rbx, rbz] = [atX - a.x, atZ - a.z, atX - b.x, atZ - b.z];
  const closing = (b.vx - b.spin * rbz - a.vx + a.spin * raz) * nx + (b.vz + b.spin * rbx - a.vz - a.spin * rax) * nz;
  if (closing >= 0) return 0;
  const [ca, cb] = [rax * nz - raz * nx, rbx * nz - rbz * nx];
  const j = (-(1 + BOUNCE) * closing) / ((1 + ca * ca * a.turn) / a.mass + (1 + cb * cb * b.turn) / b.mass);
  a.vx -= (j / a.mass) * nx;
  a.vz -= (j / a.mass) * nz;
  a.spin -= (j / a.mass) * ca * a.turn;
  b.vx += (j / b.mass) * nx;
  b.vz += (j / b.mass) * nz;
  b.spin += (j / b.mass) * cb * b.turn;
  return j / b.mass;
}

type Moving = Pin & Body;

/** What a knock does besides moving the pin: tips it over, and a hard one lifts it. */
function knock(p: Moving, nx: number, nz: number, dv: number): void {
  const up = Math.cos(Math.hypot(p.tx, p.tz));
  if (up > 0.05) {
    p.wx += nx * dv * TIP * up;
    p.wz += nz * dv * TIP * up;
    const w = Math.hypot(p.wx, p.wz);
    if (w > TIP_MAX) {
      p.wx *= TIP_MAX / w;
      p.wz *= TIP_MAX / w;
    }
  }
  if (dv > 2.5) p.vy += Math.min(HOP_MAX, dv * HOP);
}

function contacts(ball: Body | null, pins: Moving[]): void {
  const prints = pins.map(footprint);
  pins.forEach((p, i) => {
    if (p.y < -0.05) return;
    const f = prints[i]!;
    if (ball && p.y < 2 * BALL_R) {
      const u = nearest(ball.x, ball.z, f);
      const [cx, cz] = [f.ax + f.dx * u, f.az + f.dz * u];
      const [ox, oz] = [cx - ball.x, cz - ball.z];
      const d = Math.hypot(ox, oz);
      const gap = d - BALL_R - thickness(f.sin < 0.3 ? 0 : u);
      if (gap < 0 && d > 1e-6) {
        const [nx, nz] = [ox / d, oz / d];
        const dv = collide(ball, p, nx, nz, cx, cz);
        if (dv) knock(p, nx, nz, dv);
        p.x -= nx * gap;
        p.z -= nz * gap;
      }
    }
    for (let k = i + 1; k < pins.length; k++) {
      const q = pins[k]!;
      if (q.y < -0.05 || Math.abs(p.x - q.x) > 0.6 || Math.abs(p.z - q.z) > 0.6) continue;
      const g = prints[k]!;
      // Closest points of two short lines, near enough: two passes of each onto the other.
      let u = nearest(q.x, q.z, f);
      let v = nearest(f.ax + f.dx * u, f.az + f.dz * u, g);
      u = nearest(g.ax + g.dx * v, g.az + g.dz * v, f);
      v = nearest(f.ax + f.dx * u, f.az + f.dz * u, g);
      const [px, pz, qx, qz] = [f.ax + f.dx * u, f.az + f.dz * u, g.ax + g.dx * v, g.az + g.dz * v];
      const d = Math.hypot(qx - px, qz - pz);
      const gap = d - thickness(f.sin < 0.3 ? 0 : u) - thickness(g.sin < 0.3 ? 0 : v);
      // One flying over another misses it.
      if (gap >= 0 || d < 1e-6 || Math.abs(p.y - q.y) > (f.sin > 0.7 || g.sin > 0.7 ? 0.14 : 0.3)) continue;
      const [nx, nz] = [(qx - px) / d, (qz - pz) / d];
      const dv = collide(p, q, nx, nz, (px + qx) / 2, (pz + qz) / 2);
      if (dv) {
        knock(q, nx, nz, dv);
        knock(p, -nx, -nz, dv);
      }
      p.x += (nx * gap) / 2;
      p.z += (nz * gap) / 2;
      q.x -= (nx * gap) / 2;
      q.z -= (nz * gap) / 2;
    }
  });
}

/** How far down the floor is: lane, gutter or pit. */
const floorAt = (x: number, z: number) => (z > DECK_END ? -PIT_DEPTH : Math.abs(x) > LANE_HALF ? -GUTTER_DEPTH : 0);

function movePin(p: Moving, dt: number): void {
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  const wall = LANE_HALF + GUTTER - 0.04;
  if (Math.abs(p.x) > wall) {
    p.x = Math.sign(p.x) * wall;
    p.vx *= -0.5;
  }
  if (p.z > PIT_END) {
    p.z = PIT_END;
    p.vz = p.vx = 0;
  }

  const floor = floorAt(p.x, p.z);
  p.vy -= 9.8 * dt;
  p.y += p.vy * dt;
  const grounded = p.y <= floor;
  if (grounded) {
    p.y = floor;
    p.vy = p.vy < -0.8 ? -0.3 * p.vy : 0;
    const v = Math.hypot(p.vx, p.vz);
    const keep = v > 0 ? Math.max(0, 1 - ((floor < -0.1 ? 9 : SLIDE) * dt) / v) : 0;
    p.vx *= keep;
    p.vz *= keep;
    p.spin *= Math.max(0, 1 - 2.5 * dt);
  }
  if (p.y < -0.03) p.down = true;

  let lean = Math.hypot(p.tx, p.tz);
  if (p.down && lean < 1e-3) p.wz += 2 * dt;
  if (lean < TIPPING && !p.down) {
    // Rocks back upright.
    p.wx -= (60 * p.tx + 5 * p.wx) * dt;
    p.wz -= (60 * p.tz + 5 * p.wz) * dt;
  } else if (lean > 0) {
    const pull = 42 * Math.sin(lean) * dt;
    p.wx += (p.tx / lean) * pull;
    p.wz += (p.tz / lean) * pull;
    p.down = true;
  }
  const [c, s] = lean > 0.5 ? [Math.cos(p.spin * dt), Math.sin(p.spin * dt)] : [1, 0];
  p.tx += p.wx * dt;
  p.tz += p.wz * dt;
  [p.tx, p.tz] = [p.tx * c - p.tz * s, p.tx * s + p.tz * c];
  [p.wx, p.wz] = [p.wx * c - p.wz * s, p.wx * s + p.wz * c];
  lean = Math.hypot(p.tx, p.tz);
  if (lean >= FLAT) {
    p.tx *= FLAT / lean;
    p.tz *= FLAT / lean;
    p.wx = p.wz = 0;
  }
}

const moving = (p: Pin) => Math.hypot(p.vx, p.vz) > 0.05 || Math.abs(p.vy) > 0.05 || Math.hypot(p.wx, p.wz) > 0.05 || (p.down && Math.hypot(p.tx, p.tz) < FLAT - 0.01);
export const atRest = (pins: readonly Pin[]) => !pins.some(moving);

/** One tick for the ball and the pins. */
export function stepLane(ball: Ball | null, pins: readonly Pin[], seconds: number): { ball: Ball | null; pins: readonly Pin[] } {
  const near = ball !== null && !ball.gone && ball.z > HEAD_PIN - 1;
  if (!near && atRest(pins)) return { ball: ball && rollBall(ball, seconds), pins };
  const dt = seconds / SUBSTEPS;
  let b = ball;
  const mine: Moving[] = pins.map((p) => ({ ...p, mass: 1, turn: 0 }));
  for (let i = 0; i < SUBSTEPS; i++) {
    b = b && rollBall(b, dt);
    for (const p of mine) p.turn = 1 / (0.002 + 0.0125 * Math.sin(Math.hypot(p.tx, p.tz)) ** 2);
    const body = near && b && !b.gutter && b.z < DECK_END ? { ...b, spin: 0, mass: BALL_MASS, turn: 0 } : null;
    contacts(body, mine);
    if (body && b) b = { ...b, x: body.x, z: body.z, vx: body.vx, vz: body.vz };
    for (const p of mine) movePin(p, dt);
  }
  return { ball: b, pins: mine.map(({ mass: _, turn: __, ...p }) => p) };
}

/** Pins still up, set straight where they stand, as the machine leaves them. */
export const standing = (pins: readonly Pin[]): Pin[] => pins.filter((p) => !p.down).map((p) => ({ ...p, y: 0, vx: 0, vy: 0, vz: 0, tx: 0, tz: 0, wx: 0, wz: 0, spin: 0 }));

/** The head pin is gone and what is left stands in separate groups. */
export function isSplit(pins: readonly Pin[]): boolean {
  if (pins.length < 2 || pins.some((p) => p.id === 0)) return false;
  const group = [pins[0]!];
  for (const p of group) for (const q of pins) if (!group.includes(q) && Math.hypot(spot(p.id).x - spot(q.id).x, spot(p.id).z - spot(q.id).z) < SPACING * 1.1) group.push(q);
  return group.length < pins.length;
}
