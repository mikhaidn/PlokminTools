/**
 * Where the racket is. A phone knows how it is turned and how fast, but not where it is, so the
 * place is a guess: a hand goes with the way the racket points, on an arm with an elbow. Pure.
 *
 * Distances are in metres from the player's feet, along the court's axes: right, up, and away
 * from the wall. A phone's own are east, north (towards the screen) and up.
 */
import { axisAngle, conj, mul, rotate, type Quat, type V3 } from '../../../src/motion/quat.ts';
import type { Vec } from './physics.ts';

/** From the hand to the middle of the strings. The racket is drawn a size larger than life. */
export const SHAFT = 0.65;
const UPPER = 0.32;
const FORE = 0.32;
const SHOULDER = { x: 0.2, y: 1.38 };
/** A racket whose phone has gone quiet turns on for this many ticks, and then waits. */
const COAST = 4;
/** After this many ticks without word, the next pose starts afresh. */
const GAP = 30;
/** A push moves the hand this far at most, and the hand comes back in about this many ticks. */
const FURTHEST = 0.3;
const RETURN = 45;

/** What a phone said at one moment. */
export interface Pose {
  /** In ticks, with a fraction. */
  t: number;
  q: Quat;
  push: V3;
}

/** The latest pose, and what followed from the ones before. */
export interface Held extends Pose {
  /** Which way and how fast it turns: an axis times radians per tick. */
  turn: V3;
  /** How far pushes have moved the hand. */
  out: V3;
}

export const court = ([east, north, up]: V3): Vec => ({ x: east, y: up, z: -north });
export const add = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const times = (a: Vec, k: number): Vec => ({ x: a.x * k, y: a.y * k, z: a.z * k });
export const minus = (a: Vec, b: Vec): Vec => add(a, times(b, -1));
export const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const size = (a: Vec): number => Math.sqrt(dot(a, a));

function turnedBy([x, y, z]: V3, ticks: number, q: Quat): Quat {
  const angle = Math.hypot(x, y, z);
  return angle < 1e-9 ? q : mul(axisAngle([x / angle, y / angle, z / angle], angle * ticks), q);
}

/** Takes in the next pose. */
export function hold(before: Held | null, pose: Pose): Held {
  const ticks = before ? pose.t - before.t : 0;
  if (before && ticks <= 0 && ticks > -GAP) return before; // overtaken on the way
  if (!before || Math.abs(ticks) > GAP) return { ...pose, turn: [0, 0, 0], out: [0, 0, 0] };
  const d = mul(pose.q, conj(before.q));
  const sine = Math.hypot(d[1], d[2], d[3]);
  const rate = sine < 1e-9 ? 0 : (2 * Math.atan2(sine, Math.abs(d[0])) * Math.sign(d[0] || 1)) / sine / ticks;
  const turn = before.turn.map((w, i) => 0.3 * w + 0.7 * d[i + 1]! * rate) as unknown as V3;
  const back = Math.exp(-ticks / RETURN);
  const out = before.out.map((o, i) => o * back + (pose.push[i]! * ticks) / 120);
  const over = Math.max(1, Math.hypot(...out) / FURTHEST);
  return { ...pose, turn, out: out.map((o) => o / over) as unknown as V3 };
}

export interface Racket {
  grip: Vec;
  /** The middle of the strings. */
  middle: Vec;
  /** Straight out of the strings, on either side. */
  face: Vec;
  /** From the hand to the tip. */
  shaft: Vec;
}

export function place(q: Quat, out: V3 = [0, 0, 0]): Racket {
  const shaft = court(rotate(q, [0, 1, 0]));
  // It goes around the middle of the body, so left and right are where they feel.
  const grip = add({ x: 0.55 * shaft.x, y: 1.03 + 0.25 * shaft.y, z: -0.15 + 0.36 * shaft.z }, court(out));
  return { grip, middle: add(grip, times(shaft, SHAFT)), face: court(rotate(q, [0, 0, 1])), shaft };
}

/** How it is turned at a moment shortly after its last pose. */
export const attitude = (h: Held, tick: number): Quat => turnedBy(h.turn, Math.min(COAST, Math.max(0, tick - h.t)), h.q);

export const racketAt = (h: Held, tick: number): Racket => place(attitude(h, tick), h.out);

/** How fast the middle of the strings goes, in metres per second. */
export function racketSpeed(h: Held): Vec {
  const at = (ticks: number) => place(turnedBy(h.turn, ticks, h.q), h.out).middle;
  return add(times(minus(at(0.5), at(-0.5)), 120), court(h.push));
}

/** Shoulder, elbow and hand of the arm that holds a grip. What the arm can't reach, the body leans to. */
export function armTo(grip: Vec, hand: 1 | -1): { shoulder: Vec; elbow: Vec } {
  let shoulder: Vec = { x: SHOULDER.x * hand, y: SHOULDER.y, z: 0 };
  let reach = minus(grip, shoulder);
  const long = size(reach);
  const most = (UPPER + FORE) * 0.995;
  if (long > most) {
    const lean = times(reach, (long - most) / long);
    shoulder = add(shoulder, lean);
    reach = minus(grip, shoulder);
  }
  const d = Math.max(0.05, size(reach));
  const along = (UPPER ** 2 - FORE ** 2 + d ** 2) / (2 * d);
  const off = Math.sqrt(Math.max(0, UPPER ** 2 - along ** 2));
  // An elbow hangs down, and a little out to its own side.
  const way = times(reach, 1 / d);
  const hang: Vec = { x: 0.55 * hand, y: -1, z: 0.25 };
  const across = minus(hang, times(way, dot(hang, way)));
  return { shoulder, elbow: add(add(shoulder, times(way, along)), times(across, off / Math.max(1e-6, size(across)))) };
}
