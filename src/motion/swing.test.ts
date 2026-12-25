import { describe, expect, it } from 'vitest';
import { axisAngle, centering, conj, fromDeviceOrientation, headDirection, mul, type Quat } from './quat.ts';
import type { MotionSample } from './peak.ts';
import { fitSwing, SwingDetector, swingFromSwipe, tapFrom, type Swing } from './swing.ts';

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

/**
 * A person's whole stroke at 60 Hz: still, racket back, a moment, through the ball, still. Angles in
 * degrees; a forehand turns left (1), a backhand right (-1).
 */
function stroke({ start = 0, back = 60, backMs = 330, turn = 150, ms = 260, rise = 25, roll = 60, pause = 60, side = 1 } = {}): MotionSample[] {
  const parts = [
    { ms: 700, turn: 0, rise: 0, roll: 0 },
    { ms: backMs, turn: -back, rise: 0, roll: 0 },
    { ms: pause, turn: 0, rise: 0, roll: 0 },
    { ms, turn, rise, roll },
    { ms: 700, turn: 0, rise: 0, roll: 0 },
  ];
  const at = { turn: 0, rise: 0, roll: 0 };
  const r = Math.PI / 180;
  const attitude = (): Quat => mul(mul(axisAngle([0, 0, 1], at.turn * side * r), axisAngle([1, 0, 0], at.rise * r)), axisAngle([0, 1, 0], at.roll * side * r));
  const out: MotionSample[] = [];
  let t = start;
  let q = attitude();
  for (const part of parts) {
    const from = { ...at };
    for (let i = 1; i <= Math.round(part.ms / 16); i++) {
      const x = (i * 16) / part.ms;
      const k = x >= 1 ? 1 : x * x * (3 - 2 * x);
      for (const key of ['turn', 'rise', 'roll'] as const) at[key] = from[key] + part[key] * k;
      const next = attitude();
      const d = mul(conj(q), next);
      out.push({ t: (t += 16), rate: (2 * Math.acos(Math.min(1, Math.abs(d[0])))) / r / 0.016, q: next });
      q = next;
    }
  }
  return out;
}
const read = (d: SwingDetector, samples: readonly MotionSample[]) => samples.flatMap((s) => d.feed(s) ?? []);

describe('a person who has been measured', () => {
  const normal = [{}, { ms: 280, roll: 70 }, { ms: 250, roll: 52, rise: 30 }, { back: 70 }].map((o, i) => stroke({ ...o, start: i * 3000 }));
  const { good, feel } = fitSwing(normal);
  const swing = (o: Parameters<typeof stroke>[0]) => read(new SwingDetector(feel!), stroke(o));

  it('hits a plain ball at medium pace with a normal swing, which the standard reads as spin and curve', () => {
    expect(good).toBe(4);
    const before = read(new SwingDetector(), stroke()).at(-1)!;
    expect(before.lift).toBeGreaterThan(0.25);
    expect(before.curve).toBeGreaterThan(0.2);
    const [s, ...more] = swing({});
    expect(more).toEqual([]);
    expect(s!.power).toBeCloseTo(0.55, 1);
    expect(Math.abs(s!.lift)).toBeLessThan(0.15);
    expect(s!.curve).toBeCloseTo(0);
  });

  it('still hits harder, softer, with spin and with curve on purpose', () => {
    expect(swing({ ms: 190 })[0]!.power).toBeGreaterThan(0.8);
    expect(swing({ ms: 360 })[0]!.power).toBeLessThan(0.35);
    expect(swing({ rise: 65 })[0]!.lift).toBeGreaterThan(0.25);
    expect(swing({ rise: -25 })[0]!.lift).toBeLessThan(-0.25);
    expect(swing({ roll: 160 })[0]!.curve).toBeGreaterThan(0.3);
    expect(swing({ roll: -40 })[0]!.curve).toBeLessThan(-0.3);
  });

  it('is read the same on the backhand, where the wrist rolls the other way', () => {
    expect(swing({ side: -1 })).toHaveLength(1);
    expect(swing({ side: -1 })[0]!.curve).toBe(0);
  });

  it('isn’t swinging while taking the racket back quickly', () => {
    const quick = [0, 1, 2, 3].map((i) => stroke({ start: i * 3000, back: 100, backMs: 330 }));
    expect(read(new SwingDetector(), quick[0]!)).toHaveLength(2);
    expect(read(new SwingDetector(fitSwing(quick).feel!), quick[0]!)).toHaveLength(1);
  });

  it('may swing gently, and gets the whole range', () => {
    const gentle = [0, 1, 2, 3].map((i) => stroke({ start: i * 3000, back: 20, turn: 60, rise: 5, roll: 10, ms: 300 }));
    expect(read(new SwingDetector(), gentle[0]!)).toEqual([]);
    const [s] = read(new SwingDetector(fitSwing(gentle).feel!), gentle[0]!);
    expect(s!.power).toBeCloseTo(0.55, 1);
  });

  it('is not measured by getting into position', () => {
    const shuffle = stroke({ back: 0, turn: 40, ms: 300, rise: 0, roll: 0 });
    expect(fitSwing([shuffle]).good).toBe(0);
    expect(fitSwing([stroke({ back: 0, turn: 60, ms: 300, rise: 0, roll: 0 }), ...normal]).good).toBe(4);
  });
});

it('takes the real swing after a backswing quick enough to look like one', () => {
  const swings = read(new SwingDetector(), stroke({ back: 100, backMs: 300, pause: 0 }));
  expect(swings).toHaveLength(2);
  expect(swings[1]!.power).toBeGreaterThan(swings[0]!.power);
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
