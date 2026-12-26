import { describe, expect, it } from 'vitest';
import { across, down, hall, HEAD, RAIL, TABLE_H, TABLE_W, upClose, type Place } from './layout.ts';
import { LAST_X } from './rack.ts';

const box = ({ left, top, u }: Place) => ({ left, top, right: left + TABLE_W * u, bottom: top + TABLE_H * u });
function fits(places: Place[], w: number, h: number): void {
  const boxes = places.map(box);
  boxes.forEach((a, i) => {
    expect(a.left).toBeGreaterThanOrEqual(0);
    expect(a.top).toBeGreaterThanOrEqual(0);
    expect(a.right).toBeLessThanOrEqual(w + 0.01);
    expect(a.bottom).toBeLessThanOrEqual(h + 0.01);
    for (const b of boxes.slice(i + 1)) expect(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top).toBe(true);
  });
}
const SCREENS = [[1920, 1080], [1366, 700], [1024, 768], [390, 760], [760, 340]] as const;

describe('the hall', () => {
  it('has room for up to eight tables on any screen', () => {
    for (const [w, h] of SCREENS) for (let n = 1; n <= 8; n++) {
      const places = hall(w, h, n);
      expect(places).toHaveLength(n);
      fits(places, w, h);
    }
  });
  it('leaves the lower right corner to the lobby', () => {
    for (let n = 1; n <= 8; n++) {
      const places = hall(1600, 900, n, true);
      fits(places, 1600, 900);
      for (const b of places.map(box)) expect(b.right).toBeLessThanOrEqual(1600 * 0.9);
    }
  });
  it('shows the one you play on by touch large, and the others beside it', () => {
    for (const [w, h] of [[390, 760], [760, 340]] as const) for (const n of [2, 8]) {
      const places = upClose(w, h, n, 1);
      expect(places).toHaveLength(n);
      fits(places, w, h);
      places.forEach((p, i) => i !== 1 && expect(p.u).toBeLessThanOrEqual(places[1]!.u));
    }
  });
});

it('every ball lies between the cushions', () => {
  expect(across(0) - 0.5).toBeCloseTo(RAIL);
  expect(across(LAST_X + 1) + 0.5).toBeCloseTo(TABLE_W - RAIL);
  expect(down(0) + 0.5).toBeCloseTo(TABLE_H - RAIL);
  expect(down(0)).toBeGreaterThan(HEAD);
});
