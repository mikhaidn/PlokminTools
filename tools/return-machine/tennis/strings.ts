/**
 * A racket as a thing the ball can run into at any time, swung or not. Which way the face looks,
 * how fast it moves and how the strings grip decide the shot; there are no kinds of shot. Pure.
 */
import { add, dot, minus, racketAt, racketSpeed, size, times, type Held, type Racket } from './arm.ts';
import { between, RADIUS, type Ball, type Vec } from './physics.ts';

/** How much of the speed they met with comes back off the strings. Livelier than real ones, so a block carries. */
const RETURN = 0.72;
const GRIP = 0.7;
/** How much of the ball's mass sits at its shell, as in physics.ts. */
const SHELL = 0.55;
/** An estimated arm and a swing at full stretch overstate how fast the strings go. */
const PACE = 0.72;
/** Nobody can tell where the hand really is, so it goes to meet the ball: this far to the side or forward, and this far up or down. */
const REACH = 0.6;
const REACH_UP = 1.1;
/** From the middle of the strings to the frame. */
const HEAD = 0.17;
/** The hand sets off when the ball is this close, and is there at half of that. */
const NEAR = 3;
/** A face turned further from the ball than this only shows it the frame: the cosine between them. */
const EDGE = 0.22;

const cross = (a: Vec, b: Vec): Vec => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const along = (v: Vec, face: Vec): Vec => minus(v, times(face, dot(v, face)));

/** Where the feet are, and the racket relative to them. */
export interface Grip {
  x: number;
  z: number;
  held: Held;
}

/** A gap as a share of what the hand can reach: up to 1 it gets there. */
const stretch = (gap: Vec): number => Math.hypot(gap.x / REACH, gap.y / REACH_UP, gap.z / REACH);

/** How far the hand goes, along the face, to put the strings in the ball's way. */
function lean(middle: Vec, face: Vec, ball: Vec): Vec {
  const gap = along(minus(ball, middle), face);
  const near = Math.min(1, Math.max(0, 2 - (2 * size(minus(ball, middle))) / NEAR));
  return times(gap, near / Math.max(1, stretch(gap)));
}

/** The racket as it is on the court, with the hand already on its way to the ball. */
export function heldRacket({ x, z, held }: Grip, tick: number, ball: Vec | null): Racket {
  const r = racketAt(held, tick);
  const feet: Vec = { x, y: 0, z };
  const middle = add(r.middle, feet);
  const to = ball ? lean(middle, r.face, ball) : { x: 0, y: 0, z: 0 };
  return { ...r, grip: add(add(r.grip, feet), to), middle: add(middle, to) };
}

/** The ball coming off a moving surface: bounce() for one that faces any way. */
export function rebound(ball: Ball, face: Vec, speed: Vec): Ball {
  const n = dot(minus(ball.v, speed), face) > 0 ? times(face, -1) : face;
  const met = minus(ball.v, speed);
  const into = -dot(met, n);
  // How the ball's skin slides over the strings. Their grip turns that into spin and a pull sideways.
  const slip = add(along(met, n), cross(ball.w, times(n, -RADIUS)));
  const slide = size(slip);
  const pull = slide < 1e-6 ? 0 : -Math.min((slide * SHELL) / (1 + SHELL), GRIP * (1 + RETURN) * into) / slide;
  const j = times(slip, pull);
  return {
    p: ball.p,
    v: add(add(ball.v, times(n, (1 + RETURN) * into)), j),
    w: add(ball.w, times(cross(times(n, -1), j), 1 / (SHELL * RADIUS))),
  };
}

/** People tip a phone they hold up in front of them further forward than a racket. So there its face looks up a little more than it seems to. */
const LOFT = 0.2;
function lofted({ face, shaft }: Racket): Vec {
  const front = face.z < 0 ? face : times(face, -1);
  const tipped = add(front, { x: 0, y: LOFT * Math.max(0, shaft.y), z: 0 });
  return times(tipped, 1 / size(tipped));
}

/** What happened as the ball went by: hit, or why not. */
export type Met = { ball: Ball; part: number } | 'edge' | 'beaten' | null;

/** Did the ball go through the face of the racket during the tick that ends at `tick`? */
export function meet(grip: Grip, tick: number, before: Ball, after: Ball): Met {
  const feet: Vec = { x: grip.x, y: 0, z: grip.z };
  const gapAt = (t: number, p: Vec) => {
    const r = racketAt(grip.held, t);
    return { r, off: dot(minus(p, add(r.middle, feet)), r.face) };
  };
  const a = gapAt(tick - 1, before.p);
  const b = gapAt(tick, after.p);
  if (a.off > 0 === b.off > 0) return null;
  const part = a.off / (a.off - b.off);
  const at = between(before.p, after.p, part);
  const { middle } = b.r;
  const gap = along(minus(at, add(middle, feet)), b.r.face);
  if (size(gap) * (1 - 1 / Math.max(1, stretch(gap))) > HEAD) return 'beaten';
  const face = lofted(b.r);
  const speed = times(racketSpeed(grip.held), PACE);
  const met = minus(before.v, speed);
  if (Math.abs(dot(met, face)) < EDGE * size(met)) return 'edge';
  const ball = rebound({ ...before, p: at }, face, speed);
  if (ball.v.z < -1) return { ball, part };
  // A face turned to the floor or the sky sends it nowhere. And the back of a racket that is being taken back can catch up with the ball, which isn't a shot.
  return a.off > 0 === b.r.face.z < 0 ? 'edge' : null;
}

/** How far from square the face is to the way the ball is going: 1 is square, 0 is edge-on. */
export const squareness = (r: Racket, v: Vec): number => Math.abs(dot(r.face, v)) / Math.max(1e-6, size(v));

/** The most the game turns a shot, in radians: up or down, and sideways. */
const TURN_UP = 0.5;
const TURN_ACROSS = 0.8;
/** A shot that would die on the way gets more pace: by this share, and up to this many metres per second. A racket that only waits still lets a rally run down. */
const MORE = 0.7;
const CARRY = 15;
const STEPS = 6;

/**
 * A phone's angle is a few degrees off and nobody feels exactly how a face is turned, so a shot
 * that would only just be lost is nudged, no more than it takes. One that is good stays as it is,
 * and one that is far off stays lost. `depth` is how far from the wall a shot comes back down, or
 * less than nothing for a bad one, and it should be at least `goal`.
 */
export function nudge(ball: Ball, goal: number, depth: (ball: Ball) => number): Ball {
  const speed = size(ball.v);
  const up = Math.asin(ball.v.y / speed);
  const across = Math.atan2(ball.v.x, -ball.v.z);
  const most = Math.max(speed, Math.min(CARRY, speed * (1 + MORE)));
  const wanted = { up: 0.3, across: Math.atan2(-ball.p.x, ball.p.z) };
  const towards = (from: number, to: number, most: number) => from + Math.max(-most, Math.min(most, to - from));
  let best = { ball, depth: depth(ball) };
  for (let i = 1; i <= STEPS && best.depth < goal; i++) {
    const share = i / STEPS;
    const u = towards(up, wanted.up, TURN_UP * share);
    const c = towards(across, wanted.across, TURN_ACROSS * share);
    const s = speed + (most - speed) * share;
    const tried: Ball = { ...ball, v: { x: Math.sin(c) * Math.cos(u) * s, y: Math.sin(u) * s, z: -Math.cos(c) * Math.cos(u) * s } };
    const far = depth(tried);
    if (far > best.depth) best = { ball: tried, depth: far };
  }
  return best.ball;
}
