import { describe, expect, it } from 'vitest';
import { LINE, setUp, ZONE } from './jobs.ts';
import { beadsOf, inkFor, join, lengthOf, Pen, pointsOf, tidy, Walls } from './line.ts';

const pen = (job: Parameters<typeof setUp>[0], ink = 10) => new Pen(new Walls(setUp(job, 1, 3)), ink);

describe('the pen', () => {
  it('runs out', () => {
    const p = pen('catch', 3);
    p.down({ x: -4, y: -5 });
    p.move({ x: 4, y: -5 });
    expect(lengthOf(p.line)).toBeCloseTo(3, 0);
    expect(p.left).toBe(0);
  });
  it('has all of its ink again for a new line', () => {
    const p = pen('catch', 3);
    p.down({ x: -4, y: -5 });
    p.move({ x: 4, y: -5 });
    p.down({ x: 0, y: -2 });
    expect(p.left).toBe(1);
    expect(p.line).toHaveLength(2);
  });
  it('goes around the egg and not through it, even in one jump', () => {
    const setup = setUp('fall', 1, 3);
    const egg = setup.eggs[0]!;
    const p = new Pen(new Walls(setup), 20);
    p.down({ x: egg.x - 2, y: egg.y + 0.1 });
    p.move({ x: egg.x + 2, y: egg.y - 0.1 });
    for (const s of pointsOf(p.line)) expect(Math.hypot(s.x - egg.x, s.y - egg.y - 0.08)).toBeGreaterThan(0.42 + LINE);
  });
  it('stays above the stove, and inside the picture', () => {
    const p = pen('catch', 60);
    p.down({ x: 0, y: -1 });
    for (const to of [{ x: 0, y: 3 }, { x: 30, y: -1 }, { x: 0, y: -40 }]) p.move(to);
    for (const s of pointsOf(p.line)) {
      expect(s.y).toBeLessThan(-LINE);
      expect(s.y).toBeGreaterThanOrEqual(ZONE.y);
      expect(Math.abs(s.x)).toBeLessThanOrEqual(ZONE.w / 2);
    }
  });
});

it('shares the ink out, and has a little more of it for company', () => {
  const setup = setUp('roof', 1, 1);
  const feel = { ink: 1, more: 0.12 };
  expect(inkFor(setup, 1, feel)).toBe(setup.ink);
  expect(inkFor(setup, 4, feel)).toBeLessThan(setup.ink / 2);
  expect(inkFor(setup, 4, feel) * 4).toBeGreaterThan(setup.ink);
});

it('sends a line without what nobody would miss', () => {
  const line = Array.from({ length: 100 }, (_, i) => [i / 20, 0]).flat();
  expect(tidy(line)).toEqual([0, 0, 4.95, 0]);
  const round = Array.from({ length: 200 }, (_, i) => [Math.cos(i / 32), Math.sin(i / 32)]).flat();
  expect(tidy(round).length).toBeLessThan(80);
  expect(lengthOf(tidy(round))).toBeCloseTo(lengthOf(round), 1);
});

it('sticks lines together where they touch, and only there', () => {
  const beads = [[-3, -2, 0, -2], [0.3, -2, 3, -2], [0, -6, 3, -6]].map(beadsOf);
  const { groups, joints } = join(beads, 0.5);
  expect(groups).toEqual([[0, 1], [2]]);
  expect(joints).toHaveLength(1);
  expect(join(beads, 0.2).groups).toHaveLength(3);
});
it('sticks a handle on in two places', () => {
  const beads = [[-2, 0, 2, 0], [-2, 0.2, -2, 3, 2, 3, 2, 0.2]].map(beadsOf);
  expect(join(beads, 0.5).joints).toHaveLength(2);
});
