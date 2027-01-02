/** Who is out at night, and how they move. Pure, apart from changing the run it is given. */
import { H, W } from './rules.ts';
import { aimed, crowd, ember, fan, levelOf, nearest, ring, roll, stageOf, walls, type Foe, type Run } from './state.ts';
import type { Spawn } from './stages.ts';

export const FOE_KINDS = ['moth', 'lamp', 'kite', 'signal', 'burr', 'bat', 'crate', 'porter', 'crusher', 'puffer', 'meteor'] as const;
export type FoeKind = (typeof FOE_KINDS)[number];

export interface FoeRule {
  hp: number;
  /** What can be hit, and what hits: a circle, or for a crusher half its width. */
  r: number;
  score: number;
  /** Stands on the ground or hangs from the ceiling, and goes by with it. */
  fixed?: true;
  /** Nothing breaks it. */
  solid?: true;
}
export const FOES: Readonly<Record<FoeKind, FoeRule>> = {
  moth: { hp: 1, r: 8, score: 50 },
  lamp: { hp: 5, r: 10, score: 150 },
  kite: { hp: 2, r: 9, score: 80 },
  signal: { hp: 4, r: 9, score: 120, fixed: true },
  burr: { hp: 6, r: 11, score: 150, fixed: true },
  bat: { hp: 2, r: 8, score: 80 },
  crate: { hp: 5, r: 11, score: 30, fixed: true },
  porter: { hp: 3, r: 10, score: 100 },
  crusher: { hp: 1, r: 13, score: 0, fixed: true, solid: true },
  puffer: { hp: 7, r: 12, score: 180 },
  meteor: { hp: 3, r: 9, score: 100 },
};
/** How long a crusher takes to come out and go back in. */
const CRUSH = 190;
/** How far off the wall a signal's lamp is. */
const POST = 13;

export function enter(run: Run, spawn: Spawn): void {
  const rule = FOES[spawn.kind];
  const x = W + 16;
  const over = spawn.flip !== undefined && flipped(run, spawn.flip);
  const { top, bottom } = walls(run, x);
  const up = spawn.up ?? false;
  const y = spawn.kind === 'signal' ? (up ? top + POST : bottom - POST) : over ? H - spawn.y : spawn.y;
  add(run, spawn.kind, x, y, { up, group: spawn.group ?? 0, turn: spawn.turn ?? 0, hp: rule.hp });
}
/** Which way up a group is tonight. */
const flipped = (run: Run, group: number): boolean => roll({ dice: run.seed ^ Math.imul(group, 0x9e3779b1) }) < 0.5;

export function add(run: Run, kind: FoeKind, x: number, y: number, more: Partial<Foe> = {}): Foe {
  const foe: Foe = { id: run.ids++, kind, x, y, vx: 0, vy: 0, t: 0, y0: y, turn: 0, up: false, group: 0, hurt: 99, ...more, hp: Math.max(1, Math.round((more.hp ?? FOES[kind].hp) * levelOf(run).tough * crowd(run))) };
  run.foes.push(foe);
  return foe;
}

/** Where a crusher is: the height of the end of each of its two jaws. They never quite meet. */
export function jaws(run: Run, foe: Foe): { top: number; bottom: number } {
  const { top, bottom } = walls(run, foe.x);
  const room = bottom - top;
  const shut = ((1 - Math.cos((2 * Math.PI * (foe.t + foe.turn)) / CRUSH)) / 2) ** 2;
  const sway = Math.sin(foe.id * 2.1) * room * 0.16;
  const half = room / 2 - (room / 2 - 25) * shut;
  const middle = (top + bottom) / 2 + sway * shut;
  return { top: middle - half, bottom: middle + half };
}

/** Every `n` ticks, as far as the timetable lets them. Never from the edge, and never right on top of somebody. */
function due(run: Run, foe: Foe, n: number, first = n / 2): boolean {
  if (foe.x > W - 6 || foe.x < 70) return false;
  const wait = Math.max(1, Math.round(n * levelOf(run).wait));
  return (foe.t + foe.turn) % wait === Math.round(first) % wait;
}

export function move(run: Run, foe: Foe): void {
  const { pace } = stageOf(run);
  foe.t++;
  foe.hurt++;
  const { t } = foe;
  switch (foe.kind) {
    case 'moth':
      foe.x -= 1.9;
      foe.y = foe.y0 + Math.sin(t / 21) * 26;
      break;
    case 'bat': {
      // Past you, round, and out the way they came.
      const turn = 150;
      foe.x += t < turn ? -3.1 + 3.1 * (t / turn) ** 3 * 2 : 2.6;
      foe.y += Math.sin(t / 30 + 0.5) * (foe.y0 < H / 2 ? 1.25 : -1.25);
      break;
    }
    case 'kite': {
      const to = nearest(run, foe);
      if (t < 46) foe.x -= 2.4;
      else {
        if (t === 46) [foe.vx, foe.vy] = [-3.1, Math.max(-1.7, Math.min(1.7, (to.y - foe.y) / 50))];
        foe.x += foe.vx;
        foe.y += foe.vy;
      }
      break;
    }
    case 'lamp':
      foe.x -= foe.x > W * 0.72 ? 1.7 : 0.45;
      foe.y = foe.y0 + Math.sin(t / 40) * 16;
      if (due(run, foe, 95, 60)) ember(run, foe, aimed(run, foe), 1.9);
      break;
    case 'porter':
      foe.x -= 1.15;
      foe.y = foe.y0 + Math.sin(t / 34) * 20;
      break;
    case 'signal': {
      foe.x -= pace;
      const { top, bottom } = walls(run, foe.x);
      foe.y = foe.up ? top + POST : bottom - POST;
      if (due(run, foe, 110, 55)) fan(run, foe, run.level === 'redeye' ? 3 : 1, 0.5, 1.8);
      break;
    }
    case 'burr':
    case 'crate':
    case 'crusher':
      foe.x -= pace;
      break;
    case 'puffer':
      foe.x -= 1;
      foe.y = foe.y0 + Math.sin(t / 50 + foe.id) * 24;
      if (due(run, foe, 150, 90)) ring(run, foe, 8, 1.35, foe.id, 'bubble');
      break;
    case 'meteor':
      foe.x += foe.vx;
      foe.y += foe.vy;
  }
}

/** What it does when it goes. */
export function burst(run: Run, foe: Foe): void {
  if (foe.kind === 'burr') ring(run, foe, run.level === 'milk' ? 5 : 8, 1.7, foe.id);
  if (foe.kind === 'moth' && run.level === 'redeye' && foe.x > 120) ember(run, foe, aimed(run, foe), 1.6, 'dust');
}
