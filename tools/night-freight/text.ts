/** The words. Pure. */
import { BOSSES, type BossKind } from './bosses.ts';
import { giftFor, LEVELS, MOST_PARCELS, type Gift } from './rules.ts';
import type { Oddity, Run } from './state.ts';
import { stageOf } from './state.ts';

export const GIFTS: Readonly<Record<Gift, { name: string; does: string }>> = {
  coal: { name: 'Coal', does: 'The engine shoots harder' },
  lantern: { name: 'Lantern car', does: 'Shoots wide' },
  rocket: { name: 'Rocket car', does: 'Rockets that find somebody' },
  beam: { name: 'Beam car', does: 'Goes through everything' },
  whistle: { name: 'The whistle', does: 'Clears the sky' },
};
export const giftName = (parcels: number): string => {
  const gift = giftFor(parcels);
  return gift ? GIFTS[gift].name : 'No parcels';
};
/** On the button. */
export const openText = (parcels: number): string => (parcels ? `Open ${parcels}: ${giftName(parcels)}` : 'Collect parcels');
export const rackText = (parcels: number): string => `${parcels} of ${MOST_PARCELS} parcels`;

export const scoreText = (score: number): string => Math.round(score).toLocaleString('en-US');
export const parcelsText = (n: number): string => `${n} parcel${n === 1 ? '' : 's'}`;
export const spareText = (n: number): string => (n ? `${n} spare engine${n === 1 ? '' : 's'}` : 'Last engine');

const ODD: Readonly<Record<Oddity, readonly [string, string]>> = {
  ghost: ['You have company', 'The old 11:40 still runs, some nights.'],
  meteors: ['Falling rocks', 'The sign was right, for once.'],
  letters: ['Somebody’s mail', 'It came open in the wind.'],
};
const LATE: Readonly<Record<BossKind, string>> = {
  clock: 'He had stopped anyway.',
  moth: 'She went back to the moon.',
  glim: 'Lights out.',
  express: 'And that is the last of it. Look, it’s morning.',
};

/** What to say across the picture, or nothing. */
export function callFor(run: Run): { title: string; text: string } | null {
  const stage = stageOf(run);
  if (run.phase === 'ready') return { title: stage.name, text: stage.note };
  if (run.phase === 'clear') return { title: `${BOSSES[stage.boss].name} is out of the way`, text: LATE[stage.boss] };
  if (run.phase === 'done') return { title: 'All delivered', text: `${parcelsText(run.delivered)} handed over unopened, ${scoreText(run.score)} points` };
  if (run.phase === 'over') return { title: 'End of the line', text: `${scoreText(run.score)} points, as far as ${stage.name}` };
  const { odd } = run;
  if (run.phase === 'fly' && odd && odd.t >= 0 && odd.t < 170) return { title: ODD[odd.what][0], text: ODD[odd.what][1] };
  return null;
}
export const levelName = (run: Run): string => LEVELS[run.level].name;
