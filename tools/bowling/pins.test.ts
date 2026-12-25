import { describe, expect, it } from 'vitest';
import { AIM_REACH, atRest, HEAD_PIN, isSplit, LANE_HALF, rack, standing, stepLane, throwBall, type Ball, type Pin } from './pins.ts';

function bowl(power: number, aim: number, hook: number): { left: number[]; ball: Ball; entry: number; ticks: number; pins: readonly Pin[] } {
  let ball: Ball | null = throwBall(power, aim, hook);
  let pins: readonly Pin[] = rack();
  let entry = 0;
  let ticks = 0;
  while (!(ball!.gone && atRest(pins)) && ticks < 2000) {
    ({ ball, pins } = stepLane(ball, pins, 1 / 120));
    if (ball!.z < HEAD_PIN - 0.2) entry = ball!.x;
    ticks++;
  }
  return { left: standing(pins).map((p) => p.id + 1), ball: ball!, entry, ticks, pins };
}

const spread = Array.from({ length: 101 }, (_, i) => bowl(0.2 + 0.006 * i, ((i * 37) % 101) / 101 - 0.5, 0));

describe('pins', () => {
  it('always do the same thing for the same ball', () => {
    expect(bowl(0.43, 0.13, -0.2)).toEqual(bowl(0.43, 0.13, -0.2));
  });

  it('settle within a few seconds, and inside the pit', () => {
    for (const b of spread) {
      expect(b.ticks).toBeLessThan(9 * 120);
      for (const p of b.pins) {
        expect(Number.isFinite(p.x + p.y + p.z)).toBe(true);
        expect(Math.abs(p.x)).toBeLessThan(0.8);
      }
    }
  });

  it('reward the pocket over dead centre and the edges', () => {
    const strikes = (lo: number, hi: number) => {
      const balls = Array.from({ length: 100 }, (_, i) => bowl((i % 10) / 10, (lo + ((hi - lo) * i) / 99) / AIM_REACH, 0));
      return balls.filter((b) => !b.left.length).length;
    };
    expect(strikes(0.06, 0.1)).toBeGreaterThan(45);
    expect(strikes(-0.015, 0.015)).toBeLessThan(20);
    expect(strikes(0.2, 0.5)).toBeLessThan(5); // luck happens
  });

  it('mirror left and right', () => {
    const right = bowl(0.5, 0.42, 0).left;
    const mirrored = bowl(0.5, -0.42, 0).left.map((n) => [1, 3, 2, 6, 5, 4, 10, 9, 8, 7][n - 1]!).sort((a, b) => a - b);
    expect(mirrored).toEqual(right);
  });

  it('are missed by a ball in the gutter', () => {
    const b = bowl(0.5, 1, 0);
    expect(b.ball.gutter).toBe(true);
    expect(b.left).toHaveLength(10);
  });
});

describe('throwBall', () => {
  it('goes where it is aimed, and hooks late', () => {
    expect(bowl(0.5, 0.5, 0).entry).toBeCloseTo(0.33, 1);
    let ball: Ball | null = throwBall(0.4, 0, -1);
    while (ball!.z < 8) ({ ball } = stepLane(ball, [], 1 / 120));
    expect(ball!.x).toBe(0);
    while (ball!.z < HEAD_PIN - 1) ({ ball } = stepLane(ball, [], 1 / 120));
    expect(ball!.x).toBeLessThan(-0.25);
    expect(ball!.x).toBeGreaterThan(-LANE_HALF);
  });

  it('hooks more when slower', () => {
    expect(bowl(0, 0.5, -0.5).entry).toBeLessThan(bowl(1, 0.5, -0.5).entry);
  });
});

describe('isSplit', () => {
  const only = (...ids: number[]) => rack().filter((p) => ids.includes(p.id + 1));
  it('knows the famous ones', () => {
    expect(isSplit(only(7, 10))).toBe(true);
    expect(isSplit(only(4, 6, 7, 10))).toBe(true);
    expect(isSplit(only(2, 7))).toBe(true);
    expect(isSplit(only(6, 10))).toBe(false);
    expect(isSplit(only(1, 7, 10))).toBe(false);
    expect(isSplit(only(5))).toBe(false);
  });
});
