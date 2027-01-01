/** One climb: the swinging, the clock, and what counts as a fall. Pure. */
import { groundFor, startOf, type Mountain } from './mountain.ts';
import { standing, STANDING, step, TICK, type Aim, type Swing } from './swing.ts';

export interface Climb {
  s: Swing;
  /** Since the meadow. */
  ticks: number;
  /** How high he last stood still. */
  rest: number;
  /** The highest he ever stood still. */
  best: number;
  falls: number;
  /** How far down the fall was that just ended in this tick, or 0. */
  fell: number;
  /** He made it. The clock stops, he doesn't. */
  top: boolean;
}

/** Less than this is a slip, and nobody has to mention it. */
export const A_FALL = 3;
const STILL = 0.4;

/** At the bottom: in the middle of the meadow, or in somebody's place for a race. */
export function newClimb(on: Mountain, seat: number | null = null): Climb {
  const { x, y } = startOf(on, seat);
  return { s: standing(x, y), ticks: 0, rest: 0, best: 0, falls: 0, fell: 0, top: false };
}

/** Metres above the meadow, under his base. */
export const heightOf = (s: Swing): number => Math.max(0, s.y - STANDING);

export function stepClimb(c: Climb, aim: Aim, on: Mountain): Climb {
  const s = step(c.s, aim, groundFor(on));
  const next: Climb = { ...c, s, fell: 0, ticks: c.top ? c.ticks : c.ticks + 1 };
  if (!s.stand || Math.hypot(s.vx, s.vy) > STILL) return next;
  const at = heightOf(s);
  const down = c.rest - at;
  if (down >= A_FALL) {
    next.fell = down;
    if (!c.top) next.falls++;
  }
  next.rest = at;
  next.best = Math.max(c.best, at);
  if (s.x > on.top.left && at > on.top.y - 0.3) next.top = true;
  return next;
}

/** "4:05", or "1:02:03". */
export function clockText(ticks: number): string {
  const all = Math.floor(ticks * TICK);
  const two = (n: number) => String(n).padStart(2, '0');
  const [h, m, s] = [Math.floor(all / 3600), Math.floor(all / 60) % 60, all % 60];
  return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
}
