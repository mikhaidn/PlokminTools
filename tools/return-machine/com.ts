/** A computer player with a racket, against the wall: always gets to the ball, and hits it a little early or late. */
import { between, slip, type ComGame, type Roll, type Skill } from '../../src/motion/com.ts';
import type { GameState } from './tennis/game.ts';
import { MS_PER_TICK, type Player } from './tennis/sim.ts';

/** How far off its timing is, in ms, and how often it is caught out. */
const HABITS: Record<Skill, { off: number; slips: number }> = {
  easy: { off: 72, slips: 0.2 },
  normal: { off: 60, slips: 0.12 },
  hard: { off: 48, slips: 0.07 },
};

/** `tick` is where a swing made now would be put, on a screen that is late as well. */
export const comRacket = (now: () => { state: GameState; tick: number; playerOf: (seat: number) => Player | null }, roll: Roll = Math.random): ComGame => (out, seat, skill) => {
  const { off, slips } = HABITS[skill];
  let plan: { arrives: number; at: number } | null = null;
  return () => {
    const { state: s, tick, playerOf } = now();
    const place = seat();
    const me = place === null ? null : playerOf(place);
    if (me === null || s.game !== 'wall' || s.phase !== 'rally' || s.turn !== me || !s.arrival) return void (plan = null);
    if (plan?.arrives !== s.arrival.tick) plan = { arrives: s.arrival.tick, at: s.arrival.tick + slip(roll, roll() < slips ? off * 3 : off) / MS_PER_TICK };
    if (tick < plan.at) return;
    // Topspin more often than backspin, and seldom flat out.
    out.swing({ power: between(roll, 0.35, 0.85), lift: between(roll, -0.6, 0.9), curve: between(roll, -0.4, 0.4) });
    plan = { ...plan, at: Infinity };
  };
};
