/** How everybody holds themselves: a pose for everything in the fight, worked out from the state alone. Units, from the feet, facing right. */
import type { Act, Fighter } from './fight.ts';
import { FLIGHTS, PUMMEL, THROWS, type MoveName } from './moves.ts';
import { clamp, mix, type Kind } from './rules.ts';

export interface Pose {
  /** Hips. */
  hx: number;
  hy: number;
  /** Degrees the back leans forwards, and the head on top of that. */
  lean: number;
  nod: number;
  /** The hand with the spanner, the other hand, the front foot and the back one. */
  ax: number;
  ay: number;
  bx: number;
  by: number;
  fx: number;
  fy: number;
  gx: number;
  gy: number;
  /** Where the spanner points: 0 is ahead, 90 is up. */
  tool: number;
  /** The whole body turned about its middle, forwards. */
  spin: number;
  /** The whole body moved up, for when it isn't on its feet. */
  lift: number;
}
type Part = Partial<Pose>;
type Frames = readonly (readonly [tick: number, part: Part])[];

const STAND: Pose = { hx: 0, hy: 6.7, lean: 8, nod: 0, ax: 4.6, ay: 8, bx: -2.6, by: 7.4, fx: 3, fy: 0, gx: -2.8, gy: 0, tool: 62, spin: 0, lift: 0 };
const AIR: Pose = { ...STAND, hy: 7.4, lean: 6, ax: 5, ay: 10, bx: -4, by: 10, fx: 2.6, fy: 2.6, gx: -2.4, gy: 1 };
const DUCK: Part = { hy: 4.1, lean: 26, ax: 5.4, ay: 5.6, bx: -1.6, by: 5, fx: 3.6, gx: -3.4, tool: 40 };

const MOVES: Partial<Record<MoveName, { from: Pose; frames: Frames }>> = {
  jab: { from: STAND, frames: [[0, {}], [2, { bx: -3, by: 9 }], [3, { bx: 9, by: 10.4, lean: 16, hx: 1 }], [6, { bx: 8.4, by: 10.2, lean: 15 }], [18, {}]] },
  jab2: { from: STAND, frames: [[0, { ax: 0, ay: 9 }], [3, { ax: 0, ay: 9.4, tool: 6 }], [4, { ax: 7.4, ay: 9.6, tool: 0, lean: 22, hx: 1.6, fx: 5 }], [9, { ax: 7, ay: 9.4, tool: -4, lean: 20, hx: 1.4, fx: 5 }], [24, {}]] },
  side: { from: STAND, frames: [[0, {}], [4.5, { ax: -3, ay: 12, tool: 150, lean: -8 }], [7, { ax: 7, ay: 10.6, tool: 24, lean: 22, hx: 1.6, fx: 5.6 }], [10, { ax: 5.4, ay: 6, tool: -42, lean: 26, hx: 1.6, fx: 5.6 }], [18, { ax: 5, ay: 6, tool: -46, lean: 22, hx: 1.2, fx: 5 }], [30, {}]] },
  up: { from: STAND, frames: [[0, {}], [3, { ax: 5, ay: 5, tool: -30, hy: 5.4 }], [5, { ax: 6.6, ay: 10.6, tool: 26, hy: 6.6 }], [8, { ax: 1.6, ay: 16, tool: 94, hy: 7.4, lean: -2, nod: -20 }], [12, { ax: -3.4, ay: 14.4, tool: 146, hy: 7, lean: -8, nod: -16 }], [27, {}]] },
  down: { from: STAND, frames: [[0, DUCK], [4, { ...DUCK, ax: 0, ay: 5, tool: 60 }], [6, { ...DUCK, ax: 7, ay: 2.8, tool: -4 }], [10, { ...DUCK, ax: 7, ay: 2.4, tool: -8 }], [24, DUCK]] },
  dashing: { from: STAND, frames: [[0, { lean: 24 }], [6, { lean: 50, hx: 1, hy: 5.8, ax: -4, ay: 7, bx: 4, by: 8, tool: 190, fx: 5, gx: -5.6 }], [15, { lean: 46, hx: 1, hy: 5.8, ax: -4, ay: 7, bx: 4, by: 8, tool: 190, fx: 5, gx: -5.6 }], [34, {}]] },
  heavySide: { from: STAND, frames: [[0, {}], [8, { ax: -5, ay: 13, tool: 165, lean: -16, hx: -1.4, gx: -4.6, bx: 3 }], [12.5, { ax: -4.4, ay: 13.6, tool: 158, lean: -14, hx: -1, gx: -4.6 }], [15, { ax: 7.6, ay: 10.6, tool: 20, lean: 30, hx: 2.4, fx: 7, gx: -4.8 }], [18, { ax: 7, ay: 5.6, tool: -24, lean: 38, hx: 2.4, hy: 5.6, fx: 7, gx: -4.8 }], [32, { ax: 6.6, ay: 5.4, tool: -28, lean: 34, hx: 2, hy: 5.8, fx: 6.6, gx: -4.6 }], [48, {}]] },
  heavyUp: { from: STAND, frames: [[0, {}], [6, { hy: 4.4, ax: 1, ay: 4.4, tool: -14, lean: 24 }], [8, { hy: 4.4, ax: 2, ay: 4.4, tool: -14, lean: 24 }], [10, { hy: 7, ax: 7, ay: 11, tool: 32, lean: 6 }], [13, { hy: 7.8, ax: 1.4, ay: 17, tool: 92, lean: -4, nod: -24 }], [18, { hy: 7.4, ax: -4, ay: 14.6, tool: 150, lean: -12, nod: -20 }], [28, { ax: -4, ay: 12, tool: 158, lean: -8 }], [44, {}]] },
  heavyDown: { from: STAND, frames: [[0, DUCK], [5, { ...DUCK, ax: -1, ay: 9, tool: 120 }], [7, { ...DUCK, ax: 1, ay: 8, tool: 100 }], [9, { ...DUCK, ax: 6.6, ay: 3.4, tool: 4, lean: 34 }], [12, { ...DUCK, ax: 1, ay: 8, tool: 90 }], [15, { ...DUCK, ax: -6, ay: 3.6, tool: 186, lean: -6 }], [26, { ...DUCK, ax: -5.6, ay: 3.4, tool: 190, lean: -4 }], [44, {}]] },
  airNeutral: { from: AIR, frames: [[0, {}], [4, { fx: 7, fy: 4.4, gx: -6, gy: 5.6, ax: -4, ay: 13, bx: 6, by: 13, tool: 150, spin: 40 }], [24, { fx: 6, fy: 4.6, gx: -5, gy: 5.6, ax: -4, ay: 13, bx: 5.6, by: 13, tool: 150, spin: 720 }], [25, { spin: 0 }], [40, {}]] },
  airForward: { from: AIR, frames: [[0, {}], [3.5, { ax: 0, ay: 16.4, tool: 130, lean: -10 }], [6, { ax: 7.4, ay: 12.8, tool: 34, lean: 20 }], [9, { ax: 6.4, ay: 5.6, tool: -58, lean: 34 }], [20, { ax: 6, ay: 6, tool: -56, lean: 26 }], [34, {}]] },
  airBack: { from: AIR, frames: [[0, {}], [4, { gx: 0, gy: 5, lean: 14 }], [6, { gx: -7.6, gy: 8.4, fx: 2, fy: 4, lean: 58, hx: -0.6, hy: 8 }], [14, { gx: -7.2, gy: 8, fx: 2, fy: 4, lean: 52, hx: -0.6, hy: 8 }], [32, {}]] },
  airUp: { from: AIR, frames: [[0, {}], [3, { ax: 6.4, ay: 9, tool: 0 }], [5, { ax: 5, ay: 14.6, tool: 48, nod: -16 }], [7, { ax: 2.6, ay: 16.6, tool: 82, nod: -22 }], [10, { ax: -3.6, ay: 14.8, tool: 148, lean: -8, nod: -16 }], [18, { ax: -3.6, ay: 13, tool: 152 }], [32, {}]] },
  airDown: { from: AIR, frames: [[0, {}], [9, { ax: 1, ay: 16.6, bx: 0, by: 16, tool: 96, lean: -4, fy: 4, gy: 3.4 }], [11, { ax: 3.2, ay: 5, bx: 2.4, by: 6.4, tool: -88, lean: 40, fx: -1, fy: 3.6, gx: -4.6, gy: 4 }], [20, { ax: 3, ay: 5, bx: 2.2, by: 6.4, tool: -90, lean: 38, fx: -1, fy: 3.6, gx: -4.6, gy: 4 }], [42, {}]] },
  rivet: { from: STAND, frames: [[0, {}], [7, { bx: 7.4, by: 9.4, lean: 4 }], [10, { bx: 7.4, by: 9.4, lean: 4 }], [12, { bx: 5.2, by: 10.6, lean: -12 }], [18, { bx: 7, by: 9.4, lean: 2 }], [32, {}]] },
  haul: { from: STAND, frames: [[0, DUCK], [12, { ...DUCK, ax: -5, ay: 6, tool: 200, lean: 40, hx: -1.6 }], [14, { hy: 7, lean: 64, ax: 9, ay: 8.6, tool: 0, bx: 7.6, by: 7, fx: -4.4, fy: 4, gx: -6.4, gy: 2.4, hx: -1 }], [30, { hy: 7, lean: 64, ax: 9, ay: 8.4, tool: -4, bx: 7.6, by: 7, fx: -4.4, fy: 4, gx: -6.4, gy: 2.4, hx: -1 }], [46, {}]] },
  winch: { from: AIR, frames: [[0, { hy: 5 }], [10, { hy: 4.8, ax: 2, ay: 14, lean: 0, nod: -20 }], [14, { hy: 7, ax: 0.4, ay: 17.4, bx: -2, by: 8, lean: 0, nod: -18, fx: 1, fy: 0, gx: -1.2, gy: -0.6, tool: 250 }], [40, { hy: 7, ax: 0.4, ay: 17.4, bx: -2, by: 8, lean: 0, nod: -18, fx: 1, fy: 0, gx: -1.2, gy: -0.6, tool: 250 }]] },
  weld: { from: STAND, frames: [[0, DUCK], [1, { hy: 5.4, lean: 12, ax: 6.4, ay: 8, bx: 6, by: 9, tool: 80, nod: -8 }], [10, { hy: 5.4, lean: 12, ax: 6.4, ay: 8, bx: 6, by: 9, tool: 80 }], [26, {}]] },
  grab: { from: STAND, frames: [[0, {}], [4, { ax: 0, ay: 8, bx: 0, by: 8.6, tool: 200 }], [7, { ax: 8.4, ay: 8, bx: 8, by: 9.4, tool: 200, lean: 28, hx: 1.6, fx: 5 }], [11, { ax: 7.6, ay: 8, bx: 7.4, by: 9.4, tool: 200, lean: 26, hx: 1.4, fx: 5 }], [32, {}]] },
  laser: { from: STAND, frames: [[0, {}], [6, { bx: 7.8, by: 9.2, lean: 2 }], [9, { bx: 7.8, by: 9.2, lean: 2 }], [11, { bx: 6.6, by: 9.8, lean: -6 }], [17, { bx: 7.4, by: 9.2, lean: 0 }], [30, {}]] },
  slip: { from: STAND, frames: [[0, DUCK], [11, { ...DUCK, ax: -4.4, ay: 6, bx: -4, by: 7, lean: 48, hx: -1.6, tool: 200 }], [13, { hy: 6.2, lean: 76, ax: -5, ay: 7.4, bx: -5, by: 8.6, fx: -4, fy: 4.4, gx: -7, gy: 2.8, tool: 184 }], [19, { hy: 6.2, lean: 76, ax: -5, ay: 7.4, bx: -5, by: 8.6, fx: -4, fy: 4.4, gx: -7, gy: 2.8, tool: 184 }], [23, { hy: 4.8, lean: -16, ax: -3, ay: 10, bx: 4, by: 9, fx: 5.4, gx: -3.6, tool: 150 }], [42, {}]] },
  torch: { from: AIR, frames: [[0, { hy: 5.2 }], [6, { hy: 5.2, ax: 2.6, ay: 9.4, bx: 1.4, by: 10.4, lean: 6, nod: -8, fx: 2.2, fy: 1.6, gx: -1.6, gy: 1.2, tool: 100 }], [25, { hy: 4.8, ax: 2.2, ay: 9, bx: 1.2, by: 10, lean: 10, nod: -4, fx: 2, fy: 1.8, gx: -1.4, gy: 1.6, tool: 100 }], [27, { hy: 7, ax: 0.6, ay: 17, bx: -0.8, by: 16.4, lean: 0, nod: -14, fx: 0.8, fy: 0, gx: -0.9, gy: -0.6, tool: 90 }], [60, { hy: 7, ax: 0.6, ay: 17, bx: -0.8, by: 16.4, lean: 0, nod: -14, fx: 0.8, fy: 0, gx: -0.9, gy: -0.6, tool: 90 }]] },
  shine: { from: STAND, frames: [[0, { hy: 5.8, fx: 3, fy: 3 }], [1, { hy: 6, lean: -10, fx: 5, fy: 4 }], [3, { hy: 6.6, hx: -0.8, lean: -24, fx: 8, fy: 5.8, ax: -1.4, ay: 9, bx: -5, by: 9.6, tool: 120 }], [9, { hy: 6.4, hx: -0.8, lean: -20, fx: 7.4, fy: 5.2, ax: -1.4, ay: 9, bx: -5, by: 9.6, tool: 120 }], [15, { hy: 6, lean: -4, fx: 3.6, fy: 0.6 }], [20, { hy: 5.6, lean: 6, fx: 6.4, fy: 2.6 }], [30, {}]] },
};
/** Mostly feet, where the Rigger swings the spanner. */
const GLAZIER: typeof MOVES = {
  up: { from: STAND, frames: [[0, {}], [4, { hy: 5.2, lean: 18, fx: 1 }], [5, { hy: 6, hx: -0.6, lean: -28, fx: 6, fy: 9.4 }], [8, { hy: 7, hx: -0.4, lean: -56, fx: 1.4, fy: 14, ax: -6, ay: 6, bx: -5, by: 5 }], [12, { hy: 7, hx: 0, lean: -66, fx: -4.4, fy: 12.4, ax: -6, ay: 5, bx: -5, by: 5 }], [25, {}]] },
  down: { from: STAND, frames: [[0, DUCK], [4, { ...DUCK, fx: 1, fy: 1 }], [6, { ...DUCK, hy: 3.8, lean: -24, fx: 7.6, fy: 1.2, ax: -4, ay: 3, bx: -5, by: 3 }], [10, { ...DUCK, hy: 3.8, lean: -20, fx: 7.6, fy: 1.6, ax: -4, ay: 3, bx: -5, by: 3 }], [27, DUCK]] },
  airBack: { from: AIR, frames: [[0, {}], [2.5, { gx: 0, gy: 5, lean: 14 }], [4, { gx: -7.6, gy: 8.4, fx: 2, fy: 4, lean: 58, hx: -0.6, hy: 8 }], [16, { gx: -7.2, gy: 8, fx: 2, fy: 4, lean: 52, hx: -0.6, hy: 8 }], [34, {}]] },
  airDown: { from: AIR, frames: [[0, {}], [3.5, { fx: 2.4, fy: 5.4, gx: 0.4, gy: 5, ax: -4, ay: 12, bx: 4, by: 12 }], [5, { hy: 6.8, lean: -4, fx: 1.2, fy: -1, gx: -0.4, gy: -0.6, ax: -5, ay: 13, bx: 5, by: 13, tool: 140 }], [22, { hy: 6.8, lean: -4, fx: 1.2, fy: -0.8, gx: -0.4, gy: -0.4, ax: -5, ay: 13, bx: 5, by: 13, tool: 140 }], [40, {}]] },
};

const smooth = (v: number) => clamp(v) ** 2 * (3 - 2 * clamp(v));
export const blend = (a: Pose, b: Pose, k: number): Pose => Object.fromEntries((Object.keys(a) as (keyof Pose)[]).map((key) => [key, mix(a[key], b[key], k)])) as unknown as Pose;

function play(from: Pose, frames: Frames, t: number): Pose {
  const next = frames.findIndex(([tick]) => tick > t);
  const full = (i: number): Pose => ({ ...from, ...frames[i]![1] });
  if (next === 0) return full(0);
  if (next < 0) return full(frames.length - 1);
  const [t0, t1] = [frames[next - 1]![0], frames[next]![0]];
  return blend(full(next - 1), full(next), t1 - t0 <= 3 ? (t - t0) / (t1 - t0) : smooth((t - t0) / (t1 - t0)));
}

/** Legs and arms going round, `round` in turns. */
function stride(round: number, long: number, high: number, lean: number): Pose {
  const a = round * 2 * Math.PI;
  const foot = (p: number) => ({ x: Math.cos(p) * long, y: Math.max(0, -Math.sin(p)) * high });
  const [front, back] = [foot(a), foot(a + Math.PI)];
  return { ...STAND, hx: 0.6, hy: 6.4 + Math.abs(Math.sin(a)) * 0.5, lean, fx: front.x, fy: front.y, gx: back.x, gy: back.y, ax: 3 - Math.cos(a) * 3, ay: 8 + Math.cos(a) * 0.6, bx: 1.4 + Math.cos(a) * 4, by: 8, tool: 150 };
}

/** `time` is in ticks, with fractions, for things that go on by themselves. */
export function poseOf(f: Fighter, time: number): Pose {
  const { t } = f;
  if (f.act === 'move' && f.move) {
    const release = THROWS[f.move];
    if (release) return throwing(f.move, clamp(t / release.at), clamp((t - release.at) / 10));
    const { from, frames } = (f.kind === 'glazier' && GLAZIER[f.move]) || MOVES[f.move]!;
    const flight = FLIGHTS[f.move];
    const pose = play(f.floor === null && from === STAND ? AIR : from, frames, t);
    if (flight && t >= flight.at) pose.spin = 90 - (Math.atan2(f.aim.y, f.aim.x * f.face) * 180) / Math.PI;
    if (f.charge) pose.hx += Math.sin(time * 2.4) * 0.25;
    return pose;
  }
  const breath = Math.sin(time / 16) * 0.22;
  const acts: Record<Act, () => Pose> = {
    move: () => STAND,
    stand: () => ({ ...STAND, hy: STAND.hy + breath, ay: STAND.ay + breath * 1.6, by: STAND.by + breath * 1.6 }),
    walk: () => stride((f.x * f.face) / 17, 3.4, 1.6, 8),
    dash: () => stride((f.x * f.face) / 26, 6, 3, 34),
    run: () => stride((f.x * f.face) / 28, 6.4, 3.4, 26),
    brake: () => ({ ...STAND, hx: -1.6, hy: 5.4, lean: -16, fx: 5, gx: -2, ax: 3, ay: 11, bx: -5, by: 10, tool: 100 }),
    crouch: () => ({ ...STAND, ...DUCK }),
    squat: () => ({ ...STAND, ...DUCK, hy: 4.6 }),
    land: () => blend({ ...STAND, ...DUCK, hy: 4.4 }, STAND, smooth(t / Math.max(6, f.wait))),
    shield: () => ({ ...STAND, hy: 5.6, lean: 14, ax: 4, ay: 9.6, bx: 3.6, by: 8.6, tool: 86 }),
    unshield: () => ({ ...STAND, hy: 6.2 }),
    dodge: () => ({ ...STAND, hx: -1.8 * Math.sin(clamp(t / 26) * Math.PI), lean: -24 * Math.sin(clamp(t / 26) * Math.PI) }),
    roll: () => ({ ...STAND, ...DUCK, fy: 1.6, gy: 2.4, ax: 2, ay: 7, bx: 2, by: 6, tool: 160, spin: -360 * smooth((t - 3) / 20), lift: -1.4 * Math.sin(clamp(t / 26) * Math.PI) }),
    dazed: () => ({ ...STAND, hy: 6, lean: 20 + Math.sin(time / 9) * 12, nod: Math.sin(time / 7) * 16, ax: 3, ay: 5.6, bx: 0, by: 5, tool: -24 }),
    air: () => {
      const k = clamp((f.vy + 1.6) / 3.2); // tucked on the way up, reaching for the ground on the way down
      const up: Pose = { ...AIR, fx: 3.4, fy: 4, gx: -2, gy: 0.4, ay: 9, by: 7, tool: 40 };
      const down: Pose = { ...AIR, fx: 2.8, fy: 0.8, gx: -3, gy: 1.8, ax: 5.6, ay: 12.4, bx: -5, by: 12.4, tool: 80 };
      // The second jump turns over once.
      return { ...blend(down, up, k), spin: f.jumps === 0 && t < 22 && f.vy > 0 ? 360 * smooth(t / 22) : 0 };
    },
    airDodge: () => ({ ...AIR, hy: 7, lean: 20, fx: 2, fy: 3.4, gx: -1.6, gy: 2.8, ax: 2, ay: 9, bx: 1, by: 8, spin: clamp(t / 6) * 24 }),
    helpless: () => ({ ...AIR, lean: -6, ax: 4 + Math.sin(time / 2) * 0.8, ay: 14.6, bx: -4 - Math.sin(time / 2) * 0.8, by: 14.6, tool: 110, nod: -12 }),
    hurt: () => ({ ...AIR, lean: -30, nod: -14, ax: 6, ay: 9.6, bx: 4, by: 11.4, fx: 4.4, fy: f.floor === null ? 2.6 : 0, gx: -1.4, gy: 0, tool: 30 }),
    tumble: () => ({ ...AIR, lean: -20, nod: -18, ax: 6, ay: 13, bx: -5, by: 13, fx: 5, fy: 2, gx: -4.6, gy: 1.4, tool: 40, spin: -time * (6 + Math.min(16, Math.hypot(f.kx, f.ky) * 4)) }),
    down: () => ({ ...STAND, hx: 0, hy: 6.4, lean: 0, ax: 3, ay: 12.6, bx: -3, by: 9, fx: 1.4, gx: -1.6, tool: 110, spin: -90, lift: -5.4 }),
    getUp: () => ({ ...STAND, ...blend({ ...STAND, ...DUCK }, STAND, smooth(t / f.wait)), spin: Math.abs(f.vx) > 0.4 ? 360 * smooth(t / 20) * Math.sign(f.vx * f.face) : -90 * (1 - smooth(t / 12)), lift: Math.abs(f.vx) > 0.4 ? -2.4 * (1 - smooth(t / 24)) : -5.4 * (1 - smooth(t / 12)) }),
    held: () => ({ ...AIR, lean: -16, nod: -10, ax: 3.6, ay: 9 + Math.sin(time / 2), bx: 3, by: 8, fx: 1.4 + Math.sin(time / 3), fy: 0.6, gx: -1.6, gy: 0.4 }),
    holding: () => {
      // A knee, while pulling them in.
      const k = f.charge ? Math.sin(clamp(f.charge / PUMMEL.ticks) * Math.PI) : 0;
      return { ...STAND, lean: 16 - 22 * k, hx: STAND.hx + 1.6 * k, ax: 6.4, ay: 9, bx: 6.4, by: 10.4, fx: 4 + 1.6 * k, fy: 5.4 * k, gx: -3.4, tool: 210 };
    },
    hang: () => ({ ...STAND, hx: -1.2, hy: 5.2, lean: 6, nod: -14, ax: 3.4, ay: 14.4, bx: 2.4, by: 14.4, fx: -0.6, fy: -1.6, gx: -2.4, gy: -1.2, tool: 160 }),
    climb: () => blend({ ...STAND, hx: -1.2, hy: 5.2, lean: 6, ax: 3.4, ay: 14.4, bx: 2.4, by: 14.4, fx: -0.6, fy: -1.6, gx: -2.4, gy: -1.2 }, { ...STAND, ...DUCK }, smooth(t / 18)),
    out: () => AIR,
    ride: () => ({ ...STAND, bx: -1, by: 16 }),
  };
  return acts[f.act]();
}

/** Hands follow whoever is in them: see `follow` in fight.ts. */
function throwing(move: MoveName, k: number, after: number): Pose {
  const arc = Math.sin(k * Math.PI);
  const way: Partial<Record<MoveName, Part>> = {
    throwForward: { ax: 6.4 + 3 * k, ay: 9, bx: 6.4 + 3 * k, by: 10.4, lean: 10 + 26 * k, hx: 2 * k, fx: 4 + 2 * k },
    throwBack: { ax: 7 * Math.cos(k * Math.PI), ay: 9.4 + 7 * arc, bx: 6.4 * Math.cos(k * Math.PI), by: 10 + 7 * arc, lean: 14 - 36 * k },
    throwUp: { ax: 6.4 - 5 * k, ay: 9 + 8 * k, bx: 6.4 - 6 * k, by: 10 + 7 * k, lean: 12 - 16 * k, hy: 5.6 + 2 * k },
    throwDown: { ax: 6.8, ay: 9 + 6 * arc - 5 * k, bx: 6.4, by: 10 + 6 * arc - 5 * k, lean: 10 + 34 * k, hy: 6.7 - 2 * k },
  };
  return blend({ ...STAND, tool: 210, ...way[move] }, STAND, smooth(after));
}

/** Which limb leaves a streak behind it. */
type Limb = 'tool' | 'front' | 'back' | 'fist';
const STREAKS: Partial<Record<MoveName, Limb>> = {
  jab: 'fist', jab2: 'tool', side: 'tool', up: 'tool', down: 'tool', heavySide: 'tool', heavyUp: 'tool', heavyDown: 'tool',
  airNeutral: 'front', airForward: 'tool', airBack: 'back', airUp: 'tool', airDown: 'tool', haul: 'tool',
};
const GLAZIER_STREAKS: typeof STREAKS = { up: 'front', down: 'front', airDown: 'front' };
export const streakOf = (kind: Kind, move: MoveName): Limb | undefined => (kind === 'glazier' && GLAZIER_STREAKS[move]) || STREAKS[move];

type P = readonly [x: number, y: number];
export interface Joints {
  hip: P;
  neck: P;
  head: P;
  /** Which way the head tips, in radians. */
  tip: number;
  arms: readonly [front: readonly [P, P], back: readonly [P, P]];
  legs: readonly [front: readonly [P, P], back: readonly [P, P]];
  tool: readonly [P, P];
}

const TORSO = 5;
const ARM = 3.1;
const LEG = 3.7;
export const TOOL = 8.6;
const MIDDLE = 8;

/** Where an elbow or a knee goes, and how far the hand or foot gets. */
function bendAt([x0, y0]: P, x: number, y: number, long: number, side: 1 | -1): readonly [P, P] {
  const [dx, dy] = [x - x0, y - y0];
  const far = Math.hypot(dx, dy) || 0.001;
  const reach = Math.min(far, long * 2 - 0.01);
  const [ux, uy] = [dx / far, dy / far];
  const out = Math.sqrt(long ** 2 - (reach / 2) ** 2) * side;
  return [[x0 + (ux * reach) / 2 - uy * out, y0 + (uy * reach) / 2 + ux * out], [x0 + ux * reach, y0 + uy * reach]];
}

/** Every joint in the world, for somebody standing at x, y and facing `face`. */
export function joints(p: Pose, x: number, y: number, face: number): Joints {
  const rad = Math.PI / 180;
  const spin = -p.spin * rad;
  const [cos, sin] = [Math.cos(spin), Math.sin(spin)];
  const place = ([px, py]: P): P => [x + face * (px * cos - (py - MIDDLE) * sin), y + p.lift + MIDDLE + px * sin + (py - MIDDLE) * cos];
  const lean = p.lean * rad;
  const hip: P = [p.hx, p.hy];
  const neck: P = [p.hx + Math.sin(lean) * TORSO, p.hy + Math.cos(lean) * TORSO];
  const tip = lean * 0.45 + p.nod * rad;
  const head: P = [neck[0] + Math.sin(tip) * 2.5 + 0.3, neck[1] + Math.cos(tip) * 2.5];
  const shoulder: P = [mix(hip[0], neck[0], 0.86), mix(hip[1], neck[1], 0.86)];
  const pair = (limb: readonly [P, P]) => [place(limb[0]), place(limb[1])] as const;
  const front = bendAt(shoulder, p.ax, p.ay, ARM, -1);
  const hand = front[1];
  const end: P = [hand[0] + Math.cos(p.tool * rad) * TOOL, hand[1] + Math.sin(p.tool * rad) * TOOL];
  return {
    hip: place(hip),
    neck: place(neck),
    head: place(head),
    tip: tip - spin,
    arms: [pair(front), pair(bendAt(shoulder, p.bx, p.by, ARM, -1))],
    legs: [pair(bendAt(hip, p.fx, p.fy + 0.7, LEG, 1)), pair(bendAt(hip, p.gx, p.gy + 0.7, LEG, 1))],
    tool: [place(hand), place(end)],
  };
}
