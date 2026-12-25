import { describe, expect, it } from 'vitest';
import { axisAngle, fromDeviceOrientation, headDirection, mul, type Quat, type V3 } from '../../src/motion/quat.ts';
import { blocks, CutDetector, cutFromSwipe, CUTS, cutName, guardAgainst, guardName, guardOf, GuardWatch, readMove, type CutMade } from './blade.ts';

const rad = Math.PI / 180;
/** A phone whose tip points `up` degrees above level and `right` degrees right of the screen. */
const aim = (up: number, right: number): Quat => mul(axisAngle([0, 0, 1], -right * rad), axisAngle([1, 0, 0], up * rad));

/** Moves from one attitude to another at 60 Hz, fastest in the middle, and collects any cuts. */
function sweep(d: CutDetector, start: number, ms: number, path: (share: number) => Quat): CutMade[] {
  const out: CutMade[] = [];
  let last = path(0);
  for (let t = 0; t <= ms + 80; t += 16) {
    const x = Math.min(1, t / ms);
    const q = path(x * x * (3 - 2 * x));
    const dot = Math.min(1, Math.abs(q.reduce((sum, v, i) => sum + v * last[i]!, 0)));
    const cut = d.feed({ t: start + t, rate: (2 * Math.acos(dot)) / rad / 0.016, q });
    last = q;
    if (cut) out.push(cut);
  }
  return out;
}
const between = (a: [number, number], b: [number, number]) => (k: number) => aim(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k);

describe('CutDetector', () => {
  it.each([
    ['down', [100, 0], [-10, 0]],
    ['down', [130, 0], [0, 0]], // from right back over the shoulder
    ['left', [15, 90], [10, -50]],
    ['right', [15, -90], [10, 50]],
  ] as const)('reads a cut %s, once, at its fastest moment', (cut, from, to) => {
    const cuts = sweep(new CutDetector(), 1000, 200, between([...from], [...to]));
    expect(cuts.map((c) => c.cut)).toEqual([cut]);
    expect(cuts[0]!.t - 1000).toBeGreaterThan(75);
    expect(cuts[0]!.t - 1000).toBeLessThan(125);
    expect(cuts[0]!.power).toBeGreaterThan(0.1);
  });

  it('doesn’t take raising the sword, or going into a guard, for a cut', () => {
    expect(sweep(new CutDetector(), 0, 160, between([15, 0], [110, 0]))).toEqual([]); // raised overhead
    expect(sweep(new CutDetector(), 0, 160, between([15, 0], [5, 90]))).toEqual([]); // level, across
    expect(sweep(new CutDetector(), 0, 160, between([15, 0], [70, -90]))).toEqual([]); // upright, leaning left
  });

  it('takes a raise and a cut in one movement as one cut', () => {
    const d = new CutDetector();
    expect(sweep(d, 0, 160, between([15, 0], [110, 0]))).toEqual([]);
    expect(sweep(d, 260, 180, between([110, 0], [-5, 0])).map((c) => c.cut)).toEqual(['down']);
  });

  it('ignores slow movements', () => {
    expect(sweep(new CutDetector(), 0, 700, between([100, 0], [0, 0]))).toEqual([]);
  });
});

describe('guards', () => {
  const tip = (up: number, right: number) => headDirection(aim(up, right));

  it('cover the head when level, and a side when upright and leaning', () => {
    expect(guardOf(tip(5, 85))).toBe('head');
    expect(guardOf(tip(-10, -80))).toBe('head');
    expect(guardOf(tip(65, 90))).toBe('right');
    expect(guardOf(tip(65, -80))).toBe('left');
  });

  it('cover nothing pointing ahead, straight up, or back over the shoulder', () => {
    for (const t of [tip(20, 0), tip(90, 0), tip(130, 0)]) expect(guardOf(t)).toBeNull();
  });

  it('answer the cut that comes at them from across', () => {
    for (const cut of CUTS) for (const other of CUTS) expect(blocks(guardAgainst(cut), other)).toBe(cut === other);
    expect(blocks(null, 'down')).toBe(false);
  });

  it('count from when they were taken up, once held', () => {
    const w = new GuardWatch();
    const up: V3 = tip(65, -80);
    expect(w.update(tip(20, 0), 0)).toBeNull();
    expect(w.update(up, 100)).toBeNull();
    expect(w.update(up, 160)).toBe(100);
    expect(w.guard).toBe('left');
    expect(w.update(up, 200)).toBeNull();
    expect(w.update(tip(20, 0), 300)).toBeNull();
    expect(w.update(up, 320)).toBeNull(); // a wobble changes nothing
    expect(w.guard).toBe('left');
  });

  it('read the same from a real phone’s angles', () => {
    // Phone upright, screen towards you, tipped over to its left.
    expect(guardOf(headDirection(mul(axisAngle([0, 1, 0], -30 * rad), fromDeviceOrientation(0, 90, 0))))).toBe('left');
  });
});

it('swipes travel the way the blade does', () => {
  const swipe = (dx: number, dy: number) => cutFromSwipe(Array.from({ length: 9 }, (_, i) => ({ t: i * 15, x: (dx * i) / 8, y: (dy * i) / 8 })), 400)?.cut ?? null;
  expect(swipe(0, 200)).toBe('down');
  expect(swipe(-200, 30)).toBe('left');
  expect(swipe(200, -30)).toBe('right');
  expect(swipe(0, -200)).toBeNull();
  expect(swipe(5, 5)).toBeNull();
});

it('moves survive the trip as names', () => {
  expect(readMove(cutName('left'))).toEqual({ k: 'cut', cut: 'left' });
  expect(readMove(guardName('head'))).toEqual({ k: 'guard', guard: 'head' });
  expect(readMove(guardName(null))).toEqual({ k: 'guard', guard: null });
  expect(readMove('cut-up')).toBeNull();
});
