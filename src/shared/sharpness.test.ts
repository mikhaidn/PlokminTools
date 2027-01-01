import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Sharpness } from './sharpness.ts';

beforeEach(() => void vi.stubGlobal('devicePixelRatio', 1));
afterEach(() => void vi.unstubAllGlobals());

/** Draws for a while on a screen where a frame takes `cost(ratio)`, and gives each ratio it went through. */
function play(sharp: Sharpness, cost: (ratio: number) => number, { from = 0, ms = 15_000 } = {}): number[] {
  const seen = [sharp.ratio()];
  for (let t = from; t < from + ms; t += cost(seen.at(-1)!)) if (sharp.keepUp(t)) seen.push(sharp.ratio());
  return seen;
}
/** A screen shows a picture at its next refresh, so a frame takes a whole number of those. */
const on = (refresh: number, full: number) => (ratio: number) => refresh * Math.max(1, Math.ceil((full * ratio ** 2) / refresh));

it('stays sharp on a screen that keeps up, at 60 or 50 a second, and after a hiccup', () => {
  expect(play(new Sharpness(), on(1000 / 60, 9))).toEqual([1]);
  expect(play(new Sharpness(), on(20, 9))).toEqual([1]);
  let n = 0;
  expect(play(new Sharpness(), () => (++n === 200 ? 900 : 16.7))).toEqual([1]);
});

it('takes fewer pixels until the frames come in time, and no fewer after that', () => {
  const seen = play(new Sharpness(), on(1000 / 60, 28));
  expect(seen).toEqual([1, 0.75]);
  // Two steps, of which the first alone changes nothing that anybody could see.
  expect(play(new Sharpness(), on(1000 / 60, 50)).at(-1)).toBeCloseTo(0.5625);
});

it('stops at the fewest it may take, and stays there as long as that is better', () => {
  expect(play(new Sharpness(), (r) => 200 * r ** 2).at(-1)).toBe(0.5);
  expect(play(new Sharpness({ least: 0.35 }), (r) => 400 * r ** 2).at(-1)).toBe(0.35);
});

it('gives the pixels back where they aren’t what is slow, and doesn’t keep trying', () => {
  const sharp = new Sharpness();
  expect(play(sharp, () => 1000 / 30).at(-1)).toBe(1);
  expect(play(sharp, () => 1000 / 30, { from: 20_000 })).toEqual([1]);
  // More to draw than before is another matter.
  expect(play(sharp, (r) => 90 * r ** 2, { from: 40_000 }).at(-1)).toBeLessThan(1);
});

it('doesn’t count the time a game was held', () => {
  const sharp = new Sharpness();
  for (let t = 0; t < 60_000; t += 1500) expect(sharp.keepUp(t)).toBe(false);
});

it('never draws more than it may, however fine the screen', () => {
  vi.stubGlobal('devicePixelRatio', 3);
  expect(new Sharpness().ratio()).toBe(2);
  expect(new Sharpness({ most: 3 }).ratio()).toBe(3);
  expect(new Sharpness({ mostPixels: 1920 * 1080 }).ratio(1920, 1080)).toBe(1);
});
