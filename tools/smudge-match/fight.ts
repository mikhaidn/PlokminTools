/**
 * What happens when everybody does what they drew at the same time. All of it is worked out before anybody sees any of it, so
 * the picture knows what is coming. Nothing here is left to chance: the same strokes always give the same fight. Pure.
 */
import { TICKS, ticksOf, type Feel } from './feel.ts';
import { OVER, room, type Paper, type Spot } from './paper.ts';
import { R, type Track } from './pen.ts';

export interface Fighter extends Spot {
  /** How often they were hit this round. Each time sends them further. */
  hurt: number;
  /** On the page. */
  on: boolean;
}

/** Somebody who is out thumps the page once, here and then. */
export interface Thump extends Spot {
  tick: number;
}

export type Happening =
  /** `by` ran into `who`. `bowled` if `by` had been hit themselves and couldn't help it. */
  | { kind: 'hit'; tick: number; by: number; who: number; x: number; y: number; force: number; bowled: boolean }
  /** Two ran into each other about as fast. */
  | { kind: 'clash'; tick: number; by: number; who: number; x: number; y: number; force: number }
  /** `by` ran into `who`, who was braced, and flew off themselves. */
  | { kind: 'block'; tick: number; by: number; who: number; x: number; y: number; force: number }
  /** Somebody came down from a leap, or thumped the page (`ghost`), on these. */
  | { kind: 'slam'; tick: number; by: number; on: readonly number[]; x: number; y: number; force: number; ghost: boolean }
  /** Somebody went right over or just past somebody else without touching. */
  | { kind: 'close'; tick: number; by: number; who: number; x: number; y: number; over: boolean }
  /** Off the page. `by` is whoever did it, or null if it was nobody. */
  | { kind: 'out'; tick: number; who: number; by: number | null; x: number; y: number; vx: number; vy: number; walked: boolean };

/** Running as they planned, sliding after a hit, or off the page. */
export type State = 'plan' | 'hit' | 'off';
export interface Frame {
  x: number;
  y: number;
  z: number;
  state: State;
  hurt: number;
  braced: boolean;
}
export interface Take {
  /** For every tick, everybody. */
  frames: readonly (readonly Frame[])[];
  happenings: readonly Happening[];
  /** How everybody is left. */
  after: readonly Fighter[];
  /** Who went off, in this order. */
  out: readonly number[];
}

/** Slower than this is only a nudge. */
const NUDGE = 6;
/** If the slower of two that meet is at least this much as fast as the other, both fly. */
const EVEN = 0.68;
/** Nobody can hit the same one again this soon, in ticks. */
const AGAIN = 16;
const STUN = 18;
const SLOW = 2.5;
const LONGEST = 2.5 * TICKS;
/** A thumb comes down this long after the tap. */
const FALLS = 20;

interface Body {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  state: State;
  braced: boolean;
  hurt: number;
  stun: number;
  /** How far they are from where they meant to be. Their plan goes on from there. */
  dx: number;
  dy: number;
  /** Whoever hit them last, this round. */
  by: number | null;
}

export function fight(fighters: readonly Fighter[], tracks: readonly (Track | null)[], thumps: readonly (Thump | null)[], paper: Paper, feel: Feel): Take {
  const count = fighters.length;
  const ticks = ticksOf(feel);
  const bodies: Body[] = fighters.map((f) => ({ x: f.x, y: f.y, z: 0, vx: 0, vy: 0, state: f.on ? 'plan' : 'off', braced: false, hurt: f.hurt, stun: 0, dx: 0, dy: 0, by: null }));
  const frames: Frame[][] = [];
  const happenings: Happening[] = [];
  const out: number[] = [];
  const met = new Map<number, number>();
  const passed = new Set<number>();

  const launch = (who: number, by: number | null, nx: number, ny: number, force: number): void => {
    const b = bodies[who]!;
    const speed = feel.knock * force * (1 + feel.smear * b.hurt);
    [b.vx, b.vy] = [nx * speed, ny * speed];
    b.state = 'hit';
    b.braced = false;
    b.stun = STUN;
    b.hurt++;
    if (by !== null) b.by = by;
  };
  const slam = (by: number, x: number, y: number, push: Spot, ghost: boolean, tick: number): void => {
    const on: number[] = [];
    const force = feel.slamForce * (ghost ? 0.75 : 1);
    for (let who = 0; who < count; who++) {
      const b = bodies[who]!;
      if (who === by || b.state === 'off' || b.z > 0) continue;
      const [dx, dy] = [b.x - x, b.y - y];
      const far = Math.hypot(dx, dy);
      if (far > feel.slam) continue;
      // Right on top of them, they go the way that whoever landed was going.
      const part = Math.min(1, far / R);
      const [nx, ny] = far > 0.01 ? [dx / far, dy / far] : [0, 0];
      const [wx, wy] = [nx * part + push.x * (1 - part), ny * part + push.y * (1 - part)];
      const long = Math.hypot(wx, wy) || 1;
      // Planted feet are no help against something from above.
      launch(who, by, wx / long, wy / long, force * (1 - 0.4 * (far / feel.slam)) * (b.braced ? 1.2 : 1));
      on.push(who);
      met.set(Math.min(by, who) * count + Math.max(by, who), tick);
    }
    happenings.push({ kind: 'slam', tick, by, on, x, y, force, ghost });
  };

  for (let tick = 0; tick < ticks + LONGEST; tick++) {
    // Everybody moves.
    for (let i = 0; i < count; i++) {
      const b = bodies[i]!;
      if (b.state === 'off') continue;
      b.braced = false;
      const track = tracks[i];
      const now = track?.[Math.min(tick, track.length - 1)];
      if (b.state === 'hit') {
        b.x += b.vx / TICKS;
        b.y += b.vy / TICKS;
        const speed = Math.hypot(b.vx, b.vy);
        const left = Math.max(0, speed - feel.drag / TICKS);
        if (speed) [b.vx, b.vy] = [(b.vx / speed) * left, (b.vy / speed) * left];
        b.stun--;
        // They go on with what they had planned, from wherever they are now. Never from the middle of a leap.
        if (b.stun <= 0 && left < SLOW && !(now && (now.z > 0 || now.lands))) {
          b.state = 'plan';
          [b.vx, b.vy] = [0, 0];
          if (now) [b.dx, b.dy] = [b.x - now.x, b.y - now.y];
        }
      } else if (now && tick < track!.length) {
        const [x, y] = [now.x + b.dx, now.y + b.dy];
        [b.vx, b.vy] = [(x - b.x) * TICKS, (y - b.y) * TICKS];
        [b.x, b.y, b.z, b.braced] = [x, y, now.z, now.braced === true];
      } else [b.vx, b.vy] = [0, 0];
    }
    // Landings, in the order that people sit in.
    for (let i = 0; i < count; i++) {
      const b = bodies[i]!;
      if (b.state === 'plan' && tracks[i]?.[tick]?.lands) {
        const speed = Math.hypot(b.vx, b.vy) || 1;
        slam(i, b.x, b.y, { x: b.vx / speed, y: b.vy / speed }, false, tick);
        [b.vx, b.vy] = [0, 0];
      }
    }
    thumps.forEach((t, by) => {
      if (t && tick === Math.min(t.tick, ticks - 1) + FALLS) slam(by, t.x, t.y, { x: 0, y: -1 }, true, tick);
    });
    // Who runs into whom.
    for (let i = 0; i < count; i++)
      for (let j = i + 1; j < count; j++) {
        const [a, b] = [bodies[i]!, bodies[j]!];
        if (a.state === 'off' || b.state === 'off') continue;
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const far = Math.hypot(dx, dy);
        const pair = i * count + j;
        const high = a.z > 0 !== b.z > 0;
        if (far < R * (high ? 1.6 : 2.9) && far >= (high ? 0 : 2 * R) && !passed.has(pair) && tick - (met.get(pair) ?? -99) > 30) {
          const quick = Math.hypot(a.vx - b.vx, a.vy - b.vy);
          // Side by side, and going past: this is as close as they get.
          const along = Math.abs((a.vx - b.vx) * dx + (a.vy - b.vy) * dy) / ((quick || 1) * (far || 1));
          if (quick > 14 && along < 0.25) {
            passed.add(pair);
            const [by, who] = (high ? a.z > b.z : Math.hypot(a.vx, a.vy) < Math.hypot(b.vx, b.vy)) ? [i, j] : [j, i];
            happenings.push({ kind: 'close', tick, by, who, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, over: high });
          }
        }
        if (far >= 2 * R || a.z > 0 || b.z > 0) continue;
        const [nx, ny] = far > 0.01 ? [dx / far, dy / far] : [1, 0];
        const [u, v] = [a.vx * nx + a.vy * ny, -(b.vx * nx + b.vy * ny)];
        const most = Math.max(u, v);
        const [x, y] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
        if (most < NUDGE || tick - (met.get(pair) ?? -99) < AGAIN) {
          // Two can't stand in one place.
          const push = (2 * R - far) / 2;
          for (const [body, way] of [[a, -1], [b, 1]] as const) {
            body.x += nx * push * way;
            body.y += ny * push * way;
            body.dx += nx * push * way;
            body.dy += ny * push * way;
          }
          continue;
        }
        met.set(pair, tick);
        const force = 0.55 + 0.45 * Math.min(1, most / feel.speed);
        if (Math.min(u, v) > EVEN * most) {
          launch(i, j, -nx, -ny, force * 0.75);
          launch(j, i, nx, ny, force * 0.75);
          happenings.push({ kind: 'clash', tick, by: i, who: j, x, y, force });
          continue;
        }
        const [by, who, way] = u > v ? [i, j, 1] : [j, i, -1];
        const from = bodies[by]!;
        if (bodies[who]!.braced) {
          launch(by, who, -nx * way, -ny * way, feel.bounce * force);
          happenings.push({ kind: 'block', tick, by, who, x, y, force });
          continue;
        }
        const bowled = from.state === 'hit';
        const speed = Math.hypot(from.vx, from.vy) || 1;
        const [hx, hy] = [nx * way + (from.vx / speed) * 0.8, ny * way + (from.vy / speed) * 0.8];
        const long = Math.hypot(hx, hy) || 1;
        launch(who, bowled ? from.by : by, hx / long, hy / long, force * (bowled ? 0.8 : 1));
        if (bowled) [from.vx, from.vy] = [from.vx * 0.4, from.vy * 0.4];
        happenings.push({ kind: 'hit', tick, by, who, x, y, force, bowled });
      }
    // Who is off the page.
    for (let i = 0; i < count; i++) {
      const b = bodies[i]!;
      if (b.state === 'off' || b.z > 0 || room(paper, b.x, b.y) > -OVER) continue;
      const walked = b.state === 'plan';
      b.state = 'off';
      out.push(i);
      happenings.push({ kind: 'out', tick, who: i, by: b.by === i ? null : b.by, x: b.x, y: b.y, vx: b.vx, vy: b.vy, walked });
    }
    frames.push(bodies.map(({ x, y, z, state, hurt, braced }) => ({ x, y, z, state, hurt, braced })));
    if (tick >= ticks && bodies.every((b, i) => b.state === 'off' || (b.state === 'plan' && tick >= (tracks[i]?.length ?? 0) - 1)) && thumps.every((t) => !t || tick >= Math.min(t.tick, ticks - 1) + FALLS)) break;
  }
  return { frames, happenings, after: bodies.map((b) => ({ x: b.x, y: b.y, hurt: b.hurt, on: b.state !== 'off' })), out };
}
