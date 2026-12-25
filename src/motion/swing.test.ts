import { describe, expect, it } from 'vitest';
import { axisAngle, centering, fromDeviceOrientation, headDirection, mul, type Quat } from './quat.ts';
import { SwingDetector, swingFromSwipe, tapFrom, type Swing } from './swing.ts';

/** A 60 Hz swing: speed rises to `peak` deg/s at 100 ms and falls away, turning about `axis`. */
function swingThrough(d: SwingDetector, start: number, peak: number, axis: [number, number, number]): Swing[] {
  const out: Swing[] = [];
  let q: Quat = [1, 0, 0, 0];
  for (let ms = 0; ms <= 300; ms += 16) {
    const rate = peak * Math.exp(-(((ms - 96) / 55) ** 2));
    q = mul(axisAngle(axis, ((rate * 0.016) / 180) * Math.PI), q);
    const s = d.feed({ t: start + ms, rate, q });
    if (s) out.push(s);
  }
  return out;
}

describe('SwingDetector', () => {
  it('reports one swing, stamped at its fastest moment', () => {
    const d = new SwingDetector();
    const swings = swingThrough(d, 1000, 900, [0, 0, 1]);
    expect(swings).toHaveLength(1);
    expect(swings[0]!.t).toBe(1096);
    expect(swings[0]!.power).toBeGreaterThan(0.3);
    expect(swings[0]!.power).toBeLessThan(0.6);
    expect(swings[0]!.lift).toBeCloseTo(0);
  });

  it('reads topspin from the head rising and slice from it dropping', () => {
    expect(swingThrough(new SwingDetector(), 0, 900, [1, 0, 0])[0]!.lift).toBeGreaterThan(0.4);
    expect(swingThrough(new SwingDetector(), 0, 900, [-1, 0, 0])[0]!.lift).toBeLessThan(-0.4);
  });

  it('reads curve from the wrist rolling about the length of the phone', () => {
    expect(swingThrough(new SwingDetector(), 0, 1000, [0, 1, 0])[0]!.curve).toBeGreaterThan(0.4);
    expect(swingThrough(new SwingDetector(), 0, 1000, [0, -1, 0])[0]!.curve).toBeLessThan(-0.4);
    expect(swingThrough(new SwingDetector(), 0, 1000, [0, 0, 1])[0]!.curve).toBe(0);
  });

  it('ignores fidgeting', () => {
    expect(swingThrough(new SwingDetector(), 0, 300, [0, 0, 1])).toEqual([]);
  });

  it('ignores the racket coming straight back, then takes the next swing', () => {
    const d = new SwingDetector();
    expect(swingThrough(d, 0, 900, [0, 0, 1])).toHaveLength(1);
    expect(swingThrough(d, 310, 700, [0, 0, -1])).toHaveLength(0);
    expect(swingThrough(d, 1500, 900, [0, 0, 1])).toHaveLength(1);
  });
});

describe('phone attitude', () => {
  it('knows where the top edge points', () => {
    const flat = headDirection(fromDeviceOrientation(0, 0, 0));
    expect(flat[1]).toBeCloseTo(1); // north
    const upright = headDirection(fromDeviceOrientation(40, 90, 0));
    expect(upright[2]).toBeCloseTo(1); // up
  });

  it('centres on wherever the phone points now', () => {
    const q = fromDeviceOrientation(130, 20, 10);
    const [x, y, z] = headDirection(mul(centering(q), q));
    expect(x).toBeCloseTo(0);
    expect(y).toBeGreaterThan(0.9);
    expect(z).toBeCloseTo(headDirection(q)[2]);
  });
});

describe('swingFromSwipe', () => {
  const swipe = (dx: number, dy: number, ms: number) => Array.from({ length: 9 }, (_, i) => ({ t: (i * ms) / 8, x: (dx * i) / 8, y: (dy * i) / 8 }));

  it('makes quick swipes swings, with upward ones as topspin', () => {
    const s = swingFromSwipe(swipe(200, -200, 120), 400)!;
    expect(s.lift).toBeCloseTo(1);
    expect(s.power).toBeGreaterThan(0.5);
    expect(s.curve).toBeCloseTo(0);
    expect(swingFromSwipe(swipe(200, 0, 120), 400)!.lift).toBeCloseTo(0);
  });

  it('curves the way an arcing swipe turns', () => {
    // Up and over to the right: turning clockwise as it goes.
    const arc = Array.from({ length: 9 }, (_, i) => ({ t: i * 15, x: 100 - 100 * Math.cos((i / 8) * Math.PI), y: -100 * Math.sin((i / 8) * Math.PI) }));
    expect(swingFromSwipe(arc, 400)!.curve).toBeGreaterThan(0.5);
    expect(swingFromSwipe(arc.map((p) => ({ ...p, y: -p.y })), 400)!.curve).toBeLessThan(-0.5);
  });

  it('ignores taps and slow drags', () => {
    expect(swingFromSwipe(swipe(5, 0, 50), 400)).toBeNull();
    expect(swingFromSwipe(swipe(200, 0, 2000), 400)).toBeNull();
    expect(swingFromSwipe([], 400)).toBeNull();
  });

  it('knows a tap, made when the finger landed, from a swipe or a touch that was taken away', () => {
    expect(tapFrom(swipe(5, 0, 80).map((p) => ({ ...p, t: p.t + 1000 })), 400)).toBe(1000);
    expect(tapFrom(swipe(200, 0, 80), 400)).toBeNull();
    expect(tapFrom(swipe(5, 0, 80).slice(0, 1), 400)).toBeNull();
  });
});
