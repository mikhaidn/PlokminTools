/**
 * How a disc flies: it is held up by the air for as long as it is fast, turns towards the side that
 * hangs lower, and falls off to the side its spin says once it gets slow. Everything it runs into
 * on its way is worked out here at once, when it is thrown. Pure.
 */
import { apart, BASKET, basketOf, EDGE, inWater, onLine, type Hole, type Spot, type Tree } from './course.ts';
import type { Place } from '../../src/shared/lens.ts';

export interface Disc {
  id: 'driver' | 'midrange' | 'putter';
  name: string;
  /** Metres a second with everything behind it. */
  fast: number;
  /** How well the air holds it up, and slows it down. */
  lift: number;
  drag: number;
  /** How hard it falls off to the side at the end. */
  fade: number;
}
export const DISCS: readonly Disc[] = [
  { id: 'driver', name: 'Driver', fast: 25.5, lift: 0.0195, drag: 0.0043, fade: 0.62 },
  { id: 'midrange', name: 'Midrange', fast: 22, lift: 0.0235, drag: 0.0062, fade: 0.34 },
  { id: 'putter', name: 'Putter', fast: 17.5, lift: 0.029, drag: 0.0105, fade: 0.14 },
];
/** The softest throw is still this much of the hardest. */
const SOFTEST = 0.56;

export interface Throw {
  disc: number;
  /** 0 to 1. */
  power: number;
  /** Which side hangs lower: -1 is all the way to the left, and it turns that way. */
  bank: number;
  /** Which way it spins, and so the side it falls off to in the end: -1 is left. */
  fades: 1 | -1;
}
export type Hit = 'tree' | 'leaves' | 'ground' | 'splash' | 'chains' | 'clang';
export interface Flight {
  /** Where it is and how far it hangs to the right, STEPS times a second. */
  path: readonly (Place & { tilt: number })[];
  hits: readonly { what: Hit; at: number }[];
  ends: 'in' | 'down' | 'wet';
  /** Where the next throw is from. */
  lie: Spot;
  /** Metres from where it was thrown to where it ended. */
  far: number;
  /** Seconds. */
  takes: number;
}
export const STEPS = 60;
const LONGEST = 12;
const GRAVITY = 9.8;
const HAND = 1.15;
/** Bank in radians for a throw that is tilted all the way. */
const TILT = 0.52;
/** Faster than this, chains don't hold it. */
const TOO_HARD = 17;
/** How far off the middle a disc is still caught, and how high or low. */
const CATCH = 0.62;
const CATCH_UP = 0.35;
const rad = Math.PI / 180;
/** Degrees up for a throw that can't reach the basket anyway. */
const LOFT = 11;
const LOFTS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 18];

interface Moving extends Place {
  vx: number;
  vy: number;
  vz: number;
  tilt: number;
}
const speedOf = (m: Moving) => Math.hypot(m.vx, m.vy, m.vz);

function launch(from: Spot, heading: number, t: Throw, loft: number): Moving {
  const v = DISCS[t.disc]!.fast * (SOFTEST + (1 - SOFTEST) * t.power);
  const flat = Math.cos(loft * rad) * v;
  return { x: from.x, y: HAND, z: from.z, vx: Math.sin(heading) * flat, vy: Math.sin(loft * rad) * v, vz: Math.cos(heading) * flat, tilt: t.bank * TILT };
}

/** One step through nothing but air. `held` is how much of it still flies: a disc that hit something only falls. */
function glide(m: Moving, t: Throw, held: number): Moving {
  const { lift, drag, fade, fast } = DISCS[t.disc]!;
  const dt = 1 / STEPS;
  const v = speedOf(m);
  const flat = Math.hypot(m.vx, m.vz) || 1;
  const up = Math.min(1.35 * GRAVITY, lift * v * v) * held;
  // It turns to its low side, which is to the right of where it is going for a tilt above 0.
  const side = up * Math.sin(m.tilt);
  const slow = Math.max(0, 1 - v / (0.95 * fast));
  return {
    x: m.x + m.vx * dt,
    y: m.y + m.vy * dt,
    z: m.z + m.vz * dt,
    vx: m.vx + ((m.vz / flat) * side - drag * v * m.vx) * dt,
    vy: m.vy + (up * Math.cos(m.tilt) - GRAVITY - 6 * drag * v * m.vy) * dt,
    vz: m.vz + ((-m.vx / flat) * side - drag * v * m.vz) * dt,
    tilt: Math.min(1, Math.max(-1, m.tilt + t.fades * fade * slow * held * dt)),
  };
}

/** Where it is once it has gone so far, with nothing in its way, or where it comes down before that. */
function reaches(from: Spot, heading: number, t: Throw, loft: number, far: number): Moving {
  let m = launch(from, heading, t, loft);
  for (let i = 0; i < LONGEST * STEPS && m.y > 0 && apart(m, from) < far; i++) m = glide(m, t, 1);
  return m;
}

/** How far to a side its fade takes a level throw by the time it is at the basket or down, in radians. */
function driftOf(from: Spot, t: Throw, loft: number, far: number): number {
  const end = reaches(from, 0, { ...t, bank: 0 }, loft, far);
  return Math.atan2(end.x - from.x, end.z - from.z);
}

/** People say how hard and where to. How high is up to the game: at the chains, if it can get there. */
function loftFor(hole: Hole, from: Spot, heading: number, t: Throw): number {
  const far = apart(from, basketOf(hole));
  const middle = (BASKET.chains + BASKET.band) / 2;
  let best = { loft: LOFT, off: 0.6 };
  for (const loft of LOFTS) {
    const { y } = reaches(from, heading, t, loft, far - 0.2);
    if (y > 0 && Math.abs(y - middle) < best.off) best = { loft, off: Math.abs(y - middle) };
  }
  return best.loft;
}

const crownAt = (t: Tree, y: number): number => (y < t.crown || y > t.high ? 0 : t.kind === 'pine' ? t.wide * (1 - (y - t.crown) / (t.high - t.crown)) : t.wide * Math.sqrt(Math.max(0, 1 - ((2 * (y - t.crown)) / (t.high - t.crown) - 1) ** 2)));

/** The nearest a step comes to a place, seen from above. */
function passes(a: Spot, b: Spot, p: Spot): number {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const long = dx * dx + dz * dz;
  const part = long ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / long)) : 0;
  return apart({ x: a.x + part * dx, z: a.z + part * dz }, p);
}

/**
 * `heading` is where a level throw comes to: it leaves a little to the other side of its fade, as
 * people who play this would. `reach` makes the basket kinder, for a camera that sees badly.
 */
export function fly(hole: Hole, from: Spot, heading: number, t: Throw, reach = 1): Flight {
  const basket = basketOf(hole);
  const loft = loftFor(hole, from, heading, t);
  let m = launch(from, heading - driftOf(from, t, loft, apart(from, basket)), t, loft);
  let held = 1;
  let ends: Flight['ends'] = 'down';
  let dry: Spot = from;
  const path: (Place & { tilt: number })[] = [];
  const hits: { what: Hit; at: number }[] = [];
  const touched = new Set<Tree>();
  const rustled = new Set<Tree>();
  const hit = (what: Hit) => hits.push({ what, at: path.length / STEPS });
  const near = hole.trees.filter((tree) => apart(tree, from) > tree.r + 0.4);
  let spat = false;

  for (let i = 0; i < LONGEST * STEPS; i++) {
    path.push({ x: m.x, y: m.y, z: m.z, tilt: m.tilt });
    const down = m.y <= 0.03;
    if (!inWater(hole, m)) dry = { x: m.x, z: m.z };
    else if (down) {
      hit('splash');
      ends = 'wet';
      break;
    }
    const v = speedOf(m);
    if (down && v < 0.6) break;
    let next: Moving;
    if (down) {
      // It slides on through the grass.
      const left = Math.max(0, v - (11 + 0.6 * v) / STEPS) / v;
      next = { ...m, x: m.x + m.vx / STEPS, y: 0.02, z: m.z + m.vz / STEPS, vx: m.vx * left, vy: 0, vz: m.vz * left, tilt: m.tilt * 0.85 };
    } else {
      next = glide(m, t, held);
      if (next.y <= 0.03) {
        hit('ground');
        next = { ...next, y: 0.02, vx: next.vx * 0.55, vy: 0, vz: next.vz * 0.55 };
      }
    }

    const off = passes(m, next, basket);
    if (!spat && !down && off < CATCH * reach && next.y > BASKET.tray - CATCH_UP * reach && next.y < BASKET.top + CATCH_UP * reach) {
      const chains = next.y < BASKET.band + 0.2 * reach;
      if (chains && v < TOO_HARD) {
        hit('chains');
        ends = 'in';
        // A swing in the chains, and down onto the tray.
        for (let n = 1; n <= 0.5 * STEPS; n++) {
          const part = n / (0.5 * STEPS);
          const swing = 0.16 * Math.sin(part * 9) * (1 - part);
          path.push({ x: basket.x + (m.vx / v) * swing, y: Math.max(BASKET.tray + 0.06, next.y + (BASKET.tray + 0.06 - next.y) * part ** 2), z: basket.z + (m.vz / v) * swing, tilt: 0.5 * (1 - part) });
        }
        break;
      }
      spat = true;
      held = 0.1;
      hit(chains ? 'chains' : 'clang');
      const away = 1.6 / v;
      next = { ...next, x: m.x, z: m.z, vx: -m.vx * away + m.vz * away * t.fades, vy: 0.8, vz: -m.vz * away - m.vx * away * t.fades };
    }

    for (const tree of near) {
      const past = passes(m, next, tree);
      if (past < tree.r + 0.13 && next.y < tree.high && !touched.has(tree)) {
        touched.add(tree);
        hit('tree');
        held = 0;
        const [nx, nz] = [(m.x - tree.x) / apart(m, tree), (m.z - tree.z) / apart(m, tree)];
        const into = m.vx * nx + m.vz * nz;
        next = { ...m, vx: (m.vx - 2 * into * nx) * 0.22, vy: Math.min(0, m.vy), vz: (m.vz - 2 * into * nz) * 0.22 };
        break;
      }
      if (past < crownAt(tree, next.y)) {
        if (!rustled.has(tree)) hit('leaves');
        rustled.add(tree);
        const slower = 1 - (tree.kind === 'pine' ? 5.5 : 4) / STEPS;
        held = Math.max(0.25, held - 1.5 / STEPS);
        next = { ...next, vx: next.vx * slower, vy: Math.min(next.vy, 1), vz: next.vz * slower };
      }
    }
    m = next;
  }
  return { path, hits, ends, lie: ends === 'in' ? basket : standBy(hole, dry, from), far: apart(from, ends === 'wet' ? dry : path.at(-1)!), takes: (path.length - 1) / STEPS };
}

/** How far to the right of straight ahead it was as it came past something this far away, or where it ended before that. */
export const offAt = (f: Flight, far: number): number => (f.path.find((p) => p.z >= far) ?? f.path.at(-1)!).x;

/** Somewhere to stand near where it ended up: not in a tree or in the water, and not lost in the wood. */
function standBy(hole: Hole, at: Spot, from: Spot): Spot {
  const middle = onLine(hole.line, at);
  const wide = apart(middle, at);
  let p = wide > EDGE ? { x: middle.x + ((at.x - middle.x) * EDGE) / wide, z: middle.z + ((at.z - middle.z) * EDGE) / wide } : at;
  for (let i = 0; i < 12; i++) {
    const tree = hole.trees.find((t) => apart(t, p) < t.r + 1.3);
    if (tree) {
      const [away, back] = [apart(tree, p) || 1, tree.r + 1.35];
      p = { x: tree.x + ((p.x - tree.x || 0.1) * back) / away, z: tree.z + ((p.z - tree.z) * back) / away };
    } else if (inWater(hole, p, 1)) {
      // Back the way it came.
      const long = apart(from, p) || 1;
      p = { x: p.x + (from.x - p.x) / long, z: p.z + (from.z - p.z) / long };
    } else break;
  }
  return p;
}

/** How far a flat throw goes where nothing is in its way: soft, medium and all of it. */
export const REACHES: readonly (readonly number[])[] = DISCS.map((_, disc) => [0.15, 0.5, 0.9].map((power) => {
  const open: Hole = { name: '', par: 3, trees: [], ponds: [], line: [{ x: 0, z: 0 }, { x: 0, z: 500 }] };
  return Math.round(fly(open, { x: 0, z: 0 }, 0, { disc, power, bank: 0, fades: 1 }).far);
}));
/** The disc for a throw this long, for whoever doesn't choose. */
export const discFor = (far: number): number => (far > REACHES[1]![1]! ? 0 : far > REACHES[2]![1]! ? 1 : 2);

export function discAt(f: Flight, seconds: number): Place & { tilt: number } {
  const at = Math.max(0, seconds) * STEPS;
  const [a, b] = [f.path[Math.min(f.path.length - 1, Math.floor(at))]!, f.path[Math.min(f.path.length - 1, Math.floor(at) + 1)]!];
  const part = at % 1;
  return { x: a.x + part * (b.x - a.x), y: a.y + part * (b.y - a.y), z: a.z + part * (b.z - a.z), tilt: a.tilt + part * (b.tilt - a.tilt) };
}
