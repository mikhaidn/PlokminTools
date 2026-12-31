import { describe, expect, it } from 'vitest';
import { LAYOUT_IDS, LAYOUTS, nextLayout, TALL, type Key } from './layouts.ts';

/** How far apart the edges of two of them are, at least. */
function gap(a: Key, b: Key): number {
  if (a.side !== b.side) return Infinity;
  const [dx, dy] = [Math.abs(a.x - b.x), Math.abs(a.y - b.y)];
  if (a.round && b.round) return Math.hypot(dx, dy) - (a.w + b.w) / 2;
  return Math.max(dx - (a.w + b.w) / 2, dy - (a.h + b.h) / 2);
}

describe('layouts', () => {
  it('fit on half of a phone held upright, and leave room between buttons', () => {
    for (const id of LAYOUT_IDS) {
      const { keys } = LAYOUTS[id];
      for (const [i, k] of keys.entries()) {
        expect(k.x - k.w / 2, `${id} ${k.button}`).toBeGreaterThanOrEqual(0.07);
        expect(k.x + k.w / 2, `${id} ${k.button}`).toBeLessThanOrEqual(4.3);
        expect(k.y - k.h / 2, `${id} ${k.button}`).toBeGreaterThanOrEqual(0.09);
        expect(k.y + k.h / 2, `${id} ${k.button}`).toBeLessThanOrEqual(TALL);
        // 45 pixels a unit on a small phone: nothing is less than a fingertip.
        expect(Math.min(k.w, k.h) * 45, `${id} ${k.button}`).toBeGreaterThanOrEqual(44);
        for (const other of keys.slice(i + 1)) expect(gap(k, other), `${id} ${k.button} ${other.button}`).toBeGreaterThan(0.03);
      }
    }
  });
  it('can do everything: a jump, a grab, and a heavy hit one way or another', () => {
    for (const { keys, leaps, heavySwipe } of LAYOUT_IDS.map((id) => LAYOUTS[id])) {
      const has = (b: string) => keys.some((k) => k.button === b);
      expect([has('hit'), has('special'), has('shield')]).toEqual([true, true, true]);
      expect(has('jump') !== leaps).toBe(true);
      expect(has('heavy') !== heavySwipe).toBe(true);
      expect(has('grab') || has('heavy')).toBe(true);
    }
  });
  it('come round again', () => {
    expect(LAYOUT_IDS.reduce((id) => nextLayout(id), LAYOUT_IDS[0]!)).toBe(LAYOUT_IDS[0]);
  });
});
