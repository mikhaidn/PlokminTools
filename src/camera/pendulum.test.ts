import { describe, expect, it } from 'vitest';
import { Pendulum, type Stroke } from './pendulum.ts';
import { body, hide } from './testing.ts';

interface At {
  /** Where the hands hang, in radians to the right. */
  angle?: number;
  /** The whole upper body, in upper bodies to the right. */
  lean?: number;
  apart?: number;
  hidden?: boolean;
}
const SIZE = 0.3;
const smooth = (v: number) => { const x = Math.min(1, Math.max(0, v)); return x * x * (3 - 2 * x); };
/** From one value to the next, each at its time in milliseconds. */
const along = (...stops: readonly (readonly [number, number])[]) => (t: number): number => {
  const next = stops.findIndex(([at]) => at > t);
  if (next < 0) return stops.at(-1)![1];
  if (next === 0) return stops[0]![1];
  const [[t0, a], [t1, b]] = [stops[next - 1]!, stops[next]!];
  return a + (b - a) * smooth((t - t0) / (t1 - t0));
};

/** Somebody whose hands shiver a little, `ms` long. */
function watch(way: (t: number) => At, ms: number, { rate = 30, p = new Pendulum(), each = () => undefined as void }: { rate?: number; p?: Pendulum; each?: (t: number, p: Pendulum) => void } = {}): { p: Pendulum; strokes: Stroke[] } {
  const strokes: Stroke[] = [];
  for (let t = 0; t < ms; t += 1000 / rate) {
    const { angle = 0, lean = 0, apart = 0.12, hidden = false } = way(t);
    const shiver = 0.012 * Math.sin(t * 1.7);
    const [x, y] = [0.9 * Math.sin(angle) + shiver, -0.9 * Math.cos(angle)];
    // The tracker is never quite sure how large somebody is.
    const size = SIZE * (1 + 0.03 * Math.sin(t * 2.3));
    const b = body({ x: 0.89 + lean * SIZE, size, left: [x - apart / 2, y], right: [x + apart / 2, y] });
    const stroke = p.see(hidden ? { ...b, hands: [b.hands[0], hide(b.hands[1])] } : b, 5000 + t);
    if (stroke) strokes.push({ ...stroke, at: stroke.at - 5000 });
    each(t, p);
  }
  return { p, strokes };
}
const swing = (back: number, { side = 1, down = 350, on = -0.3 } = {}) => along([1000, 0], [1600, side * back], [1800, side * back], [1800 + down, side * on * back]);

describe('a swing', () => {
  it.each([15, 30, 60])('comes through once, at %i pictures a second', (rate) => {
    const { strokes } = watch((t) => ({ angle: swing(0.6)(t) }), 2800, { rate });
    expect(strokes.map((s) => s.k)).toEqual(['through']);
    expect((strokes[0] as { back: number }).back).toBeCloseTo(0.6, 1);
    expect(strokes[0]!.at).toBeGreaterThan(1900);
    expect(strokes[0]!.at).toBeLessThan(2250);
  });

  it('goes to either side, and may stop where the ball is', () => {
    expect(watch((t) => ({ angle: swing(0.5, { side: -1 })(t) }), 2800).strokes.map((s) => s.k)).toEqual(['through']);
    expect(watch((t) => ({ angle: swing(0.5, { on: 0 })(t) }), 2800).strokes.map((s) => s.k)).toEqual(['through']);
  });

  it('counts how far back it was, whether that is a little or a lot', () => {
    for (const back of [0.25, 0.5, 1]) {
      const { strokes } = watch((t) => ({ angle: swing(back)(t) }), 2800);
      expect(Math.abs((strokes[0] as { back: number }).back - back), String(back)).toBeLessThan(0.08);
    }
  });

  it('says how far that is while it is held back, and takes less for an answer', () => {
    const seen: (number | null)[] = [];
    const way = along([1000, 0], [1600, 0.9], [2200, 0.9], [2700, 0.4], [3600, 0.4], [3900, -0.2]);
    const { strokes } = watch((t) => ({ angle: way(t) }), 4600, { each: (t, p) => void (Math.abs(t - 3500) < 20 && seen.push(p.back)) });
    expect(seen[0]).toBeCloseTo(0.4, 1);
    expect(strokes).toHaveLength(1);
    expect((strokes[0] as { back: number }).back).toBeCloseTo(0.4, 1);
  });

  it('can be called off by putting it back slowly', () => {
    const way = along([1000, 0], [1600, 0.7], [1900, 0.7], [3300, 0]);
    expect(watch((t) => ({ angle: way(t) }), 4000).strokes.map((s) => s.k)).toEqual(['eased']);
  });

  it('is found with one hand behind the other', () => {
    expect(watch((t) => ({ angle: swing(0.6)(t), hidden: t > 1200 }), 2800).strokes.map((s) => s.k)).toEqual(['through']);
  });

  it('is over when it is through: following it, and coming back, is not another', () => {
    const way = along([1000, 0], [1600, 0.7], [1950, -0.7], [2600, -0.7], [3300, 0]);
    expect(watch((t) => ({ angle: way(t) }), 4500).strokes).toHaveLength(1);
  });

  it('isn’t two hands that hang there, although the tracker often takes one for the other', () => {
    const p = new Pendulum();
    for (let t = 0, n = 0; t < 6000; t += 80, n++) {
      // As it was seen with drawn people.
      const [left, right] = ([[-0.15, -0.16], [-0.03, -0.22], [-0.16, -0.11], [-0.18, -0.1], [-0.47, -0.11], [-0.18, -0.09], [-0.18, -0.08], [-0.1, -0.12], [-0.41, -0.05], [0.4, -0.39]] as const)[n % 10]!;
      expect(p.see(body({ left: [left, -1], right: [right, -1] }), 5000 + t)).toBeNull();
      expect(p.holding).toBe('apart');
    }
  });

  it('needs both hands on it', () => {
    const { p, strokes } = watch((t) => ({ angle: swing(0.6)(t), apart: 0.9 }), 2800);
    expect(strokes).toEqual([]);
    expect(p.holding).toBe('apart');
  });
});

describe('standing there', () => {
  it('isn’t a swing, with hands that shiver or sink a little', () => {
    const { p, strokes } = watch((t) => ({ angle: 0.05 * Math.sin(t / 400) }), 6000);
    expect(strokes).toEqual([]);
    expect(p.holding).toBe('rest');
  });

  it('aims by leaning, and a swing doesn’t change that', () => {
    const lean = along([1000, 0], [1600, 0.4]);
    const sway = along([2500, 0], [3000, 0.2]);
    const angle = along([2500, 0], [3100, 0.7], [3300, 0.7], [3650, -0.3]);
    const seen: number[] = [];
    const { strokes } = watch((t) => ({ lean: lean(t) + sway(t), angle: angle(t) }), 3600, { each: (t, p) => void (t > 2300 && seen.push(p.lean)) });
    expect(strokes).toHaveLength(1);
    for (const l of seen) expect(l).toBeCloseTo(0.4, 1);
  });

  it('leans neither way again when somebody begins anew', () => {
    const lean = along([1000, 0], [1500, 0.5]);
    const seen: number[] = [];
    const { p } = watch((t) => ({ lean: lean(t) }), 3500, { each: (t, p) => {
      if (Math.abs(t - 2000) > 17) return;
      seen.push(p.lean);
      p.square();
      expect(p.ready).toBe(false);
    } });
    expect(seen[0]).toBeCloseTo(0.5, 1);
    expect(p.ready).toBe(true);
    expect(p.lean).toBeCloseTo(0, 1);
  });

  it('may be anywhere: a quick step to the side isn’t a swing, even if the arms lag behind', () => {
    for (const ms of [150, 300, 600]) {
      const step = along([1500, 0], [1500 + ms, 0.8]);
      const { p, strokes } = watch((t) => ({ lean: step(t), angle: 1.2 * (step(t - 60) - step(t)) }), 4000);
      expect(strokes, String(ms)).toEqual([]);
      expect(p.lean).toBeCloseTo(0.8, 1);
    }
  });

  it('forgets it when the hands let go', () => {
    expect(watch((t) => ({ apart: t > 1500 ? 0.9 : 0.12 }), 2500).p.ready).toBe(false);
    const { p } = watch(() => ({}), 1000);
    expect(p.ready).toBe(true);
    p.see(null, 7000);
    expect(p.holding).toBe('none');
  });
});
