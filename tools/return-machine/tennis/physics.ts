/**
 * Ball flight in metres and seconds: gravity, drag, spin, bounce, net.
 *
 * Seen from the returner: x is right, y is up, z comes towards you, and the net is at z = 0.
 * The returner is on the +z side and the machine on the -z side.
 */
export interface Vec {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface Ball {
  readonly p: Vec;
  readonly v: Vec;
  /** Spin in radians per second about each axis. */
  readonly w: Vec;
}

export const TICKS_PER_SECOND = 120;
export const DT = 1 / TICKS_PER_SECOND;

export const COURT = {
  halfLength: 11.885,
  halfWidth: 4.115,
  serviceLine: 6.4,
  netCentre: 0.914,
  netPost: 1.07,
  /** Singles sticks: where the net reaches full height. */
  postX: 5.03,
} as const;

export const RADIUS = 0.033;
const GRAVITY = 9.81;
/** Half air density times ball area over ball mass. */
const AIR = 0.0359;
const DRAG = 0.55;
const BOUNCE = 0.74;
const FRICTION = 0.6;
/** How much of the ball's mass sits at its shell (moment of inertia / mr^2). */
const SHELL = 0.55;

export function netHeight(x: number): number {
  const t = Math.min(1, Math.abs(x) / COURT.postX);
  return COURT.netCentre + (COURT.netPost - COURT.netCentre) * t;
}

export function fly({ p, v, w }: Ball): Ball {
  const speed = Math.hypot(v.x, v.y, v.z);
  // Spin curves the ball along w x v; the more it spins for its speed, the more it curves.
  const cx = w.y * v.z - w.z * v.y;
  const cy = w.z * v.x - w.x * v.z;
  const cz = w.x * v.y - w.y * v.x;
  const c = Math.hypot(cx, cy, cz);
  const lift = c > 1e-6 ? (AIR * speed * speed) / (2 + speed / (RADIUS * Math.hypot(w.x, w.y, w.z))) / c : 0;
  const drag = AIR * DRAG * speed;
  const nv = {
    x: v.x + (cx * lift - v.x * drag) * DT,
    y: v.y + (cy * lift - v.y * drag - GRAVITY) * DT,
    z: v.z + (cz * lift - v.z * drag) * DT,
  };
  return { p: { x: p.x + nv.x * DT, y: p.y + nv.y * DT, z: p.z + nv.z * DT }, v: nv, w };
}

/** The ball leaving the ground. Friction trades speed for spin: topspin kicks on, slice skids. */
export function bounce({ p, v, w }: Ball): Ball {
  const slipX = v.x + w.z * RADIUS;
  const slipZ = v.z - w.x * RADIUS;
  const slip = Math.hypot(slipX, slipZ);
  const grip = (slip * SHELL) / (1 + SHELL);
  const push = slip > 1e-6 ? Math.min(grip, FRICTION * (1 + BOUNCE) * Math.abs(v.y)) / slip : 0;
  const jx = -slipX * push;
  const jz = -slipZ * push;
  return {
    p: { x: p.x, y: RADIUS, z: p.z },
    v: { x: v.x + jx, y: Math.abs(v.y) * BOUNCE, z: v.z + jz },
    w: { x: w.x - jz / (SHELL * RADIUS), y: w.y * 0.8, z: w.z + jx / (SHELL * RADIUS) },
  };
}

/** The point where the ball crossed height `y` or depth `z` between two ticks. */
export function between(a: Vec, b: Vec, t: number): Vec {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}

export interface Landing {
  at: Vec;
  ticks: number;
  /** Height above the net when crossing it, or null if it lands first. */
  overNet: number | null;
}

/** Follows a ball through the air to its first bounce, ignoring the net. */
export function landing(ball: Ball): Landing {
  let b = ball;
  let overNet: number | null = null;
  for (let ticks = 1; ticks < TICKS_PER_SECOND * 6; ticks++) {
    const next = fly(b);
    if (b.p.z < 0 !== next.p.z < 0) {
      const at = between(b.p, next.p, b.p.z / (b.p.z - next.p.z));
      overNet = at.y - RADIUS - netHeight(at.x);
    }
    if (next.p.y <= RADIUS) return { at: between(b.p, next.p, (b.p.y - RADIUS) / (b.p.y - next.p.y)), ticks, overNet };
    b = next;
  }
  return { at: b.p, ticks: TICKS_PER_SECOND * 6, overNet };
}

export interface Shot {
  from: Vec;
  /** Where it should first bounce. */
  to: { x: number; z: number };
  /** Metres per second off the strings. */
  speed: number;
  /** Turns per second. Positive topspin dips, negative floats. */
  topspin: number;
  /** Turns per second about the vertical. */
  sidespin: number;
}

const TAU = Math.PI * 2;

/** Finds the launch that lands a shot on its target, taking the lower of the two arcs. */
export function aim({ from, to, speed, topspin, sidespin }: Shot): Ball {
  let heading = Math.atan2(to.x - from.x, to.z - from.z);
  let ball!: Ball;
  for (let pass = 0; pass < 3; pass++) {
    const dir = { x: Math.sin(heading), z: Math.cos(heading) };
    // Topspin turns about the axis to the right of travel (up x direction).
    const w = { x: dir.z * topspin * TAU, y: sidespin * TAU, z: -dir.x * topspin * TAU };
    const reach = Math.hypot(to.x - from.x, to.z - from.z);
    let lo = -0.35;
    let hi = 0.6;
    for (let i = 0; i < 16; i++) {
      const up = (lo + hi) / 2;
      const flat = Math.cos(up) * speed;
      ball = { p: from, v: { x: dir.x * flat, y: Math.sin(up) * speed, z: dir.z * flat }, w };
      const { at } = landing(ball);
      if (Math.hypot(at.x - from.x, at.z - from.z) < reach) lo = up;
      else hi = up;
    }
    const { at } = landing(ball);
    heading += Math.atan2(to.x - from.x, to.z - from.z) - Math.atan2(at.x - from.x, at.z - from.z);
  }
  return ball;
}
