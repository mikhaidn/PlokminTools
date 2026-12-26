import { describe, expect, it } from 'vitest';
import type { Skill } from '../../src/motion/com.ts';
import { dice, mean, seated } from '../../src/motion/com-testing.ts';
import { comAngler } from './com.ts';
import { castTo, initialLake, landing, placeOf, stepLake, TICKS_PER_SECOND, totalOf, type Input } from './lake.ts';
import type { Lean } from './rod.ts';

function minute(skills: readonly Skill[], seed: number): { kilos: number[]; fish: number[] } {
  let s = initialLake({ minutes: 1 });
  const inputs: Input[] = [{ k: 'start', players: skills.length, seed }];
  const hands = skills.map((skill, seat) =>
    seated(comAngler(() => s, dice(seed + seat)), seat, skill, {
      act: (name, { power = 0, aim = 0 } = {}) => void inputs.push(name === 'cast' ? { k: 'cast', seat, power, aim } : name === 'reel' ? { k: 'reel', seat, turns: power } : name === 'lean' ? { k: 'lean', seat, way: aim as Lean } : { k: 'pull', seat }),
    }),
  );
  for (let tick = 0; tick < 80 * TICKS_PER_SECOND; tick++) {
    for (const think of hands) think((tick * 1000) / TICKS_PER_SECOND);
    s = stepLake(s, inputs.splice(0));
  }
  expect(s.phase).toBe('idle');
  return { kilos: s.lines.map(totalOf), fish: s.lines.map((l) => l.catches.length) };
}

describe('a computer player on the pier', () => {
  it('casts to where it means to', () => {
    for (const [seat, x, z] of [[0, -4, 12], [2, 3, 20], [1, 0, 6]] as const) {
      const from = placeOf(seat, 3);
      const there = landing(from, castTo(from, { x, z }));
      expect(there.x).toBeCloseTo(x);
      expect(there.z).toBeCloseTo(z);
    }
  });
  it('brings fish in, and more the better it is', () => {
    const all = Array.from({ length: 12 }, (_, n) => minute(['easy', 'normal', 'hard'], n * 100 + 1));
    const [easy, normal, hard] = [0, 1, 2].map((p) => mean(all.map((m) => m.kilos[p]!)));
    expect(mean(all.map((m) => m.fish[0]!))).toBeGreaterThan(1.5);
    expect(normal).toBeGreaterThan(easy! * 1.2);
    expect(hard).toBeGreaterThan(normal! * 1.2);
  });
});
