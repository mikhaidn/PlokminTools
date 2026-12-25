import { describe, expect, it } from 'vitest';
import { axisAngle, mul, type Quat } from '../../src/motion/quat.ts';
import { aimOf, Crank, castFromSwipe, fitRod, leanFrom, Pull, Rod, type RodEvent } from './rod.ts';

const rad = Math.PI / 180;
/** Tipped up this many degrees, turned this many to the right. */
const held = (up: number, right = 0): Quat => mul(axisAngle([0, 0, 1], -right * rad), axisAngle([1, 0, 0], up * rad));

/** Moves through these places, easing in and out, and lifts the thumb at `lift`. */
function play(rod: Rod, legs: readonly (readonly [up: number, ms: number])[], { lift, right = 0, step = 16 }: { lift: number; right?: number; step?: number }): RodEvent[] {
  const events: (RodEvent | null)[] = [];
  let [t, up, lifted] = [0, legs[0]![0], false];
  rod.hold();
  for (const [to, ms] of legs) {
    const start = t;
    const from = up;
    while (t < start + ms) {
      t += step;
      const x = Math.min(1, (t - start) / ms);
      up = from + (to - from) * x * x * (3 - 2 * x);
      if (!lifted && t >= lift) {
        lifted = true;
        events.push(rod.letGo(t));
      }
      events.push(rod.feed({ t, rate: 0, q: held(up, right) }));
    }
  }
  return events.filter((e) => e !== null);
}
/** Tip back, flick forward, and stay there. */
const CAST = [[30, 100], [110, 400], [25, 220], [25, 900]] as const;

describe('casting', () => {
  it('casts when the thumb lifts after a flick', () => {
    const [e, ...rest] = play(new Rod(), CAST, { lift: 720 });
    expect(rest).toEqual([]);
    expect(e).toMatchObject({ k: 'cast' });
    if (e?.k === 'cast') expect(e.power).toBeGreaterThan(0.3);
  });

  it('forgives a thumb that lifts early or late', () => {
    const powers = [560, 620, 720, 900, 1100].map((lift) => play(new Rod(), CAST, { lift })[0]);
    for (const e of powers) expect(e?.k).toBe('cast');
    const [early, ...others] = powers.map((e) => (e?.k === 'cast' ? e.power : 0));
    for (const p of others) expect(p).toBeCloseTo(early!, 1);
  });

  it('casts once, and only from a real flick', () => {
    expect(play(new Rod(), [[30, 100], [30, 900]], { lift: 400 }).map((e) => e.k)).toEqual(['drop']);
    // Tipped back and slowly returned.
    expect(play(new Rod(), [[30, 100], [100, 400], [30, 1200], [30, 400]], { lift: 1700 }).map((e) => e.k)).toEqual(['drop']);
    // Only tipping back, however fast.
    expect(play(new Rod(), [[20, 100], [110, 200], [110, 400]], { lift: 320 }).map((e) => e.k)).toEqual(['drop']);
    // Long after the flick.
    expect(play(new Rod(), [...CAST, [25, 800]], { lift: 2000 }).map((e) => e.k)).toEqual(['drop']);
  });

  it('goes further the faster the flick', () => {
    const power = (ms: number) => {
      const [e] = play(new Rod(), [[30, 100], [110, 400], [25, ms], [25, 900]], { lift: 500 + ms });
      return e?.k === 'cast' ? e.power : -1;
    };
    expect(power(450)).toBeGreaterThan(0);
    expect(power(450)).toBeLessThan(0.35);
    expect(power(300)).toBeGreaterThan(power(450));
    expect(power(130)).toBeGreaterThan(0.9);
  });

  it('goes where the rod points, even tipped right over the shoulder', () => {
    for (const right of [-20, 0, 20]) {
      const [e] = play(new Rod(), [[30, 100], [140, 400], [20, 260], [20, 900]], { lift: 760, right });
      expect(e?.k === 'cast' && e.aim).toBeCloseTo(right / 32, 1);
    }
  });

  it('works with sensors that report slowly', () => {
    expect(play(new Rod(), CAST, { lift: 720, step: 33 })[0]?.k).toBe('cast');
  });
});

it('aims by where the rod points, and says nothing when it is upright', () => {
  expect(aimOf(held(20, 16))).toBeCloseTo(0.5);
  expect(aimOf(held(20, -80))).toBe(null);
  expect(aimOf(held(88))).toBe(null);
});

it('leans to a side, and doesn’t flutter at the edge', () => {
  expect(leanFrom(0.4, 0)).toBe(0);
  expect(leanFrom(0.6, 0)).toBe(1);
  expect(leanFrom(0.4, 1)).toBe(1);
  expect(leanFrom(-0.6, 1)).toBe(-1);
});

it('feels the rod pulled up, not raised slowly', () => {
  const pulls = (ms: number) => {
    const pull = new Pull();
    let n = 0;
    for (let t = 0; t <= ms + 200; t += 16) if (pull.feed({ t, rate: 0, q: held(20 + 40 * Math.min(1, t / ms)) })) n++;
    return n;
  };
  expect(pulls(180)).toBe(1);
  expect(pulls(1500)).toBe(0);
});

describe('the reel', () => {
  const wind = (crank: Crank, turns: number, steps = 40) => {
    for (let i = 0; i <= steps; i++) crank.move(0.7 * Math.cos((i / steps) * turns * 2 * Math.PI), 0.7 * Math.sin((i / steps) * turns * 2 * Math.PI));
  };
  it('counts turns either way', () => {
    for (const way of [1, -1]) {
      const crank = new Crank();
      wind(crank, 0.75 * way);
      expect(crank.take()).toBeCloseTo(0.75);
      expect(crank.take()).toBe(0);
    }
  });
  it('winds nothing for rocking to and fro, a slip over the middle, or a finger put down elsewhere', () => {
    const crank = new Crank();
    wind(crank, 0.2);
    wind(crank, 0);
    expect(crank.take()).toBeLessThan(0.01);
    crank.move(0.05, 0);
    crank.move(-0.7, 0);
    crank.lift();
    crank.move(0, 0.7);
    expect(crank.take()).toBe(0);
  });
});

it('casts from a swipe, with or without pulling down first', () => {
  const path = (...at: [x: number, y: number][]) => at.map(([x, y], i) => ({ t: i * 40, x, y }));
  expect(castFromSwipe(path([200, 400], [200, 300], [200, 180]), 390)!.aim).toBeCloseTo(0);
  const pulled = castFromSwipe(path([200, 300], [200, 420], [220, 300], [250, 180]), 390)!;
  expect(pulled.aim).toBeGreaterThan(0.2);
  expect(pulled.power).toBeGreaterThan(0.3);
  expect(castFromSwipe(path([200, 300], [200, 420]), 390)).toBe(null);
});

describe('tuning', () => {
  /** What the sensors report for one cast: still, back, forward in `ms`, still. */
  const take = (ms: number, back = 100) => {
    const samples = [];
    for (let t = 0; t < 1500; t += 16) {
      const [a, b] = [Math.min(1, Math.max(0, (t - 300) / 400)), Math.min(1, Math.max(0, (t - 700) / ms))];
      samples.push({ t, rate: 0, q: held(25 + (back - 25) * (a * a * (3 - 2 * a) - b * b * (3 - 2 * b))) });
    }
    return samples;
  };
  it('makes somebody’s normal cast a medium one, gentle or hard', () => {
    for (const [ms, back] of [[600, 70], [160, 110]] as const) {
      const { good, feel } = fitRod([take(ms, back), take(ms * 1.05, back), take(ms * 0.95, back)]);
      expect(good).toBe(3);
      const [e] = play(new Rod(feel!), [[25, 100], [back, 400], [25, ms], [25, 900]], { lift: 520 + ms });
      expect(e?.k === 'cast' && e.power).toBeGreaterThan(0.4);
      expect(e?.k === 'cast' && e.power).toBeLessThan(0.7);
    }
  });
  it('doesn’t count a phone that was only put down or turned', () => {
    const still = Array.from({ length: 60 }, (_, i) => ({ t: i * 16, rate: 0, q: held(30, i) }));
    expect(fitRod([still])).toMatchObject({ good: 0, feel: null });
    expect(fitRod([still]).hint).toBeTruthy();
    expect(fitRod([])).toMatchObject({ good: 0, feel: null });
  });
});
