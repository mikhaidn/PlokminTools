import { describe, expect, it } from 'vitest';
import { body } from './testing.ts';
import { Arm, type Throw } from './throw.ts';

type Way = (t: number) => readonly [number, number];
const smooth = (v: number) => { const x = Math.min(1, Math.max(0, v)); return x * x * (3 - 2 * x); };
const from = ([x0, y0]: readonly [number, number], [x1, y1]: readonly [number, number], ms: number): Way => (t) => {
  const p = smooth(t / ms + 0.5);
  return [x0 + (x1 - x0) * p, y0 + (y1 - y0) * p];
};

/** The right hand goes this way, `t` in milliseconds from when it comes through. The other one hangs. */
function watch(way: Way, rate = 30): Throw[] {
  const arm = new Arm();
  const found: Throw[] = [];
  for (let t = -1200; t < 900; t += 1000 / rate) {
    const thrown = arm.see(body({ left: [-0.35, -0.9], right: way(t) }), 10_000 + t);
    if (thrown) found.push({ ...thrown, at: thrown.at - 10_000 });
  }
  return found;
}
const over = (ms = 200) => from([0.45, 0.45], [0, -0.75], ms);
const sidearm = (ms = 200) => from([1.1, -0.1], [-0.4, -0.3], ms);

describe('a throw', () => {
  it.each([18, 30, 60])('is found once, at %i pictures a second', (rate) => {
    const found = watch(over(), rate);
    expect(found).toHaveLength(1);
    expect(Math.abs(found[0]!.at)).toBeLessThan(40);
  });

  it('goes over the top or comes from the side', () => {
    expect(watch(over())[0]!.lift).toBeLessThan(-0.8);
    expect(watch(sidearm())[0]!).toMatchObject({ side: -1 });
    expect(watch(sidearm())[0]!.lift).toBeGreaterThan(-0.3);
  });

  it('is harder when it is faster', () => {
    expect(watch(over(130))[0]!.power).toBeGreaterThan(watch(over(260))[0]!.power + 0.15);
  });

  it('is one throw with the arm taken back first', () => {
    const back = from([0.35, -0.9], [0.5, 0.5], 260);
    const found = watch((t) => (t < -300 ? back(t + 600) : from([0.5, 0.5], [0, -0.75], 200)(t)));
    expect(found).toHaveLength(1);
    expect(Math.abs(found[0]!.at)).toBeLessThan(40);
  });

  it('isn’t fooled when the tracker takes the hand that hangs for the one that throws', () => {
    const arm = new Arm();
    const found: Throw[] = [];
    const mixed = [[0.1, -0.95], [-0.4, -0.7], [-0.2, -0.65], [0.36, -0.85]] as const;
    for (let t = -1200, n = 0; t < 900; t += 50, n++) {
      const during = t >= -500 && t < -300 ? mixed[Math.floor((t + 500) / 50)]! : ([0.5, -0.97] as const);
      const thrown = arm.see(body({ left: over()(t), right: during }), t + 5000);
      if (thrown) found.push(thrown);
    }
    expect(found).toHaveLength(1);
    expect(Math.abs(found[0]!.at - 5000)).toBeLessThan(40);
  });

  it('isn’t reaching up, putting a hand down or standing about', () => {
    expect(watch(from([0.35, -0.9], [0.45, 0.6], 200))).toEqual([]);
    expect(watch(from([0.45, 0.3], [0.35, -0.9], 600))).toEqual([]);
    expect(watch(from([0.5, -0.3], [0.35, -0.95], 160))).toEqual([]);
    expect(watch((t) => [0.4 + 0.1 * Math.sin(t / 90), -0.4])).toEqual([]);
  });
});
