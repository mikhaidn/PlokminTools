import { describe, expect, it } from 'vitest';
import { Grab, type Deed, type Side } from './grab.ts';
import type { Spot } from './swipe.ts';
import { body } from './testing.ts';

type Way = (t: number) => readonly [number, number];
const smooth = (v: number) => { const x = Math.min(1, Math.max(0, v)); return x * x * (3 - 2 * x); };
/** From one place to the next, each at its own time in milliseconds. */
const along = (...stops: readonly (readonly [t: number, x: number, y: number])[]): Way => (t) => {
  const next = stops.findIndex((s) => s[0] > t);
  if (next === 0) return [stops[0]![1], stops[0]![2]];
  if (next < 0) return [stops.at(-1)![1], stops.at(-1)![2]];
  const [a, b] = [stops[next - 1]!, stops[next]!];
  const p = smooth((t - a[0]) / (b[0] - a[0]));
  return [a[1] + p * (b[1] - a[1]), a[2] + p * (b[2] - a[2])];
};
const OFFERS: readonly Spot[] = [{ x: -0.75, y: -0.1 }, { x: 0, y: -0.1 }, { x: 0.75, y: -0.1 }];

interface Watched {
  way: Way;
  until: number;
  /** Whether the hand is open then. Nobody looks at the fingers without it. */
  open?: (t: number) => boolean | null;
  hand?: Side;
  rate?: number;
  x?: (t: number) => number;
}
/** Moves one hand like this, with the other one hanging, and looks at the fingers as a game would. */
function watch({ way, until, open, hand = 1, rate = 30, x = () => 0.89 }: Watched, grab = new Grab()): { deeds: (Deed & { t: number })[]; grab: Grab } {
  grab.offers = OFFERS;
  grab.feels = !!open;
  const deeds: (Deed & { t: number })[] = [];
  for (let t = 0, n = 0; t < until; t += 1000 / rate, n++) {
    const at = 10_000 + t;
    const rest = [hand ? -0.4 : 0.4, -0.95] as const;
    const [left, right] = hand ? [rest, way(t)] : [way(t), rest];
    const done = (d: Deed | null) => {
      if (!d) return;
      deeds.push({ ...d, t });
      if (d.k === 'took') grab.offers = [];
    };
    done(grab.see(body({ left, right, x: x(t) }), at));
    const { wants } = grab;
    if (open && wants && n % 2) done(grab.felt(wants.hand, open(t), at));
  }
  return { deeds, grab };
}
/** Takes the middle one, reaches back, and throws at 2000. */
const backhand = (ms = 200, end = 0): Way => along([0, 0.4, -0.95], [500, 0, -0.1], [1000, 0.1, -0.1], [1700, -0.5, -0.1], [2000 - ms / 2, -0.5, -0.1], [2000 + ms / 2, 1.2, -0.1 + end], [3000, 0.6, -0.5]);
const fist = (from: number, to: number) => (t: number) => !(t > from && t < to);

describe('taking something', () => {
  it('closes the hand on it', () => {
    const { deeds, grab } = watch({ way: along([0, 0.4, -0.95], [500, 0.7, -0.05]), until: 1100, open: fist(700, 9999) });
    expect(deeds).toMatchObject([{ k: 'took', what: 2, hand: 1 }]);
    expect(deeds[0]!.t).toBeLessThan(850);
    expect(grab.held).toEqual({ hand: 1, what: 2 });
  });
  it('or stays there for a while, when nobody can see the fingers', () => {
    const { deeds } = watch({ way: along([0, -0.4, -0.95], [500, -0.7, 0]), until: 2600, hand: 0 });
    expect(deeds).toMatchObject([{ k: 'took', what: 0, hand: 0 }]);
    expect(deeds[0]!.t).toBeGreaterThan(1000);
  });
  it('isn’t passing by, and a hanging hand takes nothing', () => {
    expect(watch({ way: along([0, 0.4, -0.95], [300, 0.7, 0], [600, 0.4, -0.95]), until: 3000, open: () => true }).deeds).toEqual([]);
    expect(watch({ way: along([0, 0.4, -0.95]), until: 3000, open: () => false }).deeds).toEqual([]);
  });
  it('an open hand puts it back', () => {
    const { deeds } = watch({ way: along([0, 0, -0.1]), until: 1500, open: fist(200, 900) });
    expect(deeds.map((d) => d.k)).toEqual(['took', 'dropped', ]);
  });
  it('one wrong look at the fingers doesn’t drop it', () => {
    const { grab, deeds } = watch({ way: along([0, 0, -0.1]), until: 1500, open: (t) => t < 200 || (t > 800 && t < 950) });
    expect(deeds.map((d) => d.k)).toEqual(['took']);
    expect(grab.held).not.toBeNull();
  });
});

describe('throwing it', () => {
  it.each([20, 30, 60])('lets go once, at %i pictures a second', (rate) => {
    const { deeds } = watch({ way: backhand(), until: 3200, open: fist(650, 2000), rate });
    expect(deeds.map((d) => d.k)).toEqual(['took', 'flung']);
    const [, flung] = deeds as [Deed, Extract<Deed, { k: 'flung' }> & { t: number }];
    expect(flung).toMatchObject({ hand: 1, way: 1 });
    expect(Math.abs(flung.at - 12_000)).toBeLessThan(45);
    expect(Math.abs(flung.climb)).toBeLessThan(0.15);
    expect(flung.t).toBeLessThan(2450);
  });
  it('works for whoever doesn’t show their fingers', () => {
    expect(watch({ way: along([0, 0, -0.1], [1700, 0, -0.1], [2100, -0.5, -0.1], [2300, -0.5, -0.1], [2500, 1.1, 0]), until: 3200 }).deeds.map((d) => d.k)).toEqual(['took', 'flung']);
  });
  it('a real throw counts at once, whatever the fingers do', () => {
    const { deeds } = watch({ way: backhand(), until: 3200, open: fist(650, 9999) });
    expect(deeds.map((d) => d.k)).toEqual(['took', 'flung']);
    // The arm needs a moment to slow down, and then nobody waits for the hand.
    expect(deeds[1]!.t).toBeLessThan(2260);
  });
  it('a gentle one with a closed hand was practice', () => {
    const { deeds, grab } = watch({ way: backhand(420), until: 3200, open: fist(650, 9999) });
    expect(deeds.map((d) => d.k)).toEqual(['took', 'kept']);
    expect(grab.held).not.toBeNull();
  });
  it('is harder when it is faster, and climbs with the hand', () => {
    const of = (ms: number, end = 0) => watch({ way: backhand(ms, end), until: 3200, open: fist(650, 2000) }).deeds[1] as Extract<Deed, { k: 'flung' }>;
    expect(of(160).power).toBeGreaterThan(of(300).power + 0.2);
    expect(of(200, 0.8).climb).toBeGreaterThan(0.35);
    expect(of(200, -0.8).climb).toBeLessThan(-0.35);
  });
  it('is a forehand when it comes in from outside, even after a quick reach back', () => {
    const way = along([0, 0.4, -0.95], [500, 0.1, -0.1], [1000, 0.3, -0.1], [1250, 1.3, -0.1], [1400, 1.3, -0.1], [1600, -0.2, -0.1]);
    const { deeds } = watch({ way, until: 2600, open: fist(600, 1500) });
    expect(deeds.at(-1)).toMatchObject({ k: 'flung', way: -1, hand: 1 });
    expect(deeds.filter((d) => d.k === 'flung')).toHaveLength(1);
  });
});

it('aims by leaning, and holds the aim while the arm moves', () => {
  const x = (t: number) => 0.89 + 0.15 * smooth((t - 900) / 400) - 0.12 * smooth((t - 1750) / 300);
  const { deeds, grab } = watch({ way: backhand(), until: 1700, open: fist(650, 2000), x });
  expect(deeds).toHaveLength(1);
  expect(grab.lean).toBeGreaterThan(0.4);
  const after = watch({ way: backhand(), until: 3200, open: fist(650, 2000), x });
  expect(after.deeds.at(-1)!.k).toBe('flung');
  expect(after.grab.lean).toBeGreaterThan(0.4);
});
