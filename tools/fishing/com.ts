/** A computer player on the pier: casts near a fish, waits, pulls up when it bites, leans against its runs and winds while it rests. */
import { between, pickOne, slip, type ComGame, type Roll, type Skill } from '../../src/motion/com.ts';
import { castTo, FURTHEST, NEAREST, placeOf, shore, type LakeState } from './lake.ts';
import type { Lean } from './rod.ts';

/** How long it takes to pull, and to lean (ms), turns of the reel a second, how tight it lets the line get, and how far off it casts, in metres. */
const HABITS: Record<Skill, { pulls: readonly [number, number]; leans: number; winds: number; tight: number; off: number }> = {
  easy: { pulls: [900, 1900], leans: 1100, winds: 1.3, tight: 0.7, off: 3 },
  normal: { pulls: [450, 1100], leans: 650, winds: 1.7, tight: 0.75, off: 1.6 },
  hard: { pulls: [250, 600], leans: 350, winds: 2.4, tight: 0.8, off: 0.7 },
};
const CAST_MS = 800;
/** Nothing has looked at the line for this long, so it tries elsewhere. */
const DULL_MS = 9000;
/** The reel is said to have turned this often. */
const REEL_MS = 100;

/** Somewhere near a fish that nobody has, and not too far to bring it back from. */
export function castAt(s: LakeState, seat: number, skill: Skill, roll: Roll): { power: number; aim: number } {
  const from = placeOf(seat, s.lines.length);
  const free = s.fish.filter((f) => f.after === null && f.z > NEAREST && f.z < FURTHEST - 6 && Math.abs(f.x - from) < f.z * 0.55);
  // Who is good at it goes for the bigger of two.
  const [one, two] = [pickOne(roll, free), pickOne(roll, free)];
  const fish = skill === 'hard' && one && two && two.weight > one.weight ? two : one;
  const { off } = HABITS[skill];
  const z = (fish?.z ?? between(roll, 8, 15)) + slip(roll, off);
  return castTo(from, { x: Math.max(-shore(z), Math.min(shore(z), (fish?.x ?? from) + slip(roll, off))), z });
}

export const comAngler = (now: () => LakeState, roll: Roll = Math.random): ComGame => (out, seat, skill) => {
  const { pulls, leans, winds, tight } = HABITS[skill];
  let cast: { at: number; power: number; aim: number } | null = null;
  let since: { phase: string; run: Lean | null; at: number } = { phase: '', run: null, at: 0 };
  let pullAt = 0;
  let lean: Lean = 0;
  let wound = 0;
  const holdRod = (way: Lean) => {
    if (way === lean) return;
    lean = way;
    out.act('lean', { aim: way });
  };
  const wind = (t: number, rate: number) => {
    if (t - wound < REEL_MS) return;
    out.act('reel', { power: (rate * Math.min(2 * REEL_MS, t - wound)) / 1000 });
    wound = t;
  };
  return (t) => {
    const s = now();
    const me = seat();
    const line = me === null ? undefined : s.lines[me];
    if (me === null || !line || s.phase !== 'fishing') return void (cast = null);
    if (since.phase !== line.phase || since.run !== line.run) {
      if (line.phase === 'bite') pullAt = t + between(roll, ...pulls);
      since = { phase: line.phase, run: line.run, at: t };
    }
    if (line.phase !== 'in') cast = null;
    switch (line.phase) {
      case 'in': {
        holdRod(0);
        cast ??= { at: t + between(roll, 500, 1500) + CAST_MS, ...castAt(s, me, skill, roll) };
        const left = cast.at - t;
        if (left > CAST_MS) return;
        if (left > 0) return out.aim(cast.aim, cast.power * (1 - left / CAST_MS));
        out.aim(cast.aim, -1);
        out.act('cast', { power: cast.power, aim: cast.aim });
        return void (cast = null);
      }
      case 'air':
        return;
      case 'out':
        // A line that moves now and then is looked at sooner. One that nobody looks at comes back in.
        if (line.fish === null && (t - since.at > DULL_MS || (t - since.at) % 2600 < 250)) wind(t, t - since.at > DULL_MS ? 3 : 1);
        return;
      case 'bite':
        if (t >= pullAt) out.act('pull');
        return;
      case 'fight':
        if (line.run === null) {
          holdRod(0);
          if (line.tension < tight) wind(t, winds);
        } else if (t - since.at > leans) {
          holdRod(-line.run as Lean);
          if (skill === 'hard' && line.tension < 0.5) wind(t, 1.5);
        }
        return;
    }
  };
};
