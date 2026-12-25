import { describe, expect, it } from 'vitest';
import { Linger } from './linger.ts';

/** Draws two ticks at a time. The ball arrives at 100, and `known` is when a hit there is heard of. */
function film(known: number | null, delay = 0): { now: number; tick: number; fresh: boolean }[] {
  const linger = new Linger();
  linger.reset(80);
  return Array.from({ length: 120 }, (_, i) => {
    const now = 82 + i * 2;
    const hit = known !== null && now >= known ? { tick: 100, force: 0.6 } : null;
    return { now, ...linger.at({ now, due: hit ? null : 100, hit, delay }) };
  });
}

describe('the moment to draw', () => {
  it('is now until the ball arrives', () => {
    for (const f of film(110).filter((f) => f.now < 100)) expect(f.tick).toBe(f.now);
  });

  it('waits by the racket for word of the swing', () => {
    const f = film(null).find((f) => f.now === 110)!;
    expect(f.tick).toBeLessThan(104);
    // A slow screen makes that word come later, so it waits longer.
    expect(film(null, 20).find((f) => f.now === 130)!.tick).toBeLessThan(111);
  });

  it('starts again from the strings, stays there a moment, and catches up', () => {
    const frames = film(110);
    const fresh = frames.filter((f) => f.fresh);
    expect(fresh).toHaveLength(1);
    expect(fresh[0]).toMatchObject({ now: 110, tick: 100 });
    expect(frames.find((f) => f.now === 114)!.tick).toBe(100);
    const last = frames.at(-1)!;
    expect(last.now - last.tick).toBeLessThan(1);
  });

  it('holds a ball on a real racket until the racket is known that far, and works a hit out again without starting over', () => {
    const linger = new Linger();
    linger.reset(98);
    // The hit is a guess until word comes at 116, and moves by two ticks when it does.
    const frames = Array.from({ length: 20 }, (_, i) => {
      const now = 100 + i * 2;
      return { now, ...linger.at({ now, due: null, hit: { tick: now < 116 ? 100 : 102, force: 0 }, delay: 0, known: now - 16 }) };
    });
    expect(frames.filter((f) => f.fresh)).toHaveLength(1);
    expect(frames.find((f) => f.now === 114)!.tick).toBe(100);
    expect(frames.find((f) => f.now === 130)!.tick).toBeGreaterThan(108);
  });

  it('never runs backwards except to the strings', () => {
    for (const frames of [film(110), film(null), film(null, 40)]) {
      frames.slice(1).forEach((f, i) => f.fresh || expect(f.tick).toBeGreaterThanOrEqual(frames[i]!.tick));
    }
  });
});
