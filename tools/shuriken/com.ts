/** A computer player's eye and arm: picks something to hit, brings its mark over, and lets go a little off. */
import { between, pickOne, slip, type ComGame, type Roll, type Skill } from '../../src/motion/com.ts';
import { fieldOf, flightTicks, placeAt, RISE, SIZE, TICKS_PER_SECOND, type GameState, type Target } from './game.ts';

/** Seconds between throws, how long it takes to notice something, and how far off it throws, in target sizes. */
const HABITS: Record<Skill, { every: readonly [number, number]; notices: number; off: number }> = {
  easy: { every: [1.5, 2.6], notices: 0.7, off: 0.8 },
  normal: { every: [1, 1.8], notices: 0.45, off: 0.62 },
  hard: { every: [0.8, 1.3], notices: 0.3, off: 0.42 },
};
const POWER = 0.6;
/** The mark takes this long to get there. */
const AIM_MS = 350;

/** What it could hit in time, if it lets go `ahead` ticks from now. */
export function inReach(s: GameState, skill: Skill, ahead: number): Target[] {
  const seen = RISE + HABITS[skill].notices * TICKS_PER_SECOND;
  const lands = s.tick + ahead + flightTicks(POWER);
  const { w } = fieldOf(s);
  return s.targets.filter((t) => t.kind !== 'cat' && !t.hit && s.tick >= t.born + seen && lands < t.until && Math.abs(placeAt(t, lands).x) < w);
}

export const comThrower = (now: () => GameState, roll: Roll = Math.random): ComGame => (out, seat, skill) => {
  const { every, off } = HABITS[skill];
  let mark = { x: 0, y: 0 };
  let at = 0;
  let aim: { from: { x: number; y: number }; target: number; dx: number; dy: number; since: number } | null = null;
  return (t) => {
    const s = now();
    const me = seat();
    if (me === null || s.phase !== 'playing' || !s.players[me]) return void (aim = null);
    const found = aim && s.targets.find((x) => x.id === aim!.target);
    // Somebody else was quicker.
    if (!found || found.hit) aim = null;
    if (!aim) {
      if (t < at) return;
      const target = pickOne(roll, inReach(s, skill, (AIM_MS / 1000) * TICKS_PER_SECOND));
      if (target) aim = { from: mark, target: target.id, dx: slip(roll, off * SIZE[target.kind]), dy: slip(roll, off * SIZE[target.kind]), since: t };
      return;
    }
    const { w, h } = fieldOf(s);
    const part = Math.min(1, (t - aim.since) / AIM_MS);
    const { x, y } = placeAt(found!, s.tick + flightTicks(POWER));
    const to = { x: Math.max(-1, Math.min(1, (x + aim.dx) / w)), y: Math.max(-1, Math.min(1, (y + aim.dy) / h)) };
    mark = { x: aim.from.x + (to.x - aim.from.x) * part, y: aim.from.y + (to.y - aim.from.y) * part };
    out.aim(mark.x, mark.y);
    if (part < 1) return;
    out.act('throw', { power: POWER, aim: mark.x, curve: mark.y });
    aim = null;
    at = t + between(roll, ...every) * 1000 - AIM_MS;
  };
};
