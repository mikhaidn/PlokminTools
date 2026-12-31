import { describe, expect, it } from 'vitest';
import { REACH } from './swing.ts';
import { aimOf, heldAs } from './tilt.ts';

describe('tilting', () => {
  // Upright, leaning back a bit, and flat like a tray.
  for (const beta of [80, 45, 5]) {
    const level = heldAs(30, beta, 0, 0);
    it(`rolls to where the phone leans, held at ${beta}°`, () => {
      expect(aimOf(level, level, 1)).toEqual({ x: 0, y: -0 });
      expect(aimOf(level, heldAs(30, beta - 10, 0, 0), 1).y).toBeCloseTo(REACH / 2);
      expect(aimOf(level, heldAs(30, beta + 10, 0, 0), 1).y).toBeCloseTo(-REACH / 2);
      // Further than the arm goes is as far as the arm goes.
      expect(aimOf(level, heldAs(30, beta - 60, 0, 0), 1).y).toBeCloseTo(REACH);
    });
  }

  it('goes right when the right edge goes down, whether it lies flat or stands up', () => {
    expect(aimOf(heldAs(0, 0, 0, 0), heldAs(0, 0, 10, 0), 1).x).toBeCloseTo(REACH / 2);
    // Standing up, that is turning it like a steering wheel.
    expect(aimOf(heldAs(0, 90, 0, 0), heldAs(0, 80, 90, 0), 1).x).toBeCloseTo(REACH / 2);
  });

  it('doesn’t care where north is', () => {
    expect(aimOf(heldAs(10, 40, 3, 0), heldAs(250, 40, 3, 0), 1).x).toBeCloseTo(0);
  });

  it('goes along when the phone is on its side', () => {
    // Its top to the left: the right edge of the picture is the bottom of the phone, and its top the phone's right edge.
    const level = heldAs(0, 0, 0, 90);
    expect(aimOf(level, heldAs(0, 10, 0, 90), 1).x).toBeCloseTo(REACH / 2);
    expect(aimOf(level, heldAs(0, 0, 10, 90), 1).y).toBeCloseTo(REACH / 2);
    expect(aimOf(heldAs(0, 0, 0, 270), heldAs(0, -10, 0, 270), 1).x).toBeCloseTo(REACH / 2);
  });
});
