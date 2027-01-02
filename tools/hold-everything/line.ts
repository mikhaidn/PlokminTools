/** From a finger to something solid: a line with only so much ink, that can't go through things. Pure. */
import { EGG, LINE, ZONE, type Setup } from './jobs.ts';
import type { Body, Bead, Spot } from './world.ts';

/** x and y, one after the other. */
export type Line = number[];

/** A little air between a line and whatever was there first. */
const AIR = 0.03;
/** How far a pen goes at a time, so that it can't jump over anything. */
const STRIDE = 0.1;
/** Shorter than this, a line is a dot, and a dot holds nothing. */
export const SHORTEST = 0.3;

export const pointsOf = (line: Line): Spot[] => Array.from({ length: line.length >> 1 }, (_, i) => ({ x: line[i * 2]!, y: line[i * 2 + 1]! }));
export function lengthOf(line: Line): number {
  let sum = 0;
  for (let i = 2; i < line.length; i += 2) sum += Math.hypot(line[i]! - line[i - 2]!, line[i + 1]! - line[i - 1]!);
  return sum;
}

/** How much each of so many people gets. */
export const inkFor = (setup: Setup, people: number, feel: { ink: number; more: number }): number => (setup.ink * feel.ink * (1 + feel.more * (people - 1))) / people;

/** What is in the way at the start: rails as they are, and the eggs that are already there. */
export class Walls {
  private readonly rails: { ax: number; ay: number; bx: number; by: number; r: number; ground: boolean }[];
  private readonly eggs: Bead[];

  constructor(setup: Setup) {
    this.rails = setup.rails
      .filter((r) => !r.wet)
      .map(({ a, b, r, mount, ground = false }) => {
        const { x, y, a: turn } = mount?.look(0) ?? { x: 0, y: 0, a: 0 };
        const [c, s] = [Math.cos(turn), Math.sin(turn)];
        return { ax: x + c * a.x - s * a.y, ay: y + s * a.x + c * a.y, bx: x + c * b.x - s * b.y, by: y + s * b.x + c * b.y, r, ground };
      });
    this.eggs = setup.eggs.filter((e) => !e.at).flatMap((e) => EGG.map((b) => ({ x: e.x + Math.cos(e.a) * b.x - Math.sin(e.a) * b.y, y: e.y + Math.sin(e.a) * b.x + Math.cos(e.a) * b.y, r: b.r })));
    for (const h of setup.hail) if (!h.at) this.eggs.push(h);
  }

  /** The nearest place a line can be, or null when there is none nearby. */
  clear(to: Spot): Spot | null {
    let { x, y } = to;
    for (let tries = 0; tries < 6; tries++) {
      let free = true;
      x = Math.max(ZONE.x + LINE, Math.min(ZONE.x + ZONE.w - LINE, x));
      y = Math.max(ZONE.y + LINE, y);
      for (const b of this.eggs) {
        const [dx, dy] = [x - b.x, y - b.y];
        const d = Math.hypot(dx, dy) || 1e-6;
        const room = b.r + LINE + AIR;
        if (d >= room - 1e-6) continue;
        free = false;
        x = b.x + (dx / d) * room;
        y = b.y + (dy / d) * room;
      }
      for (const { ax, ay, bx, by, r, ground } of this.rails) {
        const [ux, uy] = [bx - ax, by - ay];
        const long = ux * ux + uy * uy;
        const raw = ((x - ax) * ux + (y - ay) * uy) / long;
        const room = r + LINE + AIR;
        if (ground && raw >= 0 && raw <= 1) {
          const l = Math.sqrt(long);
          const above = ((x - ax) * uy - (y - ay) * ux) / l;
          if (above >= room - 1e-6) continue;
          free = false;
          x += (uy / l) * (room - above);
          y -= (ux / l) * (room - above);
          continue;
        }
        const t = Math.max(0, Math.min(1, raw));
        const [dx, dy] = [x - ax - ux * t, y - ay - uy * t];
        const d = Math.hypot(dx, dy) || 1e-6;
        if (d >= room - 1e-6) continue;
        free = false;
        x = ax + ux * t + (dx / d) * room;
        y = ay + uy * t + (dy / d) * room;
      }
      if (free) return { x, y };
    }
    return null;
  }
}

/** One person's pen. It follows the finger, slides along what is in the way, and runs out. */
export class Pen {
  line: Line = [];
  used = 0;

  constructor(private readonly walls: Walls, readonly ink: number) {}

  get left(): number {
    return Math.max(0, 1 - this.used / this.ink);
  }
  /** A new line, with all of the ink again. */
  down(at: Spot): void {
    const from = this.walls.clear(at);
    this.line = from ? [from.x, from.y] : [];
    this.used = 0;
  }
  move(to: Spot): void {
    if (!this.line.length) return this.down(to);
    for (let strides = 0; strides < 400 && this.used < this.ink; strides++) {
      const [x, y] = this.line.slice(-2) as [number, number];
      const [dx, dy] = [to.x - x, to.y - y];
      const d = Math.hypot(dx, dy);
      if (d < 0.02) return;
      const far = Math.min(1, STRIDE / d);
      const next = this.walls.clear({ x: x + dx * far, y: y + dy * far });
      if (!next) return;
      const went = Math.hypot(next.x - x, next.y - y);
      // Pushed back to where it was, or to the other side of something.
      if (went < 0.015 || went > STRIDE * 2.5 || Math.hypot(to.x - next.x, to.y - next.y) > d + 0.02) return;
      this.used += went;
      this.line.push(next.x, next.y);
    }
  }
}

const TIDY = 0.02;
/** Without the points that a straight line would go through anyway, and rounded, for sending. */
export function tidy(line: Line): Line {
  const pts = pointsOf(line);
  const keep = new Set([0, pts.length - 1]);
  const look = (from: number, to: number): void => {
    let [worst, at] = [TIDY, -1];
    const [a, b] = [pts[from]!, pts[to]!];
    const [ux, uy] = [b.x - a.x, b.y - a.y];
    const long = ux * ux + uy * uy || 1e-9;
    for (let i = from + 1; i < to; i++) {
      const p = pts[i]!;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * ux + (p.y - a.y) * uy) / long));
      const d = Math.hypot(p.x - a.x - ux * t, p.y - a.y - uy * t);
      if (d > worst) [worst, at] = [d, i];
    }
    if (at < 0) return;
    keep.add(at);
    look(from, at);
    look(at, to);
  };
  if (pts.length > 2) look(0, pts.length - 1);
  return pts.filter((_, i) => keep.has(i)).flatMap((p) => [Math.round(p.x * 100) / 100, Math.round(p.y * 100) / 100]);
}

/** How far apart the beads of a line are. Near enough that it rolls like something smooth. */
const APART = 0.15;
export function beadsOf(line: Line): Bead[] {
  const pts = pointsOf(line);
  if (!pts.length) return [];
  const beads: Bead[] = [{ ...pts[0]!, r: LINE }];
  let over = 0;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1]!, pts[i]!];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    for (let at = APART - over; at <= d; at += APART) {
      beads.push({ x: a.x + ((b.x - a.x) * at) / d, y: a.y + ((b.y - a.y) * at) / d, r: LINE });
    }
    over = (over + d) % APART;
  }
  return beads;
}

/** A place where two lines stuck together. */
export interface Joint {
  a: Spot;
  b: Spot;
  /** One of the two lines. */
  line: number;
}
/** Which lines hang together, and where. `groups` has the places in `lines`. */
export function join(lines: readonly (readonly Bead[])[], glue: number): { groups: number[][]; joints: Joint[] } {
  const root = lines.map((_, i) => i);
  const find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i]!)));
  const joints: Joint[] = [];
  for (let i = 0; i < lines.length; i++)
    for (let j = i + 1; j < lines.length; j++) {
      // Every place where they come close, and not only the closest one: two lines can hold each other in two places.
      let best: (Joint & { d: number; at: number }) | null = null;
      for (const [at, a] of lines[i]!.entries()) {
        let [d, to] = [Infinity, null as Bead | null];
        for (const b of lines[j]!) {
          const away = Math.hypot(a.x - b.x, a.y - b.y);
          if (away < d) [d, to] = [away, b];
        }
        if (best && at - best.at > 5) {
          joints.push({ a: best.a, b: best.b, line: i });
          best = null;
        }
        if (to && d <= glue && (!best || d < best.d)) best = { a, b: to, d, at, line: i };
      }
      if (best) joints.push({ a: best.a, b: best.b, line: i });
      if (joints.length && lines[i]!.some((a) => lines[j]!.some((b) => Math.hypot(a.x - b.x, a.y - b.y) <= glue))) root[find(j)] = find(i);
    }
  const groups = new Map<number, number[]>();
  lines.forEach((l, i) => l.length && groups.set(find(i), [...(groups.get(find(i)) ?? []), i]));
  return { groups: [...groups.values()], joints };
}
/** Glue is solid too. */
export function gap({ a, b }: Joint): Bead[] {
  const d = Math.hypot(b.x - a.x, b.y - a.y);
  const many = Math.ceil(d / APART) - 1;
  return Array.from({ length: Math.max(0, many) }, (_, i) => ({ x: a.x + ((b.x - a.x) * (i + 1)) / (many + 1), y: a.y + ((b.y - a.y) * (i + 1)) / (many + 1), r: LINE }));
}
export type { Body };
