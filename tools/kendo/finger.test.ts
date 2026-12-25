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

it('cuts with a swipe, without guarding on the way', () => {
  const s = sword();
  const path = Array.from({ length: 7 }, (_, i) => ({ t: i * 15, x: 380 - i * 25, y: 500 }));
  path.forEach((_, i) => s.stroke(path.slice(0, i + 1), half, false));
  vi.advanceTimersByTime(200);
  s.stroke(path, half, true);
  expect(made).toEqual(['left']);
});
