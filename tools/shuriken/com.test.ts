import { expect, it } from 'vitest';
import type { Skill } from '../../src/motion/com.ts';
import { dice, mean, seated } from '../../src/motion/com-testing.ts';
import { comThrower, inReach } from './com.ts';
import { finished, initialGame, stepGame, TICKS_PER_SECOND, type Input } from './game.ts';

function round(skills: readonly Skill[], seed: number): number[] {
  let s = initialGame({ seconds: 30, shape: 'wide' });
  const inputs: Input[] = [{ k: 'start', seats: [...skills.keys()], seed }];
  const hands = skills.map((skill, seat) =>
    seated(comThrower(() => s, dice(seed + seat)), seat, skill, { act: (_, { power = 0, aim = 0, curve = 0 } = {}) => void inputs.push({ k: 'throw', seat, x: aim, y: curve, power }) }),
  );
  for (let tick = 0; !finished(s) && tick < 60 * TICKS_PER_SECOND; tick++) {
    if (tick % 2) for (const think of hands) think((tick * 1000) / TICKS_PER_SECOND);
    s = stepGame(s, inputs.splice(0));
    expect(s.phase !== 'playing' || inReach(s, 'hard', 0).every((t) => t.kind !== 'cat')).toBe(true);
  }
  return skills.map((_, seat) => s.players[seat]!.score);
}

it('hits something, and more the better it is', () => {
  const rounds = Array.from({ length: 12 }, (_, n) => round(['easy', 'normal', 'hard'], n * 100 + 1));
  const [easy, normal, hard] = [0, 1, 2].map((p) => mean(rounds.map((r) => r[p]!)));
  expect(easy).toBeGreaterThan(8);
  expect(normal).toBeGreaterThan(easy! * 1.4);
  expect(hard).toBeGreaterThan(normal! * 1.3);
});
