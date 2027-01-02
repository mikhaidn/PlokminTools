/** Everything there is during a run, and the small things that everybody in it needs. */
import { clamp, H, LEVELS, W, type CarKind, type Gift, type Level, type LevelId } from './rules.ts';
import { groundAt, STAGES, type Stage } from './stages.ts';
import type { Boss } from './bosses.ts';
import type { FoeKind } from './foes.ts';

export interface Spot {
  x: number;
  y: number;
}
export interface Car extends Spot {
  kind: CarKind;
  /** Ticks until it fires. */
  wait: number;
}
export interface Engine extends Spot {
  seat: number;
  /** How far up or down it just went, for leaning into it. */
  lean: number;
  /** What a fast swipe still has to go. */
  owedX: number;
  owedY: number;
  coal: number;
  cars: Car[];
  parcels: number;
  wait: number;
  /** Nothing can hurt it for this long. */
  mercy: number;
  /** Ticks until it is back on the line. Negative when nobody is coming. */
  down: number;
  /** Down with nobody in reserve. */
  out: boolean;
  /** How many of them it got. */
  kills: number;
}
export interface Shot extends Spot {
  kind: 'bolt' | 'glim' | 'rocket' | 'beam' | 'ghost';
  vx: number;
  vy: number;
  harm: number;
  seat: number;
  t: number;
  /** What a beam has been through already. */
  met: number[];
}
export interface Ember extends Spot {
  vx: number;
  vy: number;
  /** Falls. */
  g: number;
  r: number;
  look: 'ember' | 'dust' | 'bubble' | 'coal';
  t: number;
}
export interface Foe extends Spot {
  id: number;
  kind: FoeKind;
  vx: number;
  vy: number;
  hp: number;
  t: number;
  /** Where it came in. */
  y0: number;
  turn: number;
  up: boolean;
  group: number;
  /** Ticks since something hit it. */
  hurt: number;
}
export interface Parcel extends Spot {
  vx: number;
  vy: number;
  t: number;
}
export type Oddity = 'ghost' | 'meteors' | 'letters';
export type Phase = 'ready' | 'fly' | 'boss' | 'fell' | 'clear' | 'over' | 'done';
export type Happening =
  | ({ k: 'boom'; size: number; what: FoeKind | 'boss' | 'car' | 'engine' } & Spot)
  | ({ k: 'hit' } & Spot)
  | ({ k: 'fire'; what: Shot['kind'] } & Spot)
  | ({ k: 'parcel'; held: number; seat: number } & Spot)
  | ({ k: 'open'; gift: Gift; seat: number } & Spot)
  | ({ k: 'uncouple' | 'derail' | 'back' | 'bump' | 'empty'; seat: number } & Spot)
  | { k: 'stage' | 'warn' | 'clear' | 'over' | 'done' | 'stage-boss' | 'bell' }
  | { k: 'odd'; what: Oddity };

export interface Run {
  level: LevelId;
  stage: number;
  phase: Phase;
  /** Ticks in this phase, in this stage, and in all. */
  since: number;
  t: number;
  ticks: number;
  /** How far along the stage the left edge of the picture is. */
  at: number;
  seed: number;
  dice: number;
  next: number;
  ids: number;
  spare: number;
  score: number;
  delivered: number;
  engines: Engine[];
  foes: Foe[];
  shots: Shot[];
  embers: Ember[];
  parcels: Parcel[];
  /** How many of each group are still to be got. Anyone who got away spoils it. */
  groups: Map<number, number>;
  boss: Boss | null;
  /** Lamps that sweep the whole line: the height, and the ticks since the warning. */
  lamps: { y: number; t: number }[];
  odd: { what: Oddity; at: number; t: number } | null;
  happened: Happening[];
}

/** The same dice for the same seed. 0 to 1. */
export function roll(run: { dice: number }): number {
  run.dice = (run.dice + 0x6d2b79f5) | 0;
  let t = Math.imul(run.dice ^ (run.dice >>> 15), 1 | run.dice);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export const levelOf = (run: Run): Level => LEVELS[run.level];
export const stageOf = (run: Run): Stage => STAGES[run.stage]!;
export const flying = (run: Run): Engine[] => run.engines.filter((e) => e.down === 0);
/** Everything takes more when there are more of you. */
export const crowd = (run: Run): number => 1 + 0.6 * Math.max(0, run.engines.length - 1);

/** The heights of the ground and the ceiling at a place in the picture. */
export function walls(run: Run, x: number): { top: number; bottom: number } {
  const { floor, ceiling } = groundAt(stageOf(run), run.at + x, run.t);
  return { top: ceiling, bottom: H - floor };
}

/** The engine nearest to this place, or the middle of the picture while there is none. */
export function nearest(run: Run, from: Spot): Spot {
  let best: Spot = { x: W * 0.25, y: H / 2 };
  let least = Infinity;
  for (const e of run.engines) {
    const d = (e.x - from.x) ** 2 + (e.y - from.y) ** 2;
    if (e.down === 0 && d < least) [best, least] = [e, d];
  }
  return best;
}

const MOST_EMBERS = 240;
/** `speed` in units a tick, as on the Night mail. */
export function ember(run: Run, from: Spot, angle: number, speed: number, look: Ember['look'] = 'ember', { g = 0, r = 3.4 } = {}): void {
  if (run.embers.length >= MOST_EMBERS) return;
  const v = speed * levelOf(run).speed;
  run.embers.push({ x: from.x, y: from.y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, g, r, look, t: 0 });
}
export function aimed(run: Run, from: Spot): number {
  const to = nearest(run, from);
  return Math.atan2(to.y - from.y, to.x - from.x);
}
export function ring(run: Run, from: Spot, n: number, speed: number, turn = 0, look: Ember['look'] = 'ember'): void {
  for (let i = 0; i < n; i++) ember(run, from, turn + (i * 2 * Math.PI) / n, speed, look);
}
export function fan(run: Run, from: Spot, n: number, width: number, speed: number, look: Ember['look'] = 'ember', at = aimed(run, from)): void {
  for (let i = 0; i < n; i++) ember(run, from, at + (n > 1 ? (i / (n - 1) - 0.5) * width : 0), speed, look);
}

export function dropParcel(run: Run, { x, y }: Spot, scatter = 0): void {
  const a = roll(run) * 2 * Math.PI;
  run.parcels.push({ x: clamp(x, 20, W - 10), y: clamp(y, 24, H - 24), vx: Math.cos(a) * scatter, vy: Math.sin(a) * scatter, t: 0 });
}
