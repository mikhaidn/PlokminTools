import { describe, expect, it } from 'vitest';
import { Bat, type BatSwing } from './bat.ts';
import { body, hide } from './testing.ts';

type Way = (t: number) => readonly [number, number];
const smooth = (v: number) => { const x = Math.min(1, Math.max(0, v)); return x * x * (3 - 2 * x); };

/** Both hands go this way, `t` in milliseconds from when they come through. */
function watch(way: Way, { rate = 30, from = -900, to = 700, shiver = 0, hidden = false, uneven = 0 } = {}): BatSwing[] {
  const bat = new Bat();
  const found: BatSwing[] = [];
  for (let t = from, n = 0; t < to; t += 1000 / rate, n++) {
    // The clock of some cameras jumps about, and the picture doesn't.
    const [x, y] = way(t + (n % 3 === 1 ? uneven : 0));
    const wobble = shiver * Math.sin(n * 2.4);
    const b = body({ left: [x - 0.06 + wobble, y], right: [x + 0.06, y - wobble] });
    const swing = bat.see(hidden ? { ...b, hands: [hide(b.hands[0]), b.hands[1]] } : b, 10_000 + t);
    if (swing) found.push({ ...swing, at: swing.at - 10_000 });
  }
  return found;
}

/** Facing the camera: from the right shoulder to the left. */
const facing = (ms = 260, side = 1): Way => (t) => [side * (0.7 - 1.6 * smooth(t / ms + 0.5)), -0.1];
/** Side on to it: out in front of the chest, and back round the other shoulder. */
const sideOn = (ms = 300): Way => (t) => [0.25 + 1.1 * Math.sin(Math.PI * Math.min(1, Math.max(0, t / ms + 0.5))), -0.2];

describe('a swing with both hands', () => {
  it.each([18, 25, 30, 60])('is timed by when they came through, at %i pictures a second', (rate) => {
    const [swing, ...more] = watch(facing(), { rate });
    expect(more).toEqual([]);
    expect(Math.abs(swing!.at)).toBeLessThan(28);
    expect(swing!.side).toBe(1);
    expect(swing!.power).toBeGreaterThan(0.2);
  });

  it('works for left-handers, with a hand out of sight, and with a tracker that shivers', () => {
    expect(watch(facing(260, -1))[0]!.side).toBe(-1);
    expect(watch(facing(), { hidden: true })).toHaveLength(1);
    expect(watch(facing(), { shiver: 0.04 })).toHaveLength(1);
  });

  it('doesn’t need pictures that come evenly', () => {
    for (let shift = 0; shift < 33; shift += 3) {
      const found = watch(facing(), { from: -900 + shift, uneven: 14 });
      expect(found).toHaveLength(1);
      expect(Math.abs(found[0]!.at)).toBeLessThan(28);
    }
  });

  it('is found from the side as well, close enough to correct', () => {
    const found = watch(sideOn());
    expect(found.length).toBe(1);
    expect(Math.abs(found[0]!.at)).toBeLessThan(110);
    expect(found[0]!.side).toBe(1);
  });

  it('is harder when it is faster, and lifts when it goes up', () => {
    expect(watch(facing(170))[0]!.power).toBeGreaterThan(watch(facing(330))[0]!.power + 0.15);
    const rising: Way = (t) => [facing()(t)[0], -0.5 + 1 * smooth(t / 260 + 0.5)];
    expect(watch(rising)[0]!.lift).toBeGreaterThan(0.5);
    expect(Math.abs(watch(facing())[0]!.lift)).toBeLessThan(0.1);
  });

  it('isn’t getting ready, clapping or standing about', () => {
    expect(watch((t) => [0.4, -0.9 + 0.8 * smooth(t / 250 + 0.5)])).toEqual([]);
    expect(watch((t) => [0.5 + 0.12 * Math.sin(t / 90), -0.1], { shiver: 0.03 })).toEqual([]);
    const bat = new Bat();
    for (let t = 0; t < 3000; t += 33) {
      const gap = 0.45 * Math.abs(Math.sin(t / 220));
      expect(bat.see(body({ left: [-gap, 0], right: [gap, 0] }), t)).toBeNull();
    }
  });

  it('takes the swing and not the winding up before it', () => {
    const wind: Way = (t) => (t < -330 ? [0.1 + 0.6 * smooth((t + 600) / 230), -0.1] : facing(200)(t));
    const found = watch(wind);
    expect(Math.abs(found.at(-1)!.at)).toBeLessThan(35);
  });
});
