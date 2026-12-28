import { describe, expect, it } from 'vitest';
import { between, bodyOf, sizeOf } from './body.ts';
import { fitOf, judge, outlines, rateOf } from './check.ts';
import { BEAT_MS, BEATS, Claps, lateness } from './clap.ts';
import { Places } from './places.ts';
import { handsUp, Swipes, type Swipe } from './swipe.ts';
import { body, hide } from './testing.ts';

const WIDE = 16 / 9;

it('a body is as in a mirror', () => {
  const marks = Array.from({ length: 33 }, (_, n) => ({ x: n === 15 ? 0.75 : 0.25, y: 0.5, visibility: 1 }));
  const b = bodyOf(marks, WIDE)!;
  // Their left hand is on the right of the camera's picture, and on the left of the screen.
  expect(b.wrists[0].x).toBeCloseTo(0.25 * WIDE);
  expect(b.wrists[1].x).toBeCloseTo(0.75 * WIDE);
  expect(bodyOf([], WIDE)).toBeNull();
});

describe('places', () => {
  const [ana, ben] = [body({ x: 0.45 }), body({ x: 1.3 })];

  it('go from left to right, whatever order they are seen in', () => {
    expect(new Places(2).sort([ben, ana], 0, WIDE)).toEqual([ana, ben]);
    expect(new Places(2).sort([ben], 0, WIDE)).toEqual([null, ben]);
  });

  it('stay with people who move, also while the other one can’t be seen', () => {
    const places = new Places(2);
    places.sort([ana, ben], 0, WIDE);
    let last: ReturnType<Places['sort']> = [];
    // Ben comes over to Ana's side.
    for (let i = 1; i <= 20; i++) last = places.sort([body({ x: 1.3 - i * 0.03 })], i * 33, WIDE);
    expect(last[0]).toBeNull();
    expect(last[1]).not.toBeNull();
  });

  it('each has a side, so they change places when they walk past each other', () => {
    const places = new Places(2);
    places.sort([ana, ben], 0, WIDE);
    let last: ReturnType<Places['sort']> = [];
    for (let i = 1; i <= 30; i++) last = places.sort([body({ x: 0.45 + i * 0.03 }), body({ x: 1.3 - i * 0.03 })], i * 33, WIDE);
    expect(last.map((b) => between(b!.shoulders).x.toFixed(2))).toEqual(['0.40', '1.35']);
  });

  it('are not for somebody who walks past in the background', () => {
    const far = body({ x: 0.2, size: 0.1 });
    expect(new Places(2).sort([far, ben], 0, WIDE)).toEqual([null, ben]);
    expect(new Places(1).sort([body({ x: 0.3, size: 0.25 }), ben], 0, WIDE)).toEqual([ben]);
  });
});

describe('swipes', () => {
  /** Moves the right hand along a path, `seconds` long, at 30 pictures a second. */
  function move(path: (t: number) => readonly [number, number], seconds: number, more: (i: number) => Parameters<typeof body>[0] & { hidden?: boolean } = () => ({})): Swipe[] {
    const swipes = new Swipes();
    const all: Swipe[] = [];
    for (let i = 0; i <= seconds * 30; i++) {
      const { hidden, ...pose } = more(i);
      const b = body({ ...pose, right: path(i / 30) });
      all.push(...swipes.see(hidden ? { ...b, hands: [b.hands[0], hide(b.hands[1])] } : b, i * (1000 / 30)).swipes);
    }
    return all;
  }
  const across = (t: number) => [Math.min(1.4, Math.max(-1.4, -1.4 + 7 * (t - 0.3))), 0.4] as const;

  it('a swing cuts from one side to the other without a gap', () => {
    const cuts = move(across, 1);
    expect(cuts.length).toBeGreaterThan(8);
    expect(cuts.every((c) => c.hand === 1)).toBe(true);
    for (const [i, c] of cuts.entries()) if (i) expect(c.from).toEqual(cuts[i - 1]!.to);
    expect(cuts[0]!.from.x).toBeLessThan(-1.2);
    expect(cuts.at(-1)!.to.x).toBeGreaterThan(1.2);
  });

  it('is the same from near and far away', () => {
    const [near, far] = [move(across, 1, () => ({ size: 0.4 })), move(across, 1, () => ({ size: 0.12, x: 1.2 }))];
    expect(far.length).toBe(near.length);
    expect(far.at(-1)!.to.x).toBeCloseTo(near.at(-1)!.to.x);
  });

  it('a slow or a shaking hand cuts nothing', () => {
    expect(move((t) => [t * 1.2, 0], 1)).toEqual([]);
    expect(move((t) => [0.5 + 0.03 * Math.sin(t * 97), 0.03 * Math.cos(t * 83)], 3)).toEqual([]);
  });

  it('a hand that is a blur for a few pictures goes straight on', () => {
    const cuts = move(across, 1, (i) => ({ hidden: i >= 13 && i <= 16 }));
    for (const [i, c] of cuts.entries()) if (i) expect(c.from).toEqual(cuts[i - 1]!.to);
    expect(cuts.at(-1)!.to.x).toBeGreaterThan(1.2);
  });

  it('a hand that turns up somewhere else is a mistake', () => {
    expect(move((t) => (Math.abs(t - 0.5) < 0.02 ? [-1.5, 1.2] : [0.8, 0]), 1)).toEqual([]);
  });
});

it('both hands above the head say yes', () => {
  expect(handsUp(body())).toBe(false);
  expect(handsUp(body({ left: [-0.4, 1.2] }))).toBe(false);
  expect(handsUp(body({ left: [-0.4, 1.2], right: [0.4, 1.2] }))).toBe(true);
  expect(handsUp(null)).toBe(false);
});

describe('clapping along', () => {
  const beats = Array.from({ length: BEATS }, (_, i) => 1000 + i * BEAT_MS);
  /** Somebody who claps `late` after every beat, holds it for a moment, and opens again. Seen `fps` times a second. */
  function clapping(late: (i: number) => number, fps = 30): number[] {
    const claps = new Claps();
    const heard: number[] = [];
    for (let at = 0; at < beats.at(-1)! + 1200; at += 1000 / fps) {
      const gap = Math.min(...beats.map((b, i) => {
        const t = at - b - late(i);
        return t < 0 ? 0.35 + Math.min(1.1, -t / 200) : t < 60 ? 0.35 : 0.35 + Math.min(1.1, (t - 60) / 200);
      }));
      const clap = claps.see(body({ left: [-gap / 2, -0.3], right: [gap / 2, -0.3] }), at);
      if (clap !== null) heard.push(clap);
    }
    return heard;
  }

  it.each([0, 80, 190, 400])('finds a lag of %i ms', (lag) => {
    for (const fps of [15, 30, 60]) {
      const claps = clapping((i) => lag + 15 * Math.sin(i * 5), fps);
      expect(claps.length).toBe(BEATS);
      const { count, lag: found } = lateness(claps, beats);
      expect(count).toBe(BEATS - 2);
      expect(Math.abs(found! - lag)).toBeLessThan(40);
    }
  });

  it('says nothing when the claps are all over the place, or too few', () => {
    expect(lateness(clapping((i) => (i * 197) % 500), beats).lag).toBeNull();
    expect(lateness(clapping(() => 100).slice(0, 5), beats)).toEqual({ count: 3, lag: null });
    expect(lateness([], beats)).toEqual({ count: 0, lag: null });
  });

  it('hands that stay together, or never meet, are no claps', () => {
    const claps = new Claps();
    for (let i = 0; i < 90; i++) expect(claps.see(body({ left: [-0.1, -0.3], right: [0.1, -0.3] }), i * 33)).toBeNull();
    for (let i = 90; i < 180; i++) expect(claps.see(body({ left: [-0.9 - 0.4 * Math.sin(i / 3), 0], right: [0.9, 0] }), i * 33)).toBeNull();
  });
});

describe('where to stand', () => {
  it.each([1, 2])('the outlines leave room for %i, and somebody in one fits', (count) => {
    for (const needs of ['arms', 'all'] as const) {
      for (const o of outlines(count, WIDE, needs)) {
        expect(o.x - 1.2 * o.size).toBeGreaterThanOrEqual(0);
        expect(o.y - 1.4 * o.size).toBeGreaterThanOrEqual(0);
        const b = body(o);
        expect(sizeOf(b)).toBeCloseTo(o.size);
        expect(fitOf(b, WIDE, needs)).toBe('ok');
      }
    }
  });

  it('nearly anywhere is fine, as long as the head and the chest are in the picture', () => {
    // In a small room: side by side, and too close for their hips.
    for (const x of [0.6, 1.2]) expect(fitOf(body({ x, y: 0.6, size: 0.5 }), WIDE, 'arms')).toBe('ok');
    expect(fitOf(body({ x: 0.2, size: 0.15 }), WIDE, 'arms')).toBe('ok');
  });

  it('says which way to go', () => {
    expect(fitOf(null, WIDE, 'arms')).toBe('missing');
    expect(fitOf(body({ size: 0.7 }), WIDE, 'arms')).toBe('back');
    expect(fitOf(body({ y: 0.8, size: 0.5 }), WIDE, 'arms')).toBe('back');
    expect(fitOf(body({ y: 0.6, size: 0.4 }), WIDE, 'all')).toBe('back');
    expect(fitOf(body({ size: 0.08 }), WIDE, 'arms')).toBe('closer');
    expect(fitOf(body({ x: WIDE }), WIDE, 'arms')).toBe('left');
    expect(fitOf(body({ x: 0 }), WIDE, 'arms')).toBe('right');
  });
});

it('the verdict goes by the weakest part, and says what helps', () => {
  expect(judge({ rate: 30, light: 0.4, lag: 150 })).toMatchObject({ grade: 'good', reach: 1 });
  expect(judge({ rate: 30, light: 0.4, lag: 150 }).findings.every((f) => !f.tip)).toBe(true);
  const dim = judge({ rate: 15, light: 0.12, lag: 150 });
  expect(dim.grade).toBe('fair');
  expect(dim.reach).toBeGreaterThan(1);
  expect(dim.findings.filter((f) => f.tip).map((f) => f.what)).toEqual(['light', 'rate']);
  expect(judge({ rate: 30, light: 0.4, lag: null }).grade).toBe('fair');
  expect(judge({ rate: 6, light: 0.4, lag: 150 }).grade).toBe('poor');
});

it('pictures a second don’t suffer from a slow start', () => {
  const steady = Array.from({ length: 20 }, (_, i) => 3000 + i * 40);
  expect(rateOf([0, 1500, ...steady])).toBeCloseTo(25);
  expect(rateOf([0])).toBe(0);
});
