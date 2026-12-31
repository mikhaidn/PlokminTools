import { describe, expect, it } from 'vitest';
import { groundOf, type Stuff } from './ground.ts';
import { REACH, standing, STANDING, step, type Aim, type Swing } from './swing.ts';

const floor = (stuff: Stuff, slope = 0) => groundOf([{ stuff, points: [[-30, -9], [30, -9], [30, 30 * slope], [-30, -30 * slope]] }]);
const TURF = floor('turf');

function play(s: Swing, seconds: number, aim: (t: number) => Aim, ground = TURF, each: (s: Swing) => void = () => undefined): Swing {
  for (let i = 0; i < seconds * 120; i++) each((s = step(s, aim(i / 120), ground)));
  return s;
}
const highest = (s: Swing, seconds: number, aim: (t: number) => Aim) => {
  let top = -Infinity;
  play(s, seconds, aim, TURF, (n) => (top = Math.max(top, n.y)));
  return top;
};

describe('swinging', () => {
  it('stands still with the hammer where the hand is', () => {
    const s = play(standing(0, STANDING), 2, () => ({ x: 1, y: 0.8 }));
    expect(s.stand).toBe('turf');
    expect(s.y).toBeCloseTo(STANDING, 1);
    expect(s.hx - s.x).toBeCloseTo(1, 1);
    expect(s.hy - s.y).toBeCloseTo(0.8, 1);
    expect(Math.hypot(s.vx, s.vy)).toBeLessThan(0.01);
  });

  it('climbs onto the hammer when pushed down slowly, and stays there', () => {
    const s = play(standing(0, STANDING), 4, (t) => ({ x: 0.2, y: -Math.min(REACH, t * 1.4) }));
    expect(s.hold).toBe('turf');
    expect(s.stand).toBeNull();
    expect(s.y).toBeGreaterThan(2);
    expect(Math.abs(s.vy)).toBeLessThan(0.05);
  });

  it('flies when pushed down quickly, and no higher than he should', () => {
    const top = highest(standing(0, STANDING), 2, (t) => (t < 0.4 ? { x: 0.3, y: 0 } : { x: 0.1, y: -REACH }));
    expect(top).toBeGreaterThan(3.2);
    expect(top).toBeLessThan(4.6);
  });

  it('gets nowhere by waving about in the air', () => {
    const top = highest(standing(0, 9), 1, (t) => ({ x: Math.cos(t * 25) * REACH, y: Math.sin(t * 25) * REACH }));
    expect(top).toBeLessThan(9.4);
  });

  it('pulls him along the ground, but hardly over ice', () => {
    const pull = (stuff: Stuff) => play(standing(0, STANDING), 0.9, (t) => (t < 0.4 ? { x: 1.7, y: -0.75 } : { x: -0.4, y: -0.95 }), floor(stuff)).x;
    expect(pull('rock')).toBeGreaterThan(0.6);
    expect(pull('ice')).toBeLessThan(pull('rock') / 2);
  });

  it('stays on a gentle slope and slides down a steep one', () => {
    const slide = (slope: number) => {
      const s = play(standing(0, STANDING + 0.1), 0.5, () => ({ x: 0, y: 1 }), floor('snow', slope));
      return play(s, 1.5, () => ({ x: 0, y: 1 }), floor('snow', slope)).x - s.x;
    };
    expect(Math.abs(slide(0.25))).toBeLessThan(0.05);
    expect(slide(0.7)).toBeLessThan(-1);
  });

  it('never goes through the ground or loses the hammer, whatever the hand does', () => {
    let seed = 5;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let aim: Aim = { x: 0, y: 1 };
    let deepest = 0;
    let furthest = 0;
    let i = 0;
    play(standing(0, 14), 60, () => {
      if (i++ % 9 === 0) aim = { x: (random() * 2 - 1) * 4, y: (random() * 2 - 1) * 4 };
      return aim;
    }, TURF, (s) => {
      deepest = Math.min(deepest, s.y - STANDING, s.hy - 0.15);
      furthest = Math.max(furthest, Math.hypot(s.hx - s.x, s.hy - s.y));
    });
    expect(deepest).toBeGreaterThan(-0.06);
    expect(furthest).toBeLessThan(REACH * 1.12);
  });
});
