import { describe, expect, it } from 'vitest';
import { BEAT_MS, readTaps, TAPS } from './delay.ts';

const START = 5000;
/** Taps on each beat, this much late, each with its own wobble. */
const taps = (late: number, wobble: readonly number[], n = TAPS + 2) => Array.from({ length: n }, (_, i) => START + i * BEAT_MS + late + wobble[i % wobble.length]!);

describe('the delay of a screen', () => {
  it('is how late steady taps are', () => {
    expect(readTaps(taps(140, [-20, 12, 0, 25, -9]), START)).toEqual({ count: TAPS, delay: 140, uneven: false });
    expect(readTaps(taps(380, [0]), START).delay).toBe(380);
  });

  it('is nothing when somebody taps a little ahead of the ball', () => {
    expect(readTaps(taps(-30, [-10, 5, 10]), START).delay).toBe(0);
  });

  it('ignores the first taps and the odd wild one', () => {
    const t = taps(120, [0, 6, -6]);
    t[0] = START - 400;
    t[1]! += 300;
    t[5]! += 250;
    expect(readTaps(t, START).delay).toBeCloseTo(120, -1);
  });

  it('doesn’t mind a missed beat', () => {
    const t = taps(100, [0], TAPS + 4);
    t.splice(4, 2);
    expect(readTaps(t, START).delay).toBe(100);
  });

  it('waits for enough taps, and doesn’t believe uneven ones', () => {
    expect(readTaps(taps(100, [0], 6), START)).toEqual({ count: 4, delay: null, uneven: false });
    expect(readTaps(taps(100, [0, 180, -160, 90, -110]), START)).toMatchObject({ delay: null, uneven: true });
  });
});
