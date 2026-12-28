import { describe, expect, it } from 'vitest';
import type { Body } from '../../src/camera/body.ts';
import { body } from '../../src/camera/testing.ts';
import { Crowd } from './crowd.ts';

const WIDE = 16 / 9;
/** Thirty pictures a second, from `from` for `ms`. */
function watch(crowd: Crowd, people: readonly Body[], from: number, ms: number): void {
  for (let at = from; at < from + ms; at += 33) crowd.see({ at, people, light: 0.5 }, WIDE);
}
const places = (crowd: Crowd) => crowd.here.map((p) => p.place);
const [left, right] = [body({ x: 0.45, size: 0.2 }), body({ x: 1.3, size: 0.2 })];

describe('Crowd', () => {
  it('counts whoever stays, not whoever walks past', () => {
    const crowd = new Crowd();
    expect(crowd.emptySince).toBe(-Infinity);
    watch(crowd, [left], 0, 1000);
    expect(crowd.here).toHaveLength(1);
    watch(crowd, [left, right], 1000, 300);
    expect(crowd.here).toHaveLength(1);
    watch(crowd, [left, right], 1300, 700);
    expect(crowd.here).toHaveLength(2);
  });

  it('puts the one on the left first, whoever came first', () => {
    const crowd = new Crowd();
    watch(crowd, [body({ x: 1, size: 0.2 })], 0, 1000);
    const [first] = places(crowd);
    watch(crowd, [body({ x: 1, size: 0.2 }), left], 1000, 1000);
    expect(places(crowd)).toEqual([1 - first!, first]);
  });

  it('keeps somebody who is lost for a moment, and says when the last one has gone', () => {
    const crowd = new Crowd();
    watch(crowd, [left], 0, 1000);
    watch(crowd, [], 1000, 600);
    expect(crowd.here).toHaveLength(1);
    expect(crowd.here[0]!.body).toBeNull();
    // They haven't gone anywhere yet.
    expect(crowd.fit(crowd.here[0])).toBe('ok');
    expect(crowd.emptySince).toBeNull();
    watch(crowd, [], 1600, 1500);
    expect(crowd.here).toEqual([]);
    expect(crowd.emptySince).toBeGreaterThan(900);
    expect(crowd.emptySince).toBeLessThan(1000);
  });

  it('minds how far away somebody is, not on which side they stand', () => {
    const crowd = new Crowd();
    const fitOf = (b: Body) => {
      const crowd = new Crowd();
      watch(crowd, [b], 0, 1000);
      return crowd.fit(crowd.here[0]);
    };
    expect(fitOf(body({ x: 0.4, size: 0.3 }))).toBe('ok');
    expect(fitOf(body({ size: 0.07 }))).toBe('closer');
    expect(fitOf(body({ size: 0.7 }))).toBe('back');
    expect(crowd.fit(undefined)).toBe('missing');
  });

  it('measures the light and the pictures a second', () => {
    const crowd = new Crowd();
    expect(crowd.rate).toBe(0);
    watch(crowd, [left], 0, 2000);
    expect(crowd.rate).toBeCloseTo(1000 / 33, 0);
    expect(crowd.light).toBeCloseTo(0.5);
  });
});
