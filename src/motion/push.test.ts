import { expect, it } from 'vitest';
import { PushMeter } from './push.ts';
import { axisAngle, conj, IDENTITY, rotate, type Quat, type V3 } from './quat.ts';

/** Pushes for `ms` with `a` (east, north, up), as a phone held at `q` would feel it. `sign` is -1 for an iPhone. */
function push(a: V3, ms: number, { q = IDENTITY as Quat, sign = 1, rate = 0, rest = 0 } = {}): V3 {
  const meter = new PushMeter();
  const feel = (a: V3, t: number) => {
    const at = (v: V3): V3 => rotate(conj(q), [v[0] * sign, v[1] * sign, v[2] * sign]);
    return meter.feed({ t, rate, q, own: at(a), all: at([a[0], a[1], a[2] + 9.81]) });
  };
  let v: V3 = [0, 0, 0];
  for (let t = 0; t <= ms + rest; t += 16) v = feel(t <= ms ? a : [0, 0, 0], t);
  return v;
}

it('feels a push towards the screen, however the phone is held, on either kind of phone', () => {
  for (const q of [IDENTITY, axisAngle([1, 0, 0], 1.2), axisAngle([0, 1, 0], -2)]) {
    for (const sign of [1, -1]) {
      const [x, y, z] = push([0, 20, 0], 120, { q, sign });
      expect(y).toBeGreaterThan(1.5);
      expect(y).toBeLessThan(2.6);
      expect(Math.hypot(x, z)).toBeLessThan(0.01);
    }
  }
});

it('forgets it soon after, and ignores a hand that only trembles', () => {
  expect(push([0, 20, 0], 120, { rest: 1000 })[1]).toBeLessThan(0.05);
  expect(push([0.8, 0.5, 0.3], 2000)).toEqual([0, 0, 0]);
});

it('says nothing during a swing', () => {
  expect(push([0, 100, 0], 200, { rate: 900 })).toEqual([0, 0, 0]);
});
