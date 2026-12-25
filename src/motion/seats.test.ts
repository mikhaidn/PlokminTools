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

it('seats as many as the game asks for', () => {
  const s = new Seats<string>(8);
  const seats = Array.from({ length: 8 }, (_, i) => s.sit(`phone-${i}`, `link-${i}`).seat);
  expect(seats).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
  s.leave('link-3');
  expect(s.taken).toEqual([0, 1, 2, 4, 5, 6, 7]);
  // Somebody who scans again is a new phone, and gets the place they left.
  expect(s.sit('new', 'n')).toEqual({ seat: 3, replaced: null });
  expect(s.sit('ninth', 'x')).toEqual({ seat: 7, replaced: 'link-7' });
});
