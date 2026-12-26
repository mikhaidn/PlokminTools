/** A computer player's arm: looks at the pins that stand, aims for the pocket or the middle of them, and is off by a little. */
import { between, slip, type ComGame, type Roll, type Skill } from '../../src/motion/com.ts';
import { AIM_REACH, HEAD_PIN, type Pin } from './pins.ts';
import type { GameState } from './game.ts';

export interface Throw {
  power: number;
  aim: number;
  curve: number;
}

/** How far off it aims, as somebody would say it: 1 is all the way across. */
const OFF: Record<Skill, number> = { easy: 0.4, normal: 0.2, hard: 0.05 };
/** Straight into the pocket, beside the head pin. */
const POCKET = 0.1;
/** Swings its arm for this long, after waiting a little. */
const SWING_MS = 700;

export function aimAt(pins: readonly Pin[], skill: Skill, roll: Roll): Throw {
  const up = pins.filter((p) => !p.down);
  const middle = up.reduce((sum, p) => sum + p.x / p.z, 0) / (up.length || 1);
  // Between two pins that are far apart there is nothing to hit, so it goes for one of them.
  const near = [...up].sort((a, b) => Math.abs(a.x / a.z - middle) - Math.abs(b.x / b.z - middle))[0];
  const aim = up.length === pins.length && pins.length === 10 ? POCKET * (roll() < 0.5 ? -1 : 1) : near ? ((near.x / near.z) * HEAD_PIN) / AIM_REACH : 0;
  return { power: between(roll, 0.45, 0.75), aim: Math.max(-1, Math.min(1, aim + slip(roll, OFF[skill]))), curve: slip(roll, OFF[skill] / 5) };
}

export const comBowler = (now: () => { state: GameState; laneAt: (seat: number) => number | null }, roll: Roll = Math.random): ComGame => (out, seat, skill) => {
  let next: { at: number; ball: Throw } | null = null;
  return (t) => {
    const { state, laneAt } = now();
    const me = seat();
    const lane = me === null ? undefined : state.lanes[laneAt(me) ?? -1];
    if (state.phase !== 'playing' || lane?.phase !== 'ready') return void (next = null);
    if (!next) {
      next = { at: t + between(roll, 500, 1600) + SWING_MS, ball: aimAt(lane.pins, skill, roll) };
      return out.act('grip', { aim: next.ball.aim });
    }
    const left = next.at - t;
    if (left > 0) return void (left < SWING_MS && out.aim(next.ball.aim, next.ball.power * (1 - left / SWING_MS)));
    out.aim(next.ball.aim, -1);
    out.act('bowl', next.ball);
    next = null;
  };
};
