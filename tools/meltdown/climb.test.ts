import { describe, expect, it } from 'vitest';
import { clockText, heightOf, newClimb, stepClimb, type Climb } from './climb.ts';
import { follow } from './follow.ts';
import { SUMMIT } from './mountain.ts';
import { arrived, fresh, read } from './progress.ts';
import { ROUTE } from './route.ts';
import { standing } from './swing.ts';

const wait = (c: Climb, ticks: number) => {
  const all = [c];
  for (let i = 0; i < ticks; i++) all.push((c = stepClimb(c, { x: 0.5, y: 0.8 })));
  return all;
};

describe('the mountain', () => {
  it('can be climbed, by the way that the solver found', () => {
    let c = newClimb();
    let hand = { x: c.s.hx - c.s.x, y: c.s.hy - c.s.y };
    for (const move of ROUTE)
      for (let i = 0; i < move[2] && !c.top; i++) {
        hand = follow(hand, move);
        c = stepClimb(c, hand);
      }
    for (let i = 0; i < 120 && !c.top; i++) c = stepClimb(c, hand);
    expect(c.top).toBe(true);
    expect(c.best).toBeGreaterThan(SUMMIT.y - 0.3);
    // The clock stops there.
    expect(stepClimb(c, hand).ticks).toBe(c.ticks);
  });

  it('counts a fall when it is over, once', () => {
    const c = { ...newClimb(), s: standing(8.7, 13), rest: 12.1, best: 12.1 };
    expect(wait(c, 240).at(-1)!.falls).toBe(0);
    const falling = wait({ ...c, s: standing(-2, 12) }, 600);
    expect(falling.filter((n) => n.fell > 0)).toHaveLength(1);
    expect(falling.find((n) => n.fell)!.fell).toBeCloseTo(12.1, 0);
    expect(falling.at(-1)).toMatchObject({ falls: 1, best: 12.1 });
    expect(heightOf(falling.at(-1)!.s)).toBeLessThan(0.2);
  });

  it('tells the time', () => {
    expect(clockText(120 * 65)).toBe('1:05');
    expect(clockText(120 * 3723)).toBe('1:02:03');
  });
});

describe('what is kept', () => {
  it('puts him back exactly where he was, in the middle of a fall too', () => {
    const c = wait({ ...newClimb(), s: standing(-2, 12), rest: 12 }, 60).at(-1)!;
    const back = read(JSON.stringify({ ...fresh(), climb: c, controls: 'tilt', sensitivity: 1.5 }));
    expect(back).toMatchObject({ controls: 'tilt', sensitivity: 1.5 });
    expect(wait(back.climb, 300).at(-1)).toEqual(wait(c, 300).at(-1));
  });

  it('starts from nothing when it makes no sense', () => {
    for (const text of [null, '', '7', '{}', '{"climb":{"s":{"x":1}}}', '{"sensitivity":"much"}']) expect(read(text)).toEqual(fresh());
    expect(read('{"sensitivity":99}').sensitivity).toBe(2);
  });

  it('keeps the quickest way up', () => {
    const at = (ticks: number, falls: number): Climb => ({ ...newClimb(), top: true, ticks, falls });
    const once = arrived(fresh(), at(900, 4));
    expect(arrived(once, at(1000, 0)).record).toEqual({ ticks: 900, falls: 4 });
    expect(arrived(once, at(800, 9)).record).toEqual({ ticks: 800, falls: 9 });
  });
});
