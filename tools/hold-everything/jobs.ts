/** The jobs. In each, an egg is about to touch something hot, and a few lines can prevent it. Pure: a job, a level and a seed are all a phone needs to show the same one. */
import { Mount, type Pose, type Rail, type Spot } from './world.ts';

export const JOBS = ['bridge', 'roof', 'table', 'catch', 'half', 'belt', 'stand', 'hill', 'twins', 'melon', 'hook', 'fall', 'draught', 'boat'] as const;
export type JobId = (typeof JOBS)[number];

/** Half as thick as a line is. */
export const LINE = 0.15;
/** What an egg is made of, seen from its middle. */
export const EGG = [{ x: 0, y: 0.08, r: 0.42 }, { x: 0, y: -0.2, r: 0.33 }] as const;
export const EGG_REACH = 0.55;
/** Everybody draws inside this. The floor is at 0, and up is less. */
export const ZONE = { x: -5, y: -10.4, w: 10, h: 10.4 } as const;

export interface EggStart extends Spot {
  vx: number;
  vy: number;
  /** When it arrives, in seconds. */
  at: number;
  a: number;
}
export interface Stone extends Spot {
  at: number;
  r: number;
}
/** Larger than this, it isn't a hailstone. It is a melon. */
export const MELON = 0.6;

/** One job, as it is this time. */
export interface Setup {
  id: JobId;
  level: number;
  seed: number;
  /** Everything is the other way round. */
  flip: boolean;
  rails: Rail[];
  mounts: Mount[];
  eggs: EggStart[];
  /** How many of them have to make it. */
  need: number;
  /** When the timer rings. */
  seconds: number;
  hail: Stone[];
  /** Slows down whatever falls through it. */
  air: boolean;
  /** How fast the air goes, to the right, at any time. */
  wind: ((t: number) => number) | null;
  /** Lines float in the soup. */
  floats: boolean;
  /** How long all lines may be together, for one person. */
  ink: number;
  /** Where the hot part is, if it moves: for whoever draws it. */
  tide: Mount | null;
}

/** The same numbers every time, for the same seed. */
export function dice(seed: number): () => number {
  let s = (seed ^ 0x9e3779b9) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rail = (ax: number, ay: number, bx: number, by: number, more: Partial<Rail> = {}): Rail => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, r: 0.14, ...more });
const ground = (ax: number, ay: number, bx: number, by: number, more: Partial<Rail> = {}): Rail => rail(ax, ay, bx, by, { r: 0, ground: true, ...more });
const FAR = 40;
const stove = (): Rail => ground(-FAR, 0, FAR, 0, { hot: true });
/** It doesn't hold anything up. */
const soup = (): Rail => rail(-FAR, -0.3, FAR, -0.3, { r: 0.02, hot: true, wet: true });
const egg = (x: number, y: number, more: Partial<EggStart> = {}): EggStart => ({ x, y, vx: 0, vy: 0, at: 0, a: 0, ...more });
/** From 0 to 1 and not further, slowly at both ends. */
const ease = (v: number): number => {
  const t = Math.max(0, Math.min(1, v));
  return t * t * (3 - 2 * t);
};

/** How rough it is at each level, from 1. */
export const roughness = (level: number): number => 0.75 + 0.11 * level;

const MAKE: Record<JobId, (much: number, roll: () => number) => Partial<Setup> & Pick<Setup, 'rails' | 'eggs' | 'ink' | 'seconds'>> = {
  // It rolls off one worktop, and the other one is over there.
  bridge: (much, roll) => {
    const gap = 3.9 + 1.1 * much + roll() * 0.6;
    const [left, right] = [-gap / 2, gap / 2];
    const [high, low] = [-5.4 - roll() * 0.8, -4.1 - roll() * 0.5];
    return {
      rails: [stove(), rail(left - 9, high - 2.4, left, high, { grip: 0.3 }), rail(right, low, right + 3.2, low + 0.35), rail(right + 3.2, low + 0.35, right + 4.1, low - 1.2)],
      eggs: [egg(left - 1.75, high - 1.16, { a: 1.3, vx: 1 })], ink: 8 + gap * 0.5, seconds: 7,
    };
  },
  // It sits in its cup, and then the sky falls on it.
  roof: (much, roll) => ({
    rails: [stove(), rail(0, 0, 0, -1.9), rail(-0.5, -2.06, 0, -1.96, { r: 0.1 }), rail(0, -1.96, 0.5, -2.06, { r: 0.1 })],
    eggs: [egg(0, -2.62)], ink: 15, seconds: 9,
    hail: Array.from({ length: Math.round(22 * much) }, (_, i) => ({ at: 0.7 + (7.4 * i) / Math.round(22 * much), x: (i % 3 ? 3.4 : 0.6) * (roll() * 2 - 1), y: -14, r: 0.2 + 0.22 * roll() * much })),
  }),
  // The table has only one leg.
  table: (much, roll) => {
    const side = roll() < 0.5 ? 1 : -1;
    const lean = (t: number) => side * 0.5 * much * ease(t / 7) * Math.sin(1.05 * t);
    const top = new Mount((t) => ({ x: 0, y: -2.6, a: lean(t) }));
    return { rails: [stove(), rail(0, 0, 0, -2.4), rail(-2.7, 0, 2.7, 0, { mount: top, r: 0.16 })], mounts: [top], eggs: [egg(0, -3.25, { a: 1.5 })], ink: 13, seconds: 10 };
  },
  // Three of them, over the counter.
  catch: (much, roll) => ({
    rails: [stove()],
    eggs: [0, 1, 2].map((i) => egg(-9, -6.5, { at: 0.5 + i * 1.5, vx: 7.1 + 1.5 * ((i * 2) % 3) * 0.5 * much + roll() * 0.5, vy: -5.2, a: roll() * 6 })), need: 2, ink: 17, seconds: 8,
  }),
  // There is a rail on the wall. It wasn't put up very well.
  hook: (much) => {
    const bar = new Mount((t) => ({ x: -5.2, y: -7.9, a: 0.38 * much * ease((t - 1) / 8) + (t > 1 ? 0.018 * much * Math.sin(t * 17) * ease((t - 1) / 3) : 0) }));
    return { rails: [soup(), rail(0, 0, 5.4, 0, { mount: bar })], mounts: [bar], eggs: [egg(-1.5, -4.4)], ink: 15, seconds: 10 };
  },
  // The soup is coming to the boil, and up.
  stand: (much, roll) => {
    const top = 3.5 + 0.9 * much;
    const tide = new Mount((t) => ({ x: 0, y: 0.4 - (top + 0.4) * ease((t - 0.6) / 5.5), a: 0 }));
    return {
      rails: [ground(-FAR, 0, FAR, 0), rail(-FAR, 0, FAR, 0, { mount: tide, r: 0.02, hot: true, wet: true })], mounts: [tide], tide,
      eggs: [egg(roll() * 2 - 1, -top - 1.9)], ink: 19, seconds: 9,
    };
  },
  // Downhill, in whatever you put around it. Somebody has buttered it, so staying there isn't one of the choices.
  hill: (much, roll) => {
    const turns: Spot[] = [{ x: -30, y: -12.8 }, { x: 2, y: -1.1 }];
    const kind = Math.floor(roll() * 3);
    let { x, y } = turns[1]!;
    for (let i = 0; i < 26; i++) {
      if (kind === 0) turns.push({ x: (x += 2.8), y: (y += 0.75) }, { x: (x += 0.25), y: (y += 0.35 + 0.4 * much) });
      else if (kind === 1) turns.push({ x: (x += 2.5), y: (y += 1.35 + 0.2 * much) }, { x: (x += 1.2), y: (y -= 0.25 * much) });
      else turns.push({ x: (x += 3.1), y: (y += 0.7 + ((i * 2) % 3) * 0.55 * much) });
    }
    turns.push({ x: x + 60, y: y + 6 });
    const slope = turns.slice(1).map((to, i) => ground(turns[i]!.x, turns[i]!.y, to.x, to.y, { hot: true, grip: 0.3 }));
    return { rails: slope, eggs: [egg(-1.2, -5.2, { a: 1.5 })], ink: 17, seconds: 9 };
  },
  // It is a long way down.
  fall: (much) => {
    const deep = 20 + 4 * much;
    return { rails: [ground(-FAR, deep, FAR, deep, { hot: true })], eggs: [egg(0, -4)], ink: 18, seconds: 10, air: true };
  },
  // Each on a shelf of its own, and both shelves are on their way out.
  twins: (much, roll) => {
    const shelf = (side: number, y: number, from: number) => new Mount((t) => ({ x: side * (2.5 + 9 * ease((t - from) / (2.6 / much))), y, a: 0 }));
    const [left, right] = [shelf(-1, -3.4 - roll() * 0.9, 0.6), shelf(1, -2.9 - roll() * 1.6, 1.3 + roll() * 0.8)];
    const on = (mount: Mount) => rail(-0.9, 0, 0.9, 0, { mount, grip: 0.5 });
    return { rails: [stove(), on(left), on(right)], mounts: [left, right], eggs: [left, right].map((m) => egg(m.look(0).x, m.look(0).y - 0.64)), ink: 19, seconds: 8 };
  },
  // The whole box, one after the other.
  half: (much, roll) => {
    const wide = 2.2 + 0.9 * much;
    return { rails: [stove()], eggs: Array.from({ length: 6 }, (_, i) => egg((((i * 5) % 6) / 2.5 - 1) * wide + (roll() - 0.5) * 0.8, -12, { at: 0.5 + i * (1.05 - 0.2 * much), vy: 2, a: roll() * 6 })), need: 5, ink: 15, seconds: 9 };
  },
  // It is carried along, and then it isn't.
  belt: (much, roll) => {
    const end = 0.9 + roll() * 0.8;
    const y = -3.1 - roll() * 0.9;
    return { rails: [stove(), rail(-4.7, y, end, y, { r: 0.24, belt: 1.5 + 1.6 * much }), rail(-3.6, 0, -3.6, y + 0.4), rail(end - 1.2, 0, end - 1.2, y + 0.4)], eggs: [egg(-3.9, y - 0.75)], ink: 11, seconds: 8 };
  },
  // It was on the top shelf.
  melon: (much, roll) => {
    const [y, r] = [-2.9 - roll() * 0.4, 0.62 + 0.22 * much];
    const top = y - 2.2 - 1.3 * much;
    const [from, to] = [{ x: -5.6, y: top }, { x: -2.3, y }];
    const long = Math.hypot(to.x - from.x, to.y - from.y);
    const off = r + 0.16;
    return {
      rails: [stove(), rail(from.x, from.y, to.x, to.y), rail(to.x, to.y, 3.3, y), rail(-1.8, 0, -1.8, y + 0.3), rail(2.6, 0, 2.6, y + 0.3)],
      hail: [{ at: 0, x: -4.5 + (off * (to.y - from.y)) / long, y: top + ((to.y - from.y) * 1.1) / 3.3 - (off * 3.3) / long, r }],
      eggs: [egg(1.3 + roll() * 0.8, y - 0.64)], ink: 13, seconds: 8,
    };
  },
  // Somebody has opened a window.
  draught: (much, roll) => {
    const y = -3.6 - roll() * 1.2;
    return { rails: [stove(), rail(-1.3, y, 1.3, y)], eggs: [egg(0, y - 0.64)], ink: 14, seconds: 9, wind: (t) => 7.5 * much * ease((t - 0.8) / 0.8) * (0.72 + 0.28 * Math.sin(t * 2.3)) };
  },
  // It can't swim.
  boat: (much) => {
    const sea = new Mount((t) => ({ x: 0, y: -2.2 + 0.22 * much * Math.sin(1.7 * t), a: 0.1 * much * ease(t / 2.5) * Math.sin(1.25 * t) }));
    return { rails: [ground(-FAR, 0, FAR, 0), rail(-FAR, 0, FAR, 0, { mount: sea, r: 0.02, hot: true, wet: true })], mounts: [sea], eggs: [egg(0, -4.7)], ink: 20, seconds: 10, floats: true };
  },
};

const turned = (s: Spot): Spot => ({ x: -s.x, y: s.y });

/** `flip` is part of the seed, and turns everything round. */
export function setUp(id: JobId, level: number, seed: number, trouble = 1): Setup {
  const roll = dice(seed);
  const flip = id !== 'hill' && roll() < 0.5;
  const made = MAKE[id](roughness(level) * trouble, roll);
  const full: Setup = { id, level, seed, flip, mounts: [], need: made.eggs.length, hail: [], air: false, wind: null, floats: false, tide: null, ...made };
  if (!flip) return full;
  const mounts = full.mounts.map((m) => new Mount((t) => mirror(m.look(t))));
  return {
    ...full, mounts, tide: full.tide && mounts[full.mounts.indexOf(full.tide)]!,
    // A rail of the ground has its top on the left, so it has to go the other way too.
    rails: full.rails.map((r) => ({ ...r, a: turned(r.ground ? r.b : r.a), b: turned(r.ground ? r.a : r.b), ...(r.belt ? { belt: -r.belt } : {}), ...(r.mount ? { mount: mounts[full.mounts.indexOf(r.mount)]! } : {}) })),
    eggs: full.eggs.map((e) => ({ ...e, x: -e.x, vx: -e.vx, a: -e.a })),
    hail: full.hail.map((h) => ({ ...h, x: -h.x })),
    wind: full.wind && ((t) => -full.wind!(t)),
  };
}
const mirror = (p: Pose): Pose => ({ x: -p.x, y: p.y, a: -p.a });
