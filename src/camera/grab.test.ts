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
/** How far fingers are stretched. */
const [FLAT, HALF, FIST] = [1.8, 1.4, 0.9];

interface Watched {
  way: Way;
  until: number;
  /** Whether the hand is open then. Nobody looks at the fingers without it. */
  open?: (t: number) => number | null;
  hand?: Side;
  rate?: number;
  x?: (t: number) => number;
}
/** Moves one hand like this, with the other one hanging, and looks at the fingers as a game would. */
function watch({ way, until, open, hand = 1, rate = 30, x = () => 0.89 }: Watched, grab = new Grab()): { deeds: (Deed & { t: number })[]; grab: Grab } {
  grab.offers = OFFERS;
  const deeds: (Deed & { t: number })[] = [];
  // They stood there before, with both hands down.
  for (let t = -1500; t < 0; t += 1000 / rate) grab.see(body({ x: x(0) }), 10_000 + t);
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
const fist = (from: number, to: number) => (t: number) => (t > from && t < to ? FIST : FLAT);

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
    expect(deeds[0]!.t).toBeGreaterThan(700);
  });
  it('needs no fist: fingers that curl around something are enough', () => {
    const { deeds } = watch({ way: along([0, 0.4, -0.95], [500, 0.7, -0.05]), until: 1100, open: (t) => (t < 700 ? FLAT : HALF) });
    expect(deeds).toMatchObject([{ k: 'took', what: 2 }]);
    expect(deeds[0]!.t).toBeLessThan(850);
  });
  it('isn’t passing by, and a hanging hand takes nothing', () => {
    expect(watch({ way: along([0, 0.4, -0.95], [300, 0.7, 0], [600, 0.4, -0.95]), until: 3000, open: () => FLAT }).deeds).toEqual([]);
    expect(watch({ way: along([0, 0.4, -0.95]), until: 3000, open: () => FIST }).deeds).toEqual([]);
  });
  it('a hand that is open for a while puts it back', () => {
    const { deeds } = watch({ way: along([0, 0, -0.1]), until: 2200, open: fist(200, 900) });
    expect(deeds.map((d) => d.k)).toEqual(['took', 'dropped']);
  });
  it('a moment with loose fingers doesn’t drop it', () => {
    const { grab, deeds } = watch({ way: along([0, 0, -0.1]), until: 2500, open: (t) => (t < 200 || (t > 800 && t < 1500) ? FLAT : FIST) });
    expect(deeds.map((d) => d.k)).toEqual(['took']);
    expect(grab.held).not.toBeNull();
  });
});

const flungOf = (deeds: readonly Deed[]) => deeds.filter((d) => d.k === 'flung');

describe('throwing it', () => {
  it.each([20, 30, 60])('lets go once, at %i pictures a second', (rate) => {
    const { deeds } = watch({ way: backhand(), until: 3200, open: fist(650, 2000), rate });
    expect(deeds.map((d) => d.k)).toEqual(['took', 'flung']);
    const [, flung] = deeds as [Deed, Extract<Deed, { k: 'flung' }> & { t: number }];
    expect(flung).toMatchObject({ hand: 1, way: 1 });
    expect(Math.abs(flung.at - 12_000)).toBeLessThan(45);
    expect(flung.t).toBeLessThan(2350);
  });
  it('works for whoever doesn’t show their fingers', () => {
    expect(watch({ way: along([0, 0, -0.1], [1700, 0, -0.1], [2100, -0.5, -0.1], [2300, -0.5, -0.1], [2500, 1.1, 0]), until: 3200 }).deeds.map((d) => d.k)).toEqual(['took', 'flung']);
  });
  it('counts whatever the fingers do, a gentle one too', () => {
    for (const ms of [200, 420]) expect(watch({ way: backhand(ms), until: 3200, open: fist(650, 9999) }).deeds.map((d) => d.k)).toEqual(['took', 'flung']);
  });
  it('is harder when it is faster, and for somebody who usually throws softly', () => {
    const of = (ms: number, usual?: number) => flungOf(watch({ way: backhand(ms), until: 3200, open: fist(650, 2000) }, Object.assign(new Grab(), usual ? { usual } : {})).deeds)[0] as Extract<Deed, { k: 'flung' }>;
    expect(of(160).power).toBeGreaterThan(of(300).power + 0.2);
    expect(of(300, 6).power).toBeGreaterThan(of(300).power + 0.2);
  });
  /** Takes the one on the hand's own side, brings it in front, and all the way back past the other shoulder. */
  const fromTheSide = (quick: number): Way => along([0, 0.4, -0.95], [500, 0.75, -0.05], [1000, 0.75, -0.05], [1000 + quick, -0.5, -0.1], [2000, -0.5, -0.1], [2200, 1.2, 0]);
  it.each([180, 300, 600])('drawing it back in %i ms isn’t a throw yet', (quick) => {
    const { deeds } = watch({ way: fromTheSide(quick), until: 3200, open: fist(700, 9999) });
    expect(deeds.map((d) => d.k)).toEqual(['took', 'flung']);
    expect(deeds[1]).toMatchObject({ way: 1 });
  });
  it('is a forehand when it comes in from outside, even after a quick reach back', () => {
    const way = along([0, 0.4, -0.95], [500, 0.1, -0.1], [1000, 0.3, -0.1], [1250, 1.3, -0.1], [1400, 1.3, -0.1], [1600, -0.2, -0.1]);
    const { deeds } = watch({ way, until: 2600, open: fist(600, 1500) });
    expect(deeds.at(-1)).toMatchObject({ k: 'flung', way: -1, hand: 1 });
    expect(flungOf(deeds)).toHaveLength(1);
  });
});

describe('aiming', () => {
  it('goes by where the body is, and holds still while the arm moves', () => {
    const way = along([0, 0.4, -0.95], [500, 0, -0.1], [1700, 0.1, -0.1], [2200, -0.5, -0.1], [2500, -0.5, -0.1], [2700, 1.2, 0]);
    const x = (t: number) => 0.89 + 0.15 * smooth((t - 900) / 400) - 0.12 * smooth((t - 1950) / 300);
    const { deeds, grab } = watch({ way, until: 1700, open: fist(650, 2600), x });
    expect(deeds).toHaveLength(1);
    expect(grab.lean).toBeGreaterThan(0.4);
    const after = watch({ way, until: 3600, open: fist(650, 2600), x });
    expect(after.deeds.at(-1)!.k).toBe('flung');
    expect(after.grab.lean).toBeGreaterThan(0.4);
  });
  it('is straight for somebody who draws it back at once, from where it hung', () => {
    const way = along([0, 0.4, -0.95], [500, 0.8, -0.05], [1300, 0.8, -0.05], [1800, -0.5, -0.1], [2000, -0.5, -0.1], [2200, 1.2, 0]);
    const x = (t: number) => 0.89 + 0.06 * (smooth(t / 500) - smooth((t - 1300) / 400)) - 0.06 * smooth((t - 1450) / 350);
    const { deeds, grab } = watch({ way, until: 3000, open: fist(700, 9999), x });
    expect(deeds.map((d) => d.k)).toEqual(['took', 'flung']);
    expect(Math.abs(grab.lean)).toBeLessThan(0.08);
  });
  // Reaching for something at the side takes the body along, and so does drawing the arm back.
  it.each([
    { side: 'right', hand: 1 as Side, what: 2 },
    { side: 'left', hand: 0 as Side, what: 0 },
  ])('is straight for somebody who leans to the $side for it, and back for the throw', ({ hand, what }) => {
    const out = hand ? 1 : -1;
    const along2 = along([0, 0.4, -0.95], [500, 0.8, -0.05], [1000, 0.8, -0.05], [1400, 0.2, -0.2], [2000, 0.2, -0.2], [2500, -0.5, -0.1], [2700, -0.5, -0.1], [2900, 1.2, 0]);
    const way: Way = (t) => [out * along2(t)[0], along2(t)[1]];
    const x = (t: number) => 0.89 + out * 0.3 * (0.3 * (smooth(t / 500) - smooth((t - 1000) / 400)) - 0.35 * smooth((t - 2050) / 450));
    const { deeds, grab } = watch({ way, until: 3600, open: fist(700, 2800), hand, x });
    expect(deeds.map((d) => d.k)).toEqual(['took', 'flung']);
    expect(deeds[0]).toMatchObject({ what });
    expect(Math.abs(grab.lean)).toBeLessThan(0.08);
  });
});
