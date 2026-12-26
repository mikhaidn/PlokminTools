import { expect, it } from 'vitest';
import type { Skill } from '../../src/motion/com.ts';
import { dice, mean, seated } from '../../src/motion/com-testing.ts';
import { comBowler } from './com.ts';
import { cardOf, finished, initialGame, stepGame, TICKS_PER_SECOND, type Input } from './game.ts';

/** Everybody bowls three frames on a lane of their own. */
function evening(skills: readonly Skill[], seed: number): { scores: number[]; seconds: number } {
  let s = initialGame({ mode: 'together', players: skills.length as 4, frames: 3 });
  const inputs: Input[] = [{ k: 'start' }];
  const hands = skills.map((skill, lane) =>
    seated(comBowler(() => ({ state: s, laneAt: (seat) => seat }), dice(seed + lane)), lane, skill, {
      act: (name, { power = 0, aim = 0, curve = 0 } = {}) => void inputs.push(name === 'grip' ? { k: 'grip', lane, aim } : { k: 'bowl', lane, power, aim, hook: curve }),
    }),
  );
  let ticks = 0;
  for (; !finished(s) && ticks < 120 * TICKS_PER_SECOND; ticks++) {
    for (const think of hands) think((ticks * 1000) / TICKS_PER_SECOND);
    s = stepGame(s, inputs.splice(0));
  }
  expect(finished(s)).toBe(true);
  return { scores: skills.map((_, p) => cardOf(s, p).total), seconds: ticks / TICKS_PER_SECOND };
}

it('bowls all of its frames without holding anybody up, and better the better it is', () => {
  const evenings = Array.from({ length: 12 }, (_, n) => evening(['easy', 'normal', 'hard'], n * 100));
  const [easy, normal, hard] = [0, 1, 2].map((p) => mean(evenings.map((e) => e.scores[p]!)));
  expect(easy).toBeGreaterThan(15);
  expect(normal).toBeGreaterThan(easy! + 3);
  expect(hard).toBeGreaterThan(normal! + 3);
  // Not even the best is a machine.
  expect(hard).toBeLessThan(85);
  for (const { seconds } of evenings) expect(seconds).toBeLessThan(75);
});
