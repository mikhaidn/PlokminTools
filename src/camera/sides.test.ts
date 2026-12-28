import { describe, expect, it } from 'vitest';
import { Sides, type Side } from './sides.ts';
import { body } from './testing.ts';

const WIDE = 16 / 9;
const SIZE = 0.3;

/** Two people, so many upper bodies from the middle of the picture, for a while. */
function stand(sides: Sides, left: number | null, right: number | null, from = 0, ms = 600): Side[] {
  const at = (far: number | null, way: 1 | -1) => (far === null ? null : body({ x: WIDE / 2 + way * far * SIZE, size: SIZE }));
  let last: Side[] = [];
  for (let t = 0; t <= ms; t += 33) last = sides.see([at(left, -1), at(right, 1)], from + t, WIDE);
  return last;
}

describe('sides', () => {
  it('leave people alone who stand well apart', () => {
    expect(stand(new Sides(), 1.1, 1.1).map(({ step, over }) => [step, over])).toEqual([[null, false], [null, false]]);
  });

  it('send whoever comes too close back, and only them', () => {
    const sides = new Sides();
    stand(sides, 1.1, 1.1);
    expect(stand(sides, 1.1, 0.4, 1000).map((s) => s.step)).toEqual([null, 'right']);
    expect(stand(sides, 0.4, 1.1, 2000).map((s) => s.step)).toEqual(['left', null]);
    // It takes a proper step to be rid of it.
    expect(stand(sides, 0.7, 1.1, 3000)[0]!.step).toBe('left');
    expect(stand(sides, 0.95, 1.1, 4000)[0]!.step).toBeNull();
  });

  it('don’t mind somebody who only sways', () => {
    const sides = new Sides();
    stand(sides, 1.1, 1.1);
    expect(stand(sides, 1.1, 0.4, 1000, 200)[1]!.step).toBeNull();
  });

  it('say who is on the line, or over it', () => {
    const sides = new Sides();
    stand(sides, 1.1, 1.1);
    expect(stand(sides, 1.1, 0.4, 1000).map((s) => s.over)).toEqual([false, false]);
    expect(stand(sides, 1.1, -0.2, 2000, 0).map((s) => s.over)).toEqual([false, true]);
  });

  it('are smaller in a small room', () => {
    const sides = new Sides();
    expect(stand(sides, 0.6, 0.6).map((s) => s.step)).toEqual([null, null]);
    expect(stand(sides, 0.5, 0.6, 1000)[0]!.step).toBeNull();
    expect(stand(sides, 0.2, 0.6, 2000)[0]!.step).toBe('left');
    // Nobody's hands are ignored for standing where they started, however close that was.
    expect(stand(new Sides(), 0.25, 0.25).map(({ step, over }) => [step, over])).toEqual([[null, false], [null, false]]);
    expect(stand(new Sides(), 1.8, -1.2).map(({ step, over }) => [step, over])).toEqual([[null, false], [null, false]]);
  });

  it('meet where the two of them are, and are only for two', () => {
    const sides = new Sides();
    sides.see([body({ x: 0.3, size: SIZE }), body({ x: 1.1, size: SIZE })], 0, WIDE);
    expect(sides.line).toBeCloseTo(0.7 / WIDE);
    expect(new Sides().see([body()], 0, WIDE)).toEqual([{ step: null, over: false, x: null }]);
    expect(stand(sides, null, 1, 1000)[0]).toEqual({ step: null, over: false, x: null });
  });
});
