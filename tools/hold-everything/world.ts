/**
 * Things that fall, lean, roll and hold each other up. Every moving thing is a handful of round
 * beads that keep their places, and everything else is rails. Small steps and no memory: each step
 * looks for what touches, and pushes it apart. y goes down, as on a screen. Pure, and the same every time.
 */
export interface Spot {
  x: number;
  y: number;
}
export interface Bead extends Spot {
  r: number;
}

export interface Pose extends Spot {
  /** In radians, clockwise. */
  a: number;
}

/** Something that stands still, or is moved by nothing but the clock. */
export class Mount {
  readonly pose: Pose;
  vx = 0;
  vy = 0;
  w = 0;

  constructor(private readonly at: (t: number) => Pose = () => ({ x: 0, y: 0, a: 0 })) {
    this.pose = { ...at(0) };
  }
  /** Where it is at any time, whatever time it is. */
  look(t: number): Pose {
    return this.at(t);
  }
  /** Goes to where it is at `t`, and is as fast on the way as that takes. */
  move(t: number, dt: number): void {
    const to = this.at(t);
    this.vx = (to.x - this.pose.x) / dt;
    this.vy = (to.y - this.pose.y) / dt;
    this.w = (to.a - this.pose.a) / dt;
    Object.assign(this.pose, to);
  }
}

export interface Rail {
  a: Spot;
  b: Spot;
  /** Half as thick as it is. */
  r: number;
  /** Ground: whatever gets below it is pushed out at the top, which is on the left going from a to b. */
  ground?: boolean;
  /** An egg that touches it is fried. */
  hot?: boolean;
  /** Nothing can stand on it. */
  wet?: boolean;
  mount?: Mount;
  grip?: number;
  /** It runs like a belt, this fast: on the top from a to b, and back below. */
  belt?: number;
}

export type Kind = 'line' | 'egg' | 'hail';

export class Body implements Pose {
  a = 0;
  vx = 0;
  vy = 0;
  w = 0;
  readonly x0: number;
  readonly y0: number;
  x: number;
  y: number;
  /** One over how heavy it is, and how hard to turn. 0 for what can't be moved. */
  im: number;
  ii: number;
  readonly mass: number;
  /** The furthest any part of it is from its middle. */
  readonly reach: number;
  /** Where the beads are from the middle, and where they are now. */
  readonly lx: Float64Array;
  readonly ly: Float64Array;
  readonly r: Float64Array;
  readonly wx: Float64Array;
  readonly wy: Float64Array;
  /** How much each bead has carried, as impulses. */
  readonly load: Float64Array;
  gone = false;

  constructor(readonly kind: Kind, beads: readonly Bead[], mass: number, readonly grip = 1, readonly bounce = 0) {
    const n = beads.length;
    let sum = 0;
    this.x = this.y = 0;
    for (const b of beads) {
      const m = b.r * b.r;
      sum += m;
      this.x += b.x * m;
      this.y += b.y * m;
    }
    this.x0 = this.x /= sum;
    this.y0 = this.y /= sum;
    this.lx = Float64Array.from(beads, (b) => b.x - this.x);
    this.ly = Float64Array.from(beads, (b) => b.y - this.y);
    this.r = Float64Array.from(beads, (b) => b.r);
    this.wx = new Float64Array(n);
    this.wy = new Float64Array(n);
    this.load = new Float64Array(n);
    let inertia = 0;
    let reach = 0;
    for (const [i, b] of beads.entries()) {
      const d2 = this.lx[i]! ** 2 + this.ly[i]! ** 2;
      inertia += ((b.r * b.r) / sum) * mass * (d2 + (b.r * b.r) / 2);
      reach = Math.max(reach, Math.sqrt(d2) + b.r);
    }
    this.mass = mass;
    this.im = 1 / mass;
    this.ii = 1 / inertia;
    this.reach = reach;
    this.place();
  }

  get size(): number {
    return this.lx.length;
  }
  place(): void {
    const c = Math.cos(this.a);
    const s = Math.sin(this.a);
    for (let i = 0; i < this.lx.length; i++) {
      this.wx[i] = this.x + c * this.lx[i]! - s * this.ly[i]!;
      this.wy[i] = this.y + s * this.lx[i]! + c * this.ly[i]!;
    }
  }
}

/** Reused, so that thousands of steps leave nothing to clean up. */
interface Contact {
  a: Body;
  /** What it touches: another body, or something on a mount, or the ground. */
  b: Body | null;
  m: Mount | null;
  ia: number;
  ib: number;
  /** From b to a. */
  nx: number;
  ny: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  grip: number;
  /** How fast what it touches runs along under it. */
  belt: number;
  /** How fast they should be going apart. */
  aim: number;
  kn: number;
  kt: number;
  pn: number;
  pt: number;
}

export interface Hit {
  /** How hard, as the speed at which they met. */
  force: number;
  x: number;
  y: number;
  body: Body;
  /** What was hit: a body, or a rail. */
  on: Body | Rail;
}

/** How many of these there are in one frame, which is a 60th of a second. */
export const STEPS = 8;
export const FRAME = 1 / 60;
const DT = FRAME / STEPS;
const ROUNDS = 5;
/** They may overlap by this much, so that what lies still keeps touching. */
const SLOP = 0.006;
const PUSH = 0.18;
const MOST_PUSH = 3.5;
/** Further below the ground than this, something is under it on purpose. */
const DEEP = 0.9;
/** Slower than this, nothing bounces. */
const SOFT = 1.2;

export class World {
  readonly bodies: Body[] = [];
  rails: Rail[] = [];
  readonly mounts: Mount[] = [];
  t = 0;
  /** Wind and the like. Called for every body, every step, and changes its speed. */
  blow: ((body: Body, dt: number) => unknown) | null = null;
  /** Every time two things meet faster than `SOFT`. */
  hit: ((hit: Hit) => void) | null = null;
  /** An egg touches something hot. */
  fried: ((egg: Body, rail: Rail, x: number, y: number) => void) | null = null;
  private pool: Contact[] = [];
  private used = 0;

  constructor(readonly gravity: number, private readonly grip: number) {}

  add(body: Body): Body {
    this.bodies.push(body);
    return body;
  }
  /** One 60th of a second. */
  frame(): void {
    for (let i = 0; i < STEPS; i++) this.step();
  }

  private step(): void {
    this.t += DT;
    for (const m of this.mounts) m.move(this.t, DT);
    for (const b of this.bodies) {
      if (b.gone || !b.im) continue;
      b.vy += this.gravity * DT;
      this.blow?.(b, DT);
    }
    this.used = 0;
    this.touch();
    for (let i = 0; i < ROUNDS; i++) for (let c = 0; c < this.used; c++) this.solve(this.pool[c]!);
    for (let c = 0; c < this.used; c++) {
      const k = this.pool[c]!;
      k.a.load[k.ia]! += k.pn;
      if (k.b) k.b.load[k.ib]! += k.pn;
    }
    for (const b of this.bodies) {
      if (b.gone) continue;
      b.x += b.vx * DT;
      b.y += b.vy * DT;
      b.a += b.w * DT;
      b.place();
    }
  }

  private contact(a: Body, ia: number, b: Body | null, ib: number, m: Mount | null, nx: number, ny: number, deep: number, px: number, py: number, grip: number, on: Body | Rail): void {
    const c = (this.pool[this.used] ??= {} as Contact);
    this.used++;
    c.a = a;
    c.b = b;
    c.m = m;
    c.ia = ia;
    c.ib = ib;
    c.nx = nx;
    c.ny = ny;
    c.ax = px - a.x;
    c.ay = py - a.y;
    c.bx = px - (b ?? m?.pose ?? { x: 0 }).x;
    c.by = py - (b ?? m?.pose ?? { y: 0 }).y;
    c.grip = grip * this.grip;
    c.belt = (on as Rail).belt ?? 0;
    c.pn = c.pt = 0;
    const an = c.ax * ny - c.ay * nx;
    const at = c.ax * nx + c.ay * ny;
    const bn = b ? c.bx * ny - c.by * nx : 0;
    const bt = b ? c.bx * nx + c.by * ny : 0;
    c.kn = 1 / (a.im + a.ii * an * an + (b ? b.im + b.ii * bn * bn : 0));
    c.kt = 1 / (a.im + a.ii * at * at + (b ? b.im + b.ii * bt * bt : 0));
    const o = b ?? m;
    const vn = (a.vx - a.w * c.ay - (o ? o.vx - o.w * c.by : 0)) * nx + (a.vy + a.w * c.ax - (o ? o.vy + o.w * c.bx : 0)) * ny;
    c.aim = Math.min(MOST_PUSH, (PUSH * Math.max(0, deep - SLOP)) / DT);
    if (vn < -SOFT) {
      c.aim = Math.max(c.aim, -vn * Math.max(a.bounce, b?.bounce ?? 0));
      this.hit?.({ force: -vn, x: px, y: py, body: a, on });
    }
  }

  private solve(c: Contact): void {
    const { a, b, nx, ny } = c;
    const o = b ?? c.m;
    let vx = a.vx - a.w * c.ay - (o ? o.vx - o.w * c.by : 0);
    let vy = a.vy + a.w * c.ax - (o ? o.vy + o.w * c.bx : 0);
    const pn = Math.max(0, c.pn + (c.aim - (vx * nx + vy * ny)) * c.kn);
    this.push(c, nx, ny, pn - c.pn);
    c.pn = pn;
    vx = a.vx - a.w * c.ay - (o ? o.vx - o.w * c.by : 0);
    vy = a.vy + a.w * c.ax - (o ? o.vy + o.w * c.bx : 0);
    const most = c.grip * c.pn;
    const pt = Math.max(-most, Math.min(most, c.pt - (-vx * ny + vy * nx - c.belt) * c.kt));
    this.push(c, -ny, nx, pt - c.pt);
    c.pt = pt;
  }
  private push({ a, b, ax, ay, bx, by }: Contact, dx: number, dy: number, p: number): void {
    const [x, y] = [dx * p, dy * p];
    a.vx += x * a.im;
    a.vy += y * a.im;
    a.w += (ax * y - ay * x) * a.ii;
    if (!b) return;
    b.vx -= x * b.im;
    b.vy -= y * b.im;
    b.w -= (bx * y - by * x) * b.ii;
  }

  private touch(): void {
    const { bodies } = this;
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i]!;
      if (a.gone) continue;
      if (a.im) for (const rail of this.rails) this.onRail(a, rail);
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j]!;
        if (b.gone || (!a.im && !b.im)) continue;
        const reach = a.reach + b.reach;
        if (Math.abs(a.x - b.x) < reach && Math.abs(a.y - b.y) < reach) this.onBody(a, b);
      }
    }
  }

  private onBody(a: Body, b: Body): void {
    // The one with more beads is looked through only where the other one is.
    if (a.size > b.size) return this.onBody(b, a);
    for (let i = 0; i < a.size; i++) {
      const [x, y, r] = [a.wx[i]!, a.wy[i]!, a.r[i]!];
      if (Math.abs(x - b.x) > b.reach + r || Math.abs(y - b.y) > b.reach + r) continue;
      for (let j = 0; j < b.size; j++) {
        const dx = x - b.wx[j]!;
        const both = r + b.r[j]!;
        if (dx > both || dx < -both) continue;
        const dy = y - b.wy[j]!;
        const d2 = dx * dx + dy * dy;
        if (d2 >= both * both || d2 < 1e-9) continue;
        const d = Math.sqrt(d2);
        const [nx, ny] = [dx / d, dy / d];
        this.contact(a, i, b, j, null, nx, ny, both - d, x - nx * r, y - ny * r, Math.min(a.grip, b.grip), b);
      }
    }
  }

  private onRail(a: Body, rail: Rail): void {
    const { mount } = rail;
    let [ax, ay, bx, by] = [rail.a.x, rail.a.y, rail.b.x, rail.b.y];
    if (mount) {
      const { x, y, a: turn } = mount.pose;
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      [ax, ay, bx, by] = [x + c * ax - s * ay, y + s * ax + c * ay, x + c * bx - s * by, y + s * bx + c * by];
    }
    const far = a.reach + rail.r + (rail.ground ? DEEP : 0);
    if (a.x + far < Math.min(ax, bx) || a.x - far > Math.max(ax, bx) || a.y + far < Math.min(ay, by) || a.y - far > Math.max(ay, by)) return;
    const [ux, uy] = [bx - ax, by - ay];
    const long = ux * ux + uy * uy;
    // What lies flat touches with all of its beads. The deepest one and both ends of it are enough.
    let deepest = -1, first = -1, last = -1;
    let most = 0, low = Infinity, high = -Infinity;
    for (let i = 0; i < a.size; i++) {
      const deep = this.depth(a.wx[i]!, a.wy[i]!, a.r[i]! + rail.r, ax, ay, ux, uy, long, rail.ground);
      if (deep <= 0) continue;
      const along = near.t;
      if (deep > most) [most, deepest] = [deep, i];
      if (along < low) [low, first] = [along, i];
      if (along > high) [high, last] = [along, i];
    }
    if (deepest < 0) return;
    const grip = a.grip * (rail.grip ?? 1);
    for (const i of first === last ? [deepest] : deepest === first || deepest === last ? [first, last] : [first, deepest, last]) {
      const [x, y, r] = [a.wx[i]!, a.wy[i]!, a.r[i]!];
      const deep = this.depth(x, y, r + rail.r, ax, ay, ux, uy, long, rail.ground);
      const [px, py] = [x - near.nx * r, y - near.ny * r];
      if (!rail.wet) this.contact(a, i, null, 0, mount ?? null, near.nx, near.ny, deep, px, py, grip, rail);
      if (rail.hot && a.kind === 'egg' && !a.gone) this.fried?.(a, rail, px, py);
    }
  }
  /** How deep a bead is in a rail, with the way out in `near`. */
  private depth(x: number, y: number, r: number, ax: number, ay: number, ux: number, uy: number, long: number, ground: boolean | undefined): number {
    const [px, py] = [x - ax, y - ay];
    const raw = (px * ux + py * uy) / long;
    near.t = raw;
    if (ground && raw >= 0 && raw <= 1) {
      const l = Math.sqrt(long);
      const [nx, ny] = [uy / l, -ux / l];
      const above = px * nx + py * ny;
      if (above >= r || above < -DEEP) return 0;
      near.nx = nx;
      near.ny = ny;
      return r - above;
    }
    const t = Math.max(0, Math.min(1, raw));
    const [dx, dy] = [px - ux * t, py - uy * t];
    const d2 = dx * dx + dy * dy;
    if (d2 >= r * r || d2 < 1e-9) return 0;
    const d = Math.sqrt(d2);
    near.nx = dx / d;
    near.ny = dy / d;
    return r - d;
  }
}
const near = { nx: 0, ny: 0, t: 0 };
