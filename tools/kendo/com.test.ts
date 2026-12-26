import { expect, it } from 'vitest';
import type { Skill } from '../../src/motion/com.ts';
import { dice, seated } from '../../src/motion/com-testing.ts';
import { readMove } from './blade.ts';
import { comSword } from './com.ts';
import { matchOver } from './duel.ts';
import { initialGame, stepGame } from './game.ts';
import { MS_PER_TICK, TICKS_PER_SECOND, type Input, type Player } from './rules.ts';

function duel(skills: readonly [Skill, Skill], seed: number): { winner: Player; seconds: number; guards: number } {
  let s = initialGame(seed, { mode: 'versus', level: 'keen' });
  let guards = 0;
  const inputs: Input[] = [{ k: 'start' }];
  const hands = skills.map((skill, seat) =>
    seated(comSword(() => ({ state: s, playerOf: (n) => n as Player }), dice(seed + seat)), seat, skill, {
      act: (name, { power = 0 } = {}) => {
        const move = readMove(name)!;
        if (move.k === 'guard' && move.guard) guards++;
        const player = seat as Player;
        inputs.push(move.k === 'cut' ? { k: 'cut', player, cut: move.cut, power, peak: s.tick } : { k: 'guard', player, guard: move.guard });
      },
    }),
  );
  while (s.game === 'duel' && !matchOver(s) && s.tick < 120 * TICKS_PER_SECOND) {
    for (const think of hands) think(s.tick * MS_PER_TICK);
    s = stepGame(s, inputs.splice(0));
  }
  if (s.game !== 'duel') throw new Error('Not a duel');
  expect(matchOver(s)).toBe(true);
  return { winner: s.score[0] > s.score[1] ? 0 : 1, seconds: s.tick / TICKS_PER_SECOND, guards };
}

it('cuts and guards until somebody has won, and wins more often the better it is', () => {
  const duels = Array.from({ length: 30 }, (_, n) => ({ better: n % 2, ...duel(n % 2 ? ['easy', 'hard'] : ['hard', 'easy'], n * 10) }));
  expect(duels.filter((d) => d.winner === d.better).length).toBeGreaterThan(20);
  expect(duels.some((d) => d.guards > 0)).toBe(true);
});
