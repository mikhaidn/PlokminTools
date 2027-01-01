import { expect, it } from 'vitest';
import { begin, mayOffer, step, timeLeft, type Match } from './match.ts';
import { allMoves, fromFen, written, type Position } from './rules.ts';
import { clockText, nowText, pairs } from './text.ts';
import { readAsk, readView, sideIn, viewOf, type Player } from './view.ts';

const fresh = (minutes: 0 | 3 = 0, position?: Position) => begin({ w: 1, b: 0 }, minutes, position);
/** Each move a second after the one before it. */
function moves(m: Match, said: string, at = 0): Match {
  return said.split(' ').reduce((now, s, i) => {
    const move = allMoves(now.position).find((x) => written(now.position, x) === s)!;
    return step(now, { k: 'move', side: now.position.turn, move }, at + i * 1000);
  }, m);
}

it('ends with a checkmate, and nothing counts after that', () => {
  const m = moves(fresh(), 'f3 e5 g4 Qh4#');
  expect(m.end).toEqual({ why: 'mate', winner: 'b' });
  expect(m.moves).toHaveLength(4);
  expect(step(m, { k: 'resign', side: 'b' }, 0)).toBe(m);
});

it('only takes moves from whoever’s turn it is', () => {
  const m = fresh();
  expect(step(m, { k: 'move', side: 'b', move: { from: 12, to: 28 } }, 0)).toBe(m);
  expect(step(m, { k: 'move', side: 'w', move: { from: 52, to: 20 } }, 0)).toBe(m);
});

it('is a draw without a move, without pieces, or when it goes round in circles', () => {
  expect(moves(fresh(0, fromFen('7k/8/5KQ1/8/8/8/8/8 w - - 0 1')), 'Qf7').end).toEqual({ why: 'stalemate', winner: null });
  expect(moves(fresh(0, fromFen('7k/8/8/8/8/8/1p6/K7 w - - 0 1')), 'Kxb2').end?.why).toBe('few');
  const round = 'Nf3 Nf6 Ng1 Ng8';
  expect(moves(fresh(), round).end).toBeNull();
  expect(moves(fresh(), `${round} ${round}`).end?.why).toBe('repeated');
  expect(moves(fresh(0, fromFen('7k/8/8/8/8/8/R7/K7 w - - 99 80')), 'Rb2').end?.why).toBe('quiet');
});

it('runs one clock at a time, and not before White has moved', () => {
  let m = fresh(3);
  expect(timeLeft(m, 'w', 60_000)).toBe(180_000);
  m = moves(m, 'e4 e5', 60_000);
  expect(timeLeft(m, 'b', 99_000)).toBe(179_000);
  expect(timeLeft(m, 'w', 71_000)).toBe(170_000);
  // Nobody loses time while the host has the menu open.
  m = step(m, { k: 'hold' }, 71_000);
  expect(timeLeft(m, 'w', 500_000)).toBe(170_000);
  m = step(m, { k: 'go' }, 500_000);
  expect(timeLeft(m, 'w', 501_000)).toBe(169_000);
  expect(step(m, { k: 'tick' }, 600_000)).toBe(m);
  // A move that comes too late is too late.
  const late = step(m, { k: 'move', side: 'w', move: { from: 62, to: 45 } }, 670_000);
  expect(late).toMatchObject({ end: { why: 'time', winner: 'b' }, left: { w: 0 } });
});

it('gives nobody a win on time with only a king', () => {
  const m = moves(fresh(3, fromFen('k7/7p/8/8/8/8/8/K7 w - - 0 1')), 'Kb1');
  expect(step(m, { k: 'tick' }, 200_000).end).toEqual({ why: 'time', winner: null });
});

it('takes a draw that both want, and lets nobody nag', () => {
  let m = step(fresh(), { k: 'offer', side: 'b' }, 0);
  expect(m.offer).toBe('b');
  // Nobody can accept their own.
  expect(step(m, { k: 'accept', side: 'b' }, 0)).toBe(m);
  expect(step(m, { k: 'accept', side: 'w' }, 0).end).toEqual({ why: 'agreed', winner: null });
  m = step(m, { k: 'decline', side: 'w' }, 0);
  expect(m.offer).toBeNull();
  expect(mayOffer(m, 'b')).toBe(false);
  expect(mayOffer(m, 'w')).toBe(true);
  m = moves(m, 'e4 e5');
  expect(mayOffer(m, 'b')).toBe(true);
  // Playing on says no.
  expect(moves(step(m, { k: 'offer', side: 'b' }, 0), 'd4').offer).toBeNull();
  expect(moves(step(m, { k: 'offer', side: 'w' }, 0), 'd4').offer).toBe('w');
});

const players: { w: Player; b: Player } = { w: { name: 'Ben', seat: 1, here: true }, b: { name: 'Ana', seat: 0, here: true } };

it('tells phones all of it, and each knows what it is', () => {
  const m = moves(fresh(3), 'e4 e5');
  const v = viewOf(m, players, 2, 3000);
  expect(readView(JSON.parse(JSON.stringify(v)))).toEqual(v);
  expect([0, 1, 2, null].map((seat) => sideIn(v, seat))).toEqual(['b', 'w', null, null]);
  expect(nowText(v, 'w').title).toBe('Your move');
  expect(nowText(v, null).title).toBe('Ben to move');
  expect(nowText({ ...v, offer: 'b' }, 'w').detail).toBe('Ana offers a draw');
  expect(nowText({ ...v, players: { ...players, b: { ...players.b, here: false } } }, null).detail).toBe('Ana’s phone is asleep');
  const over = { ...v, end: { why: 'resigned', winner: 'b' } as const };
  expect(nowText(over, 'b')).toEqual({ title: 'You win', detail: 'Ben resigned' });
  expect(nowText(over, 'w')).toEqual({ title: 'Ana wins', detail: 'You resigned' });
});

it('takes nothing on trust', () => {
  const v = viewOf(fresh(), players, 0, 0);
  expect(readView({ ...v, position: { ...v.position, board: '.'.repeat(64) } })).toBeNull();
  expect(readView({ ...v, position: { ...v.position, turn: 'x' } })).toBeNull();
  expect(readView({ ...v, players: { w: players.w } })).toBeNull();
  expect(readView(null)).toBeNull();
  expect(readAsk({ k: 'move', after: 3, move: { from: 8, to: 0, into: 'q' } })).toEqual({ k: 'move', after: 3, move: { from: 8, to: 0, into: 'q' } });
  expect(readAsk({ k: 'move', after: 3, move: { from: 8, to: 64 } })).toBeNull();
  expect(readAsk({ k: 'win' })).toBeNull();
});

it('writes clocks and moves the way people read them', () => {
  expect([180_000, 61_000, 59_001, 9_340, 0].map(clockText)).toEqual(['3:00', '1:01', '1:00', '9.4', '0.0']);
  expect(pairs(['e4', 'e5', 'Nf3'])).toEqual([{ n: 1, w: 'e4', b: 'e5' }, { n: 2, w: 'Nf3', b: '' }]);
});
