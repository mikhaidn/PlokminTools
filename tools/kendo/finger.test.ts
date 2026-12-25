import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Cut, Guard } from './blade.ts';
import { FingerSword, guardAt } from './finger.ts';

const half = { left: 200, top: 100, width: 200, height: 600 };
const made: (Cut | Guard | null)[] = [];
const sword = () => new FingerSword({ cut: (c) => made.push(c.cut), guard: (g) => made.push(g) });

beforeEach(() => {
  made.length = 0;
  vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

it('guards by where a finger rests in its own area', () => {
  expect(guardAt({ x: 210, y: 150 }, half)).toBe('head');
  expect(guardAt({ x: 210, y: 500 }, half)).toBe('left');
  expect(guardAt({ x: 390, y: 500 }, half)).toBe('right');
});

it('holds a guard while a finger rests, and lowers it when it lifts', () => {
  const s = sword();
  const p = { t: 0, x: 390, y: 500 };
  s.stroke([p], half, false);
  expect(made).toEqual([]);
  vi.advanceTimersByTime(200);
  expect(made).toEqual(['right']);
  s.stroke([p, { ...p, t: 300 }], half, true);
  expect(made).toEqual(['right', null]);
});

/** A finger crossing to the left in 90 ms, reported as it goes. */
const path = Array.from({ length: 7 }, (_, i) => ({ t: i * 15, x: 380 - i * 25, y: 500 }));
function swipe(s: FingerSword): void {
  path.forEach((_, i) => {
    vi.advanceTimersByTime(i ? 15 : 0);
    s.stroke(path.slice(0, i + 1), half, false);
  });
}

it('cuts with a swipe, once, without guarding on the way', () => {
  const s = sword();
  swipe(s);
  s.stroke(path, half, true);
  vi.advanceTimersByTime(500);
  expect(made).toEqual(['left']);
  swipe(s); // and again, with the next touch
  s.stroke(path, half, true);
  expect(made).toEqual(['left', 'left']);
});

it('cuts at once when the finger stays on the glass', () => {
  const s = sword();
  swipe(s);
  vi.advanceTimersByTime(60);
  expect(made).toEqual(['left']);
  vi.advanceTimersByTime(900);
  s.stroke([...path, { ...path.at(-1)!, t: 1050 }], half, true);
  expect(made).toEqual(['left']);
});

it('gives up a guard to cut', () => {
  const s = sword();
  s.stroke([{ t: -200, x: 380, y: 500 }], half, false);
  vi.advanceTimersByTime(200);
  path.forEach((_, i) => s.stroke([{ t: -200, x: 380, y: 500 }, ...path.slice(0, i + 1)], half, false));
  vi.advanceTimersByTime(60);
  expect(made).toEqual(['right', null, 'left']);
});

it('lets go without cutting when the system takes the finger away', () => {
  const s = sword();
  path.slice(0, 5).forEach((_, i) => s.stroke(path.slice(0, i + 1), half, false));
  s.stroke(path.slice(0, 1), half, true);
  vi.advanceTimersByTime(500);
  expect(made).toEqual([]);
});
