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

it('sits where the lobby says, whoever was there', () => {
  const s = new Seats<string>(4, true);
  expect(s.sit('ann', 'a', 2)).toEqual({ seat: 2, replaced: null });
  expect(s.sit('ann', 'a', 2)).toEqual({ seat: 2, replaced: null });
  s.leave('a');
  expect(s.sit('bob', 'b', 2)).toEqual({ seat: 2, replaced: null });
  expect(s.taken).toEqual([2]);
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

it('keeps a place for its own phone until it is released, where a game asks for that', () => {
  const s = new Seats<string>(2, true);
  s.sit('ann', 'a1');
  s.sit('bob', 'b1');
  s.leave('a1');
  // Ann's cards are still on her place, so nobody else gets it, and nobody is pushed out.
  expect(s.sit('cat', 'c1')).toEqual({ seat: null, replaced: null });
  expect(s.seatOf('c1')).toBeNull();
  expect(s.sit('ann', 'a2').seat).toBe(0);
  expect(s.release(1)).toBe('b1');
  expect(s.sit('cat', 'c1').seat).toBe(1);

  // After the screen reloads, whoever is back first still gets their own place.
  const reloaded = new Seats<string>(2, true, s.ids);
  expect(reloaded.taken).toEqual([]);
  expect(reloaded.sit('cat', 'c2').seat).toBe(1);
  expect(reloaded.sit('dan', 'd1').seat).toBeNull();
});
