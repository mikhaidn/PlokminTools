/** A computer player in the town: takes a moment over everything, as people do, and knows a good way when it sees one. */
import { between, Pause, pickOne, type ComGame, type Roll, type Skill } from '../../src/motion/com.ts';
import type { Seat } from '../../src/motion/seats.ts';
import type { Kind } from './map.ts';
import { here, LAMP_PRICE, lightOf, prospect, type Town } from './town.ts';
import { choiceFor, type Ask, type Choice } from './view.ts';

/** How often it does what comes to mind instead of what is best. */
const WHIMS: Record<Skill, number> = { easy: 0.6, normal: 0.25, hard: 0 };
/** What it is worth to end up there, in matches, more or less. Whoever is good at the games likes a duel. */
const ENDS: Record<Kind, number> = { matches: 3, lamp: 0, door: 1, duel: 1.5, gust: -3 };
/** Somebody has to have seen the last thing happen first. */
const THINKS: Record<NonNullable<Choice>['k'], readonly [number, number]> = { throw: [500, 2600], take: [900, 2400], challenge: [1600, 3000], bet: [900, 3200] };

/** What a way is worth: a lamp is, and more so if it is taken from somebody. */
export function worthOf(t: Town, seat: Seat, way: readonly number[]): number {
  const { lights, cost, end } = prospect(t, seat, way);
  const lamps = lights.reduce((sum, at) => sum + (at === t.cat ? 2 : 1) * (t.lamps.get(at)!.owner === null ? 1 : 1.6), 0);
  return lamps * 2 * LAMP_PRICE - cost / 2 + ENDS[end];
}

/** `real` says who isn't a computer player: a duel is with one of them if it can be, because nobody came to watch computers play each other. */
export function pickFor(t: Town, seat: Seat, choice: Exclude<Choice, null | { k: 'throw' }>, skill: Skill, roll: Roll, real: (seat: Seat) => boolean): number {
  const all = choice.k === 'take' ? choice.ways.map(({ way }) => worthOf(t, seat, way)) : choice.whom.map((whom) => lightOf(t, whom));
  const people = choice.k === 'challenge' ? choice.whom.flatMap((whom, i) => (real(whom) ? [i] : [])) : [];
  const among = people.length ? people : [...all.keys()];
  const best = Math.max(...among.map((i) => all[i]!));
  const good = among.filter((i) => all[i] === best || roll() < WHIMS[skill]);
  return pickOne(roll, good)!;
}

/** The town waits while nobody real is there. */
export const comWalker = (now: () => { town: Town; real: (seat: Seat) => boolean }, roll: Roll = Math.random): ComGame => (out, seat, skill) => {
  const pause = new Pause();
  return (t) => {
    const { town, real } = now();
    const me = seat();
    const choice = me === null || !here(town).some(real) ? null : choiceFor(town, me, () => '');
    if (me === null || !choice) return;
    if (!pause.over(`${town.round} ${choice.k}`, t, () => between(roll, ...THINKS[choice.k]))) return;
    out.tell((choice.k === 'throw' ? { k: 'throw' } : { k: 'pick', i: pickFor(town, me, choice, skill, roll, real) }) satisfies Ask);
  };
};
