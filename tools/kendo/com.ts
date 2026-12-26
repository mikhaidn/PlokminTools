/** A computer player with a sword, who makes the same moves as a phone: as patient and as quick as the practice opponent. */
import { between, pickOne, type ComGame, type Roll, type Skill } from '../../src/motion/com.ts';
import { blocks, cutName, CUTS, guardAgainst, guardName, GUARDS, type Guard } from './blade.ts';
import { isOpen, TEMPER, TRAVEL, type DuelState } from './duel.ts';
import type { GameState } from './game.ts';
import { other, type Level, type Player } from './rules.ts';

const LEVEL: Record<Skill, Level> = { easy: 'calm', normal: 'keen', hard: 'fierce' };
/** It sees a cut coming this long after it was made, in ticks: a cut takes twice as long to land. */
const REACT = 13;
/** How often it looks where the other's guard is before it cuts. */
const LOOKS: Record<Skill, number> = { easy: 0.15, normal: 0.45, hard: 0.75 };

export const comSword = (now: () => { state: GameState; playerOf: (seat: number) => Player | null }, roll: Roll = Math.random): ComGame => (out, seat, skill) => {
  const { pause, spread, read, punish } = TEMPER[LEVEL[skill]];
  let guard: Guard | null = null;
  let next: number | null = null;
  /** The cut it has made up its mind about, and the exchange it has seen the end of. */
  let seen = -1;
  let last: DuelState['last'] = null;
  const hold = (to: Guard | null) => {
    if (to === guard) return;
    guard = to;
    out.act(guardName(to));
  };
  return () => {
    const { state: s, playerOf } = now();
    const place = seat();
    const me = place === null ? null : playerOf(place);
    if (me === null || s.game !== 'duel' || s.phase !== 'fight') return void (next = null);
    const wait = () => pause + between(roll, 0, spread);
    next ??= s.tick + wait() * 0.7;
    if (last !== s.last) {
      last = s.last;
      // The other one has run into its guard and is open now.
      if (last?.kind === 'block' && last.by !== me && roll() < punish) next = s.tick + between(roll, 18, 45);
    }
    if (isOpen(s, me)) return void (next = Math.max(next, s.fighters[me].openUntil + 20));
    if (s.fighters[me].cut?.live) return;
    const foe = s.fighters[other(me)];
    if (foe.cut?.live) {
      if (s.tick < foe.cut.at + REACT || seen === foe.cut.at) return;
      seen = foe.cut.at;
      if (roll() < read) hold(guardAgainst(foe.cut.cut));
      return;
    }
    if (s.tick < next) return;
    next = s.tick + TRAVEL + wait();
    if (roll() < 0.6 || isOpen(s, other(me))) {
      const open = CUTS.filter((cut) => !blocks(foe.guard, cut));
      hold(null);
      out.act(cutName(pickOne(roll, roll() < LOOKS[skill] ? open : CUTS)!), { power: between(roll, 0.4, 0.8) });
    } else hold(pickOne(roll, [...GUARDS, null]) ?? null);
  };
};
