import { expect, it } from 'vitest';
import { Seats } from './seats.ts';

it('fills player 1 then player 2, and gives a returning phone its place back', () => {
  const s = new Seats<string>();
  expect(s.sit('ann', 'a1').seat).toBe(0);
  expect(s.sit('bob', 'b1').seat).toBe(1);
  expect(s.leave('a1')).toBe(0);
  expect(s.taken).toEqual([1]);
  expect(s.sit('ann', 'a2')).toEqual({ seat: 0, replaced: null });
  // Reconnecting before the old link is noticed as dead replaces it.
  expect(s.sit('bob', 'b2')).toEqual({ seat: 1, replaced: 'b1' });
  expect(s.leave('b1')).toBeNull();
});

it('lets a new phone take over an empty place, or player 2 when full', () => {
  const s = new Seats<string>();
  s.sit('ann', 'a');
  s.leave('a');
  expect(s.sit('cat', 'c').seat).toBe(0);
  s.sit('bob', 'b');
  expect(s.sit('dan', 'd')).toEqual({ seat: 1, replaced: 'b' });
});
