import { expect, it } from 'vitest';
import { Follower } from './follow.ts';

/** A swing of 25 degrees back and through, twice in 1.6 seconds, read every 16 ms and heard `late` ms later. */
const club = (t: number) => -0.44 * Math.sin((t / 800) * Math.PI);
function worst(late: (n: number) => number): number {
  const f = new Follower();
  const mail = Array.from({ length: 120 }, (_, n) => ({ at: n * 16, heard: n * 16 + late(n) }));
  let off = 0;
  for (let now = 200; now < 1700; now += 16) {
    for (const m of mail.filter((m) => m.heard <= now && m.heard > now - 16)) f.hear({ at: m.at, along: club(m.at), across: 0 });
    const { along } = f.draw(now, 16);
    if (now > 300) off = Math.max(off, Math.abs(along - club(now)));
  }
  return (off * 180) / Math.PI;
}

it('stays with the hand, although word of it comes late', () => {
  // The readings alone would be this far behind.
  const behind = ((club(0) - club(30)) * 180) / Math.PI;
  expect(behind).toBeGreaterThan(2.9);
  expect(worst(() => 30)).toBeLessThan(2.5);
  expect(worst((n) => 15 + (n % 4) * 12)).toBeLessThan(4);
});

it('ignores what comes out of order, and starts again after a silence', () => {
  const f = new Follower();
  expect(f.hear({ at: 100, along: 0.1, across: 0 })).toBe(true);
  expect(f.hear({ at: 84, along: 0.4, across: 0 })).toBe(false);
  expect(f.hear({ at: 9000, along: 0.3, across: 0 })).toBe(true);
  expect(f.draw(9000, 1000).along).toBeCloseTo(0.3);
});

it('comes to rest where the hand does', () => {
  const f = new Follower();
  for (let t = 0; t < 500; t += 16) f.hear({ at: t, along: 0.2, across: 0.1 });
  expect(f.draw(520, 1000)).toEqual({ along: expect.closeTo(0.2), across: expect.closeTo(0.1) });
});
