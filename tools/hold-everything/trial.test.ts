import { describe, expect, it } from 'vitest';
import { ideaFor } from './cook.ts';
import { USUAL } from './feel.ts';
import { dice, JOBS, setUp } from './jobs.ts';
import { inkFor, lengthOf, tidy } from './line.ts';
import { play, poseAt } from './trial.ts';

describe.each(JOBS)('%s', (job) => {
  it('is the same for the same seed, and the other way round for some', () => {
    const [a, b] = [setUp(job, 3, 77), setUp(job, 3, 77)];
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    const ways = new Set(Array.from({ length: 12 }, (_, i) => setUp(job, 3, i).flip));
    expect(ways.size).toBe(job === 'hill' ? 1 : 2);
  });
  it('needs somebody to do something', () => {
    for (let level = 1; level <= 6; level += 1) expect(play(setUp(job, level, level * 31), [], USUAL).ok).toBe(false);
  });
  it('can be done with the ink there is', () => {
    const went = [1, 2, 3, 4, 5, 6].map((level) => {
      const setup = setUp(job, level, level * 7);
      const lines = ideaFor(setup, setup.ink, 0.1, dice(level)).map(tidy);
      expect(lines.reduce((sum, l) => sum + lengthOf(l), 0)).toBeLessThanOrEqual(inkFor(setup, 1, USUAL) + 0.3);
      return play(setup, lines, USUAL).ok;
    });
    expect(went.filter(Boolean).length).toBeGreaterThanOrEqual(job === 'hook' ? 2 : 5);
  });
});

it('happens the same way every time', () => {
  const setup = setUp('roof', 4, 5);
  const lines = ideaFor(setup, setup.ink, 0.4, dice(2));
  const [a, b] = [play(setup, lines, USUAL), play(setup, lines, USUAL)];
  expect(a.decided).toBe(b.decided);
  expect(a.actors[0]!.poses).toEqual(b.actors[0]!.poses);
});
it('says who carried it', () => {
  const setup = setUp('bridge', 1, 7);
  const held = ideaFor(setup, setup.ink, 0);
  const take = play(setup, [held[0]!, [-4, -9.8, -3, -9.8]], USUAL);
  expect(take.ok).toBe(true);
  expect(take.carried[0]! + take.carried[1]!).toBeCloseTo(1);
  expect(take.carried[0]!).toBeGreaterThan(0.6);
  expect(take.stuck).toEqual([false, false]);
});
it('stops the moment the timer rings, and shows a little more of it when it goes wrong', () => {
  const lost = play(setUp('table', 2, 1), [], USUAL);
  expect(lost.happened.some((h) => h.kind === 'fried' && h.last)).toBe(true);
  expect(lost.frames).toBeGreaterThan(lost.decided + 30);
  const setup = setUp('catch', 1, 7);
  const kept = play(setup, ideaFor(setup, setup.ink, 0), USUAL);
  const actor = kept.actors[kept.eggs[0]!]!;
  expect(poseAt(actor, kept.frames - 1)).toEqual(poseAt(actor, kept.decided));
});
