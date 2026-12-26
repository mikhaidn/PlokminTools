/** A pose for every tick of everything: where the paper limbs of a fencer go. Pure numbers, in units from their feet, facing right. */
import { HEIGHTS, LUNGE, REACH, SHOVE, TOSS, type Fencer } from './play.ts';
import { clamp, mix } from './rules.ts';

export type P = readonly [x: number, y: number];
export interface Pose {
  hip: P;
  neck: P;
  /** The hand with the sword, and the tip of the blade. */
  hand: P;
  tip: P;
  /** The other hand. */
  free: P;
  front: P;
  back: P;
  /** How far the head is tipped, and all of them turned, in radians. */
  nod: number;
  spin: number;
}

/** Tip to hand. */
const STEEL = 17;
/** One stride, in units of ground. */
const STRIDE = 34;

const stand: Pose = { hip: [0, 14.5], neck: [1.5, 26], hand: [7, 21], tip: [REACH, 20], free: [-9, 29], front: [8, 0], back: [-7, 0], nod: 0, spin: 0 };
const HANDS: readonly P[] = [[7.5, 14.5], [8, 19], [8, 23.5]];

const point = (a: P, b: P, k: number): P => [mix(a[0], b[0], k), mix(a[1], b[1], k)];
export function blend(a: Pose, b: Pose, k: number): Pose {
  return {
    hip: point(a.hip, b.hip, k), neck: point(a.neck, b.neck, k), hand: point(a.hand, b.hand, k), tip: point(a.tip, b.tip, k), free: point(a.free, b.free, k),
    front: point(a.front, b.front, k), back: point(a.back, b.back, k), nod: mix(a.nod, b.nod, k), spin: b.spin,
  };
}

/** Feet that go round as the ground goes by. */
function steps(x: number, stride: number, lift: number): { front: P; back: P } {
  const foot = (phase: number): P => {
    const a = (x / stride + phase) * 2 * Math.PI;
    return [Math.cos(a) * stride * 0.27, Math.max(0, Math.sin(a)) * lift];
  };
  // Backwards along the ground, forwards through the air.
  const turn = (p: P): P => [p[0], p[1]];
  return { front: turn(foot(0)), back: turn(foot(0.5)) };
}

export function running(x: number, face: number): Pose {
  const { front, back } = steps(-x * face, STRIDE, 9);
  const bob = Math.abs(Math.sin((x / STRIDE) * 2 * Math.PI)) * 1.4;
  return { ...stand, hip: [0, 14 + bob], neck: [5, 25 + bob], hand: [9, 19 + bob], tip: [13, 36 + bob], free: [-7 + Math.sin((x / STRIDE) * 2 * Math.PI) * 5, 17], front, back, nod: -0.12 };
}
export const bowing = (t: number): Pose => {
  const k = clamp(t / 16) * clamp((90 - t) / 14);
  return blend({ ...stand, hand: [6, 13], tip: [9, 0], free: [-6, 14] }, { ...stand, hip: [-3, 14], neck: [6, 21], hand: [-9, 16], tip: [-25, 21], free: [15, 9], front: [10, 0], back: [-4, 0], nod: -0.9 }, k);
};
export const startled = (t: number): Pose => ({ ...stand, neck: [-3, 26], hand: [8, 35], tip: [14, 51], free: [-9, 36], front: [5, 3], back: [-5, 4], nod: 0.35 + Math.sin(t) * 0.06 });

export function poseOf(f: Fencer, time: number): Pose {
  const breath = Math.sin(time / 16) * 0.5;
  const t = f.t;
  switch (f.act) {
    case 'stand': {
      const moving = Math.abs(f.vx) > 0.25;
      const feet = moving ? steps(-f.x * f.face, 22, 3.5) : null;
      const h = HANDS[f.guard]!;
      return {
        ...stand,
        hip: [0, 14.2 + breath * 0.5],
        neck: [1.5 + (f.guard - 1) * -0.8, 25.6 + breath],
        hand: f.armed ? [h[0], h[1] + breath] : [9, 24 + breath],
        tip: f.armed ? [REACH, HEIGHTS[f.guard] + breath] : [12, 27],
        free: f.armed ? stand.free : [5, 21 + breath],
        front: feet ? [feet.front[0] + 5, feet.front[1]] : stand.front,
        back: feet ? [feet.back[0] - 5, feet.back[1]] : stand.back,
      };
    }
    case 'run':
      return running(f.x, f.face);
    case 'air':
      return { ...stand, hip: [0, 16], neck: [3, 27], hand: [9, 22], tip: [16, 37], free: [-9, 31], front: [6, 7 - clamp(-f.vy) * 4], back: [-7, 4], nod: 0.05 };
    case 'kick':
      return { ...stand, hip: [-1, 13], neck: [-7, 22], hand: [-9, 27], tip: [-21, 39], free: [-14, 17], front: [12, 4], back: [11, 1], nod: 0.2 };
    case 'duck': {
      if (Math.abs(f.vx) > 0.3) {
        // On hands and knees, and one hand still has the sword.
        const reach = Math.sin((f.x * f.face) / 4.5) * 3;
        return { ...stand, hip: [-7, 6.5 + Math.abs(reach) * 0.2], neck: [5, 9], hand: [10 + reach, 1.8], tip: [REACH + 4 + reach, 3.5], free: [8 - reach, 1.5], front: [-10 + reach, 0], back: [-14 - reach, 0], nod: 0.25 };
      }
      return { ...stand, hip: [-2, 6], neck: [2, 13.5], hand: [8, 8], tip: [REACH, 8], free: [-9, 14], front: [8, 0], back: [-7, 0], nod: 0.1 };
    }
    case 'roll':
      return { ...stand, hip: [-2, 5], neck: [3, 9], hand: [6, 6], tip: [-6, 3], free: [5, 4], front: [5, 3], back: [2, 1], nod: -0.8, spin: -(t / 22) * 2 * Math.PI };
    case 'lunge': {
      const at = HEIGHTS[f.cut];
      const hand = HANDS[f.cut]!;
      const drawn: Pose = { ...stand, hip: [-2, 13], neck: [-1, 25], hand: [0, hand[1]], tip: [STEEL, at], nod: 0 };
      const out: Pose = { ...stand, hip: [6, 10], neck: [12, 21], hand: [LUNGE.reach - STEEL, mix(hand[1], at, 0.7)], tip: [LUNGE.reach, at], free: [-6, 16], front: [18, 0], back: [-12, 0], nod: -0.05 };
      if (t < LUNGE.from) return blend(stand, drawn, clamp(t / 3));
      return t < LUNGE.until + 2 ? out : blend(out, { ...stand, hand, tip: [REACH, at] }, clamp((t - LUNGE.until - 2) / (LUNGE.ticks - LUNGE.until - 2)));
    }
    case 'shove': {
      const k = t < SHOVE.from ? 0 : t < SHOVE.until + 3 ? 1 : 0.3;
      return { ...stand, neck: [2 + k * 5, 25 - k * 2], hand: [4 + k * 13, 22], tip: [6 + k * 13, 25], free: [3 + k * 13, 19], front: [8 + k * 4, 0] };
    }
    case 'toss': {
      const [gone, h] = [t >= TOSS.at, HEIGHTS[f.cut]];
      return { ...stand, neck: gone ? [6, 24] : [-2, 26], hand: gone ? [17, h] : [-9, 33], tip: gone ? [20, h] : [-26, 40], free: gone ? [-8, 20] : [10, 25], front: gone ? [11, 0] : stand.front };
    }
    case 'stagger':
      return { ...stand, hip: [-2, 14], neck: [-6, 25], hand: [2, 33], tip: [-5, 48], free: [-15, 25], front: [6, 1.5], back: [-9, 0], nod: 0.35 };
    case 'down':
      return { ...stand, hip: [-4, 3.4], neck: [-7, 14.5], hand: [-1, 6], tip: [2, 6], free: [-14, 1.5], front: [11, 1.5], back: [8, 0], nod: 0.25 + Math.sin(time / 7) * 0.12 };
    case 'touched': {
      // The back of a hand to the brow, and then the floor goes.
      if (f.vy < -0.5 && f.on) return { ...stand, neck: [0, 26], hand: [7, 41], tip: [7, 41], free: [-7, 41], front: [4, 2], back: [-4, 4], nod: 0.4 };
      const k = clamp(t / 12);
      return blend(stand, { ...stand, hip: [2, 12], neck: [-5, 22.5], hand: [1.5, 31], tip: [1.5, 31], free: [-17, 17], front: [8, 0], back: [-5, 0], nod: 0.65 }, k);
    }
    case 'away':
      return { ...stand, hip: [-3, 3.4], neck: [-4, 14.5], hand: [5 + Math.sin(time / 4) * 2.5, 28], tip: [5, 28], free: [-12, 2], front: [10, 1.5], back: [7, 0], nod: 0.1 };
    case 'enter':
      return { ...stand, hip: [1, 15], neck: [0, 26], hand: [9, 21], tip: [15, 4], free: [0.5, 39.5], front: [3, 1.5], back: [-4, 4], nod: 0.15 };
  }
}

/** Where a knee or an elbow is, for two bones of this length. `way` says to which side it bends. */
export function bend(from: P, to: P, bone: number, way: 1 | -1): P {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const far = Math.max(0.01, Math.hypot(dx, dy));
  const out = Math.sqrt(Math.max(0, bone * bone - (far / 2) ** 2));
  return [from[0] + dx / 2 - (dy / far) * out * way, from[1] + dy / 2 + (dx / far) * out * way];
}
