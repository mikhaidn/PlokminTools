import { describe, expect, it } from 'vitest';
import { Body, Mount, World, type Rail } from './world.ts';

const floor: Rail = { a: { x: -20, y: 0 }, b: { x: 20, y: 0 }, r: 0, ground: true };
const bar = (x: number, y: number, long: number) => Array.from({ length: Math.round(long / 0.15) + 1 }, (_, i) => ({ x: x + i * 0.15, y, r: 0.15 }));
const run = (w: World, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) w.frame();
};

describe('the world', () => {
  it('lets things fall, and lie still on the floor', () => {
    const w = new World(14, 0.7);
    w.rails = [floor];
    const b = w.add(new Body('line', bar(-1, -3, 2), 1));
    run(w, 3);
    expect(b.y).toBeCloseTo(-0.15, 1);
    expect(Math.hypot(b.vx, b.vy, b.w)).toBeLessThan(0.05);
  });
  it('doesn’t let anything through, however fast', () => {
    const w = new World(14, 0.7);
    w.rails = [floor];
    const b = w.add(new Body('hail', [{ x: 0, y: -2, r: 0.2 }], 1));
    b.vy = 40;
    run(w, 1);
    expect(b.y).toBeLessThan(0);
  });
  it('stacks one thing on another', () => {
    const w = new World(14, 0.7);
    w.rails = [floor];
    const below = w.add(new Body('line', bar(-1, -0.15, 2), 1));
    const above = w.add(new Body('line', bar(-0.8, -0.6, 1.6), 1));
    run(w, 4);
    expect(above.y).toBeLessThan(below.y - 0.2);
    expect(above.load.reduce((a, b) => a + b)).toBeGreaterThan(0);
  });
  it('holds on to a slope as long as it is less steep than its grip', () => {
    const slide = (grip: number) => {
      const w = new World(14, grip);
      w.rails = [{ a: { x: -20, y: -8 }, b: { x: 20, y: 8 }, r: 0, ground: true }];
      const b = w.add(new Body('line', bar(-1, 0, 2).map((p) => ({ ...p, y: p.x * 0.4 - 0.2 })), 1));
      const from = b.x;
      run(w, 2);
      return b.x - from;
    };
    expect(slide(0.8)).toBeLessThan(0.2);
    expect(slide(0.1)).toBeGreaterThan(3);
  });
  it('carries what is on something that moves', () => {
    const w = new World(14, 0.9);
    const lift = new Mount((t) => ({ x: 0, y: -t, a: 0 }));
    w.mounts.push(lift);
    w.rails = [{ a: { x: -3, y: 0 }, b: { x: 3, y: 0 }, r: 0.1, mount: lift }];
    const b = w.add(new Body('line', bar(-1, -0.3, 2), 1));
    run(w, 2);
    expect(b.y).toBeCloseTo(-2.25, 1);
  });
});
