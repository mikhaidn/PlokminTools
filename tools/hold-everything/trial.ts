/** What happens when everybody has let go: all of it, worked out before anybody sees it. Pure. */
import type { Feel } from './feel.ts';
import { dice, EGG, type Setup } from './jobs.ts';
import { beadsOf, gap, join, lengthOf, SHORTEST, type Joint, type Line } from './line.ts';
import { Body, FRAME, World, type Kind, type Rail, type Spot } from './world.ts';

/** Something that moved, and where it was in every frame: x, y and a, one after the other. */
export interface Actor {
  kind: Kind;
  /** Where it was to begin with, as its lines and beads have it. */
  x0: number;
  y0: number;
  /** The frame it is there from. */
  from: number;
  poses: number[];
  r: number;
  /** Which lines it is made of. */
  lines: number[];
}
export type Happening =
  | { at: number; kind: 'bump'; force: number; x: number; y: number; who: Kind; on: Kind | 'rail' }
  | { at: number; kind: 'fried'; x: number; y: number; egg: number; rail: number; last: boolean }
  | { at: number; kind: 'done'; ok: boolean };

export interface Take {
  setup: Setup;
  lines: readonly Line[];
  actors: Actor[];
  /** The ones that are eggs, in the order of the setup. */
  eggs: number[];
  joints: Joint[];
  happened: Happening[];
  frames: number;
  /** When it was decided, as a frame. */
  decided: number;
  ok: boolean;
  saved: number;
  /** How much each line carried, next to all of them. They add up to 1, or are all 0. */
  carried: number[];
  /** Whether each line was stuck to any other. */
  stuck: boolean[];
}

/** Goes on for this long after it is decided, so that everybody sees what became of it. */
const AFTER = { ok: 48, lost: 84 };
/** What air does: to something one unit across, at one unit a second. */
const AIR = 0.62;
/** How much of it turns things, where it catches them on one side. */
const ACROSS = 0.3;
/** Loads count from here on, so that it isn't only about who was under the egg when it dropped. */
const HAIL_WEIGHT = 2.2;

/** What soup carries, and how it slows things down, for each unit of a line that is under. */
const LIFT = 1;
const THICK = 1.1;

/** Everything that catches the wind, as seen from where the wind comes from: each strip counts once. */
function drag(body: Body, dt: number, seen: Float64Array, wind: number): void {
  const v = Math.hypot(body.vx - wind, body.vy);
  if (v < 0.05) return;
  const [ux, uy] = [(body.vx - wind) / v, body.vy / v];
  const strips = seen.length;
  const wide = ACROSS;
  seen.fill(-Infinity);
  // Who is in front.
  for (let i = 0; i < body.size; i++) {
    const [x, y] = [body.wx[i]! - body.x, body.wy[i]! - body.y];
    const strip = Math.floor((-x * uy + y * ux) / wide) + (strips >> 1);
    if (strip >= 0 && strip < strips) seen[strip] = Math.max(seen[strip]!, x * ux + y * uy);
  }
  for (let s = 0; s < strips; s++) {
    if (seen[s] === -Infinity) continue;
    const across = (s - (strips >> 1) + 0.5) * wide;
    const ahead = seen[s]!;
    const [px, py] = [ahead * ux - across * uy, ahead * uy + across * ux];
    const [vx, vy] = [body.vx - wind - body.w * py, body.vy + body.w * px];
    const fast = Math.hypot(vx, vy);
    const f = -AIR * wide * fast * dt;
    const [jx, jy] = [f * vx, f * vy];
    body.vx += jx * body.im;
    body.vy += jy * body.im;
    body.w += (px * jy - py * jx) * body.ii;
  }
  body.w *= 1 - 0.6 * dt;
}

/** What is under is pushed up, wherever it is under. */
function float(body: Body, dt: number, gravity: number, each: number, level: (x: number) => number): void {
  for (let i = 0; i < body.size; i++) {
    const [x, y, r] = [body.wx[i]!, body.wy[i]!, body.r[i]!];
    const under = Math.min(1, Math.max(0, (y - level(x)) / (2 * r) + 0.5));
    if (!under) continue;
    const [px, py] = [x - body.x, y - body.y];
    const jx = -THICK * each * under * (body.vx - body.w * py) * dt;
    const jy = -each * under * (LIFT * gravity + THICK * (body.vy + body.w * px)) * dt;
    body.vx += jx * body.im;
    body.vy += jy * body.im;
    body.w += (px * jy - py * jx) * body.ii;
  }
}
/** Where the surface of something wet is. */
export const surface = ({ a, mount }: Rail, t: number | null) => {
  const m = (t === null ? mount?.pose : mount?.look(t)) ?? { x: 0, y: 0, a: 0 };
  const slope = Math.tan(m.a);
  return (x: number): number => a.y + m.y + slope * (x - m.x);
};

/** Goes frame by frame, so that whoever draws something meanwhile can stop in between. */
export function* playOut(setup: Setup, lines: readonly Line[], feel: Feel): Generator<void, Take> {
  const world = new World(feel.gravity, feel.grip);
  world.rails = setup.rails;
  world.mounts.push(...setup.mounts);
  for (const m of setup.mounts) m.move(0, 1);
  const roll = dice(setup.seed ^ 0x51ed);

  const beads = lines.map((l) => (lengthOf(l) >= SHORTEST ? beadsOf(l) : []));
  const { groups, joints } = join(beads, feel.glue);
  const actors: Actor[] = [];
  const bodies: Body[] = [];
  const put = (body: Body, from: number, r: number, of: number[] = []): number => {
    world.add(body);
    bodies.push(body);
    return actors.push({ kind: body.kind, x0: body.x0, y0: body.y0, from, poses: [], r, lines: of }) - 1;
  };
  const owners: number[][] = [];
  for (const group of groups) {
    const mine = group.flatMap((i) => beads[i]!);
    owners.push(group.flatMap((i) => beads[i]!.map(() => i)));
    const glued = joints.filter((j) => mine.includes(j.a as never)).flatMap(gap);
    put(new Body('line', [...mine, ...glued], Math.max(0.05, group.reduce((sum, i) => sum + lengthOf(lines[i]!), 0) * feel.weight)), 0, 0, group);
  }

  const happened: Happening[] = [];
  const eggs: number[] = [];
  const state: ('waiting' | 'there' | 'fried')[] = setup.eggs.map(() => 'waiting');
  let frame = 0;
  const falling: { body: Body; rail: number; x: number; y: number }[] = [];
  world.fried = (body, rail, x, y) => {
    if (body.gone) return;
    body.gone = true;
    falling.push({ body, rail: setup.rails.indexOf(rail), x, y });
  };
  world.hit = ({ force, x, y, body, on }) => {
    if (force > 1.8) happened.push({ at: frame, kind: 'bump', force, x, y, who: body.kind, on: on instanceof Body ? on.kind : 'rail' });
  };
  const strips = new Float64Array(80);
  const { wind } = setup;
  if (setup.air || wind) world.blow = (body, dt) => drag(body, dt, strips, wind?.(world.t) ?? 0);
  const soup = setup.rails.find((r) => r.wet);
  if (setup.floats && soup) world.blow = (body, dt) => body.kind === 'line' && float(body, dt, feel.gravity, body.mass / feel.weight / body.size, surface(soup, null));

  let decided = -1;
  let ok = false;
  const most = Math.round(setup.seconds / FRAME);
  const hail = [...setup.hail];
  for (; ; frame++) {
    setup.eggs.forEach((e, i) => {
      if (state[i] !== 'waiting' || e.at > frame * FRAME) return;
      state[i] = 'there';
      const body = new Body('egg', EGG.map((b) => ({ x: e.x + b.x, y: e.y + b.y, r: b.r })), 1, 1, 0.1);
      body.a = e.a;
      // It turns about its own middle, which isn't quite where it is said to be.
      const [ox, oy] = [body.x0 - e.x, body.y0 - e.y];
      body.x = e.x + Math.cos(e.a) * ox - Math.sin(e.a) * oy;
      body.y = e.y + Math.sin(e.a) * ox + Math.cos(e.a) * oy;
      [body.vx, body.vy] = [e.vx, e.vy];
      if (e.at) body.w = 4 * (roll() - 0.5);
      body.place();
      eggs[i] = put(body, frame, 0);
    });
    while (hail.length && hail[0]!.at <= frame * FRAME) {
      const h = hail.shift()!;
      const body = new Body('hail', [{ x: h.x, y: h.y, r: h.r }], HAIL_WEIGHT * Math.PI * h.r * h.r, 0.6, 0.25);
      if (h.at) body.vy = 4;
      put(body, frame, h.r);
    }
    // Rails on a mount that is waiting for its time stand still.
    actors.forEach(({ poses }, i) => {
      const b = bodies[i]!;
      poses.push(b.x, b.y, b.a);
    });
    const left = () => state.filter((s) => s !== 'fried').length;
    for (const { body, rail, x, y } of falling.splice(0)) {
      const i = eggs.indexOf(bodies.indexOf(body));
      state[i] = 'fried';
      happened.push({ at: frame, kind: 'fried', egg: i, x, y, rail, last: decided < 0 && left() < setup.need });
    }
    if (decided < 0) {
      if (left() < setup.need) decided = frame;
      else if (frame >= most) [decided, ok] = [frame, true];
      if (decided >= 0) happened.push({ at: frame, kind: 'done', ok });
    } else if (frame >= decided + (ok ? AFTER.ok : AFTER.lost)) break;
    // Once the timer has rung, nothing can happen to it any more.
    if (!ok) world.frame();
    if (frame % 6 === 5) yield;
  }

  const carried = lines.map(() => 0);
  owners.forEach((of, g) => of.forEach((i, bead) => (carried[i]! += bodies[g]!.load[bead]!)));
  const all = carried.reduce((a, b) => a + b, 0);
  return {
    setup, lines, actors, eggs, joints, happened, frames: frame + 1, decided, ok, saved: state.filter((s) => s === 'there').length,
    carried: carried.map((c) => (all ? c / all : 0)), stuck: lines.map((_, i) => groups.some((g) => g.length > 1 && g.includes(i))),
  };
}
export function play(setup: Setup, lines: readonly Line[], feel: Feel): Take {
  const going = playOut(setup, lines, feel);
  for (;;) {
    const next = going.next();
    if (next.done) return next.value;
  }
}
/** Where something is at any time, between two frames too. Null before it is there. */
export function poseAt({ from, poses }: Actor, frame: number): (Spot & { a: number }) | null {
  const at = frame - from;
  if (at < 0) return null;
  const last = poses.length / 3 - 1;
  const i = Math.min(last, Math.floor(at));
  const j = Math.min(last, i + 1);
  const t = Math.min(1, at - i);
  const mix = (k: number) => poses[i * 3 + k]! + (poses[j * 3 + k]! - poses[i * 3 + k]!) * (i === last ? 0 : t);
  return { x: mix(0), y: mix(1), a: mix(2) };
}
