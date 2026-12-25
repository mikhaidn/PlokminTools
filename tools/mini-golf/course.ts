/**
 * The nine holes, as plain shapes: a kerb around each, how high the green is, and what is in the
 * way. Pure, and in metres seen from the tee: x right, z ahead, y up.
 */
export type P2 = readonly [x: number, z: number];

export interface Post {
  at: P2;
  r: number;
}

/** A gate through a windmill. A blade fills it whenever one points straight down. */
export interface Mill {
  /** Where the gate is, on the side of the tee, and how wide. */
  at: P2;
  gate: number;
  depth: number;
}

export interface Hole {
  name: string;
  /** One line before the first putt. */
  about: string;
  par: number;
  tee: P2;
  cup: P2;
  /** The kerb, corner by corner. */
  outline: readonly P2[];
  /** Solid things standing on the green, each convex. */
  blocks: readonly (readonly P2[])[];
  posts: readonly Post[];
  mill?: Mill;
  height(x: number, z: number): number;
  water?(x: number, z: number): boolean;
  sand?(x: number, z: number): boolean;
  /** Where to look when the cup is around a corner, from tee to cup. */
  way: readonly P2[];
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
/** From 0 at `a` to 1 at `b`, level at both ends. */
const ramp = (v: number, a: number, b: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const flat = () => 0;
const box = (x0: number, z0: number, x1: number, z1: number): P2[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const arc = (x: number, z: number, r: number, from: number, to: number, steps: number): P2[] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const a = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
    return [x + r * Math.sin(a), z + r * Math.cos(a)];
  });
const plain = { blocks: [], posts: [], way: [], height: flat };

const VOLCANO: P2 = [0, 5.1];
const BOWL: P2 = [0, 4.3];

export const HOLES: readonly Hole[] = [
  {
    ...plain,
    name: 'The Welcome Mat', about: 'Straight on, over one small hump.', par: 2,
    tee: [0, 0.7], cup: [0, 5.1], outline: box(-0.8, 0, 0.8, 6),
    height: (_, z) => 0.1 * Math.exp(-(((z - 2.9) / 0.6) ** 2)),
  },
  {
    ...plain,
    name: 'The Elbow', about: 'Bounce it off the slanted kerb.', par: 2,
    tee: [0, 0.7], cup: [3.3, 4], outline: [[-0.75, 0], [0.75, 0], [0.75, 3.2], [4.2, 3.2], [4.2, 4.8], [0.35, 4.8], [-0.75, 3.7]],
    way: [[0, 3.9]],
  },
  {
    ...plain,
    name: 'The Upstairs', about: 'Hit it hard enough, or it comes back.', par: 3,
    tee: [0, 0.7], cup: [0.3, 5.9], outline: box(-0.8, 0, 0.8, 6.8),
    height: (_, z) => 0.28 * ramp(z, 2.4, 3.8),
  },
  {
    ...plain,
    name: 'The Windmill', about: 'Wait for the gap between two blades.', par: 3,
    tee: [0, 0.7], cup: [0.15, 5.9], outline: box(-0.9, 0, 0.9, 6.8),
    blocks: [box(-0.9, 3.4, -0.2, 4), box(0.2, 3.4, 0.9, 4)],
    mill: { at: [0, 3.4], gate: 0.4, depth: 0.6 },
    way: [[0, 3], [0, 4.4]],
  },
  {
    ...plain,
    name: 'The Soup Bowl', about: 'Everything rolls to the middle, nearly.', par: 2,
    tee: [0, 0.7], cup: BOWL, outline: [[-0.7, 0], [0.7, 0], ...arc(...BOWL, 1.6, 154, -154, 28)],
    height: (x, z) => 0.2 * Math.min(ramp(z, 0.9, 2.5), clamp((Math.hypot(x - BOWL[0], z - BOWL[1]) / 1.6) ** 2)),
  },
  {
    ...plain,
    name: 'The Duck Pond', about: 'Over the bridge, or the long way round.', par: 3,
    tee: [-0.45, 0.7], cup: [0.4, 6.1], outline: box(-1.35, 0, 1.35, 7),
    water: (x, z) => Math.abs(x) > 0.27 && (x / 0.92) ** 2 + ((z - 3.5) / 1.1) ** 2 < 1,
    way: [[0, 2.2], [0, 4.8]],
  },
  {
    ...plain,
    name: 'The Lean', about: 'The whole green tips to the left.', par: 3,
    tee: [0, 0.7], cup: [0.1, 5.8], outline: box(-1, 0, 1, 6.7),
    height: (x, z) => 0.095 * (x + 1) * ramp(z, 1, 2) * (1 - ramp(z, 4.4, 5.3)),
    sand: (x, z) => ((x + 0.85) / 0.45) ** 2 + ((z - 3.9) / 0.8) ** 2 < 1,
  },
  {
    ...plain,
    name: 'The Pinball', about: 'Seven springy posts. Good luck.', par: 3,
    tee: [0, 0.7], cup: [0, 5.6], outline: box(-1.2, 0, 1.2, 6.5),
    posts: [[-0.6, 2.2], [0, 2.2], [0.6, 2.2], [-0.9, 3], [-0.3, 3], [0.3, 3], [0.9, 3]].map(([x, z]) => ({ at: [x!, z!], r: 0.1 })),
  },
  {
    ...plain,
    name: 'The Volcano', about: 'Up the side and into the crater.', par: 4,
    tee: [0, 0.7], cup: VOLCANO, outline: [[-0.75, 0], [0.75, 0], [0.75, 2.4], [1.7, 3.4], [1.7, 6.9], [-1.7, 6.9], [-1.7, 3.4], [-0.75, 2.4]],
    height: (x, z) => {
      const r = Math.hypot(x - VOLCANO[0], z - VOLCANO[1]);
      return 0.3 * (1 - ramp(r, 0.4, 1.3)) - 0.06 * (1 - ramp(r, 0.12, 0.4));
    },
    sand: (x, z) => Math.hypot(Math.abs(x) - 1.7, z - 6.9) < 0.75,
  },
];

export interface Segment {
  a: P2;
  b: P2;
}

const loop = (points: readonly P2[]): Segment[] => points.map((a, i) => ({ a, b: points[(i + 1) % points.length]! }));
const segments = new Map<Hole, readonly Segment[]>();
/** Everything straight that a ball bounces off. The same list every time, so it can be asked for at every step. */
export function wallsOf(hole: Hole): readonly Segment[] {
  if (!segments.has(hole)) segments.set(hole, [hole.outline, ...hole.blocks].flatMap(loop));
  return segments.get(hole)!;
}

/** How steeply the green rises to the right and ahead. */
export function slopeAt(hole: Hole, x: number, z: number): P2 {
  const e = 0.01;
  return [(hole.height(x + e, z) - hole.height(x - e, z)) / (2 * e), (hole.height(x, z + e) - hole.height(x, z - e)) / (2 * e)];
}

export function inside(points: readonly P2[], x: number, z: number): boolean {
  let within = false;
  for (const { a, b } of loop(points)) if (a[1] > z !== b[1] > z && x < a[0] + ((z - a[1]) * (b[0] - a[0])) / (b[1] - a[1])) within = !within;
  return within;
}

const side = (a: P2, b: P2, p: P2) => Math.sign((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
const cross = (a: P2, b: P2, c: P2, d: P2) => side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);

/** Which way to face from here: at the cup, or at the furthest place on the way there that isn't behind a wall or across water. */
export function facing(hole: Hole, from: P2): number {
  const clear = (to: P2) => {
    const d = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    // Both edges of the ball have to fit past.
    const [ox, oz] = [((to[1] - from[1]) / d) * 0.025, (-(to[0] - from[0]) / d) * 0.025];
    if ([-1, 1].some((s) => wallsOf(hole).some((w) => cross([from[0] + s * ox, from[1] + s * oz], [to[0] + s * ox, to[1] + s * oz], w.a, w.b)))) return false;
    const steps = Math.ceil(d / 0.1);
    return !hole.water || !Array.from({ length: steps }, (_, i) => i / steps).some((t) => hole.water!(from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t));
  };
  const to = [...hole.way, hole.cup].findLast(clear) ?? hole.cup;
  return Math.atan2(to[0] - from[0], to[1] - from[1]);
}

/** Seconds from one blade to the next. */
const BLADE_S = 1.8;
export const BLADES = 4;
/** How far the blades have turned, in radians. One points straight down at every quarter turn. */
export const bladesAt = (seconds: number) => ((seconds / BLADE_S) * 2 * Math.PI) / BLADES;
/** The share of the time that a blade is in the gate. */
const SHUT = 0.36;
export function gateShut(seconds: number): boolean {
  const turn = seconds / BLADE_S;
  return Math.abs(turn - Math.round(turn)) < SHUT / 2;
}
