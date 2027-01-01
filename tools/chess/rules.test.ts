import { expect, it } from 'vitest';
import { allMoves, bare, fromFen, inCheck, keyOf, lostBy, nameOf, play, readMove, squareOf, START, tooFew, written, type Move, type Position } from './rules.ts';

/** How many ways the next moves can go. These numbers are well known, and wrong as soon as any rule is. */
const count = (p: Position, depth: number): number => (depth === 0 ? 1 : allMoves(p).reduce((sum, m) => sum + count(play(p, m)!, depth - 1), 0));

it.each([
  ['the start', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [20, 400, 8902]],
  ['castling, pins and taking in passing', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039]],
  ['a pawn that is pinned along its row', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812]],
  ['pawns that become something', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['a check that only some moves answer', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486]],
])('knows every move: %s', (_, fen, counts) => {
  counts.forEach((n, i) => expect(count(fromFen(fen), i + 1)).toBe(n));
}, 30_000);

/** Plays moves as they are written, and so checks how they are written too. */
function line(p: Position, moves: string): Position {
  for (const said of moves.split(' ')) {
    const m: Move | undefined = allMoves(p).find((x) => written(p, x) === said);
    if (!m) throw new Error(`${said} isn't among ${allMoves(p).map((x) => written(p, x)).join(' ')}`);
    p = play(p, m)!;
  }
  return p;
}

it('ends in the shortest mate there is', () => {
  const p = line(START, 'f3 e5 g4 Qh4#');
  expect(inCheck(p)).toBe(true);
  expect(allMoves(p)).toEqual([]);
});

it('castles, and never again once the king has moved', () => {
  const p = line(START, 'e4 e5 Nf3 Nc6 Bc4 Bc5 O-O Nf6');
  expect(p.board.slice(56)).toBe('RNBQ.RK.');
  expect(p.castling).toBe('kq');
  // Going back where it came from doesn't help.
  expect(line(START, 'e4 e5 Ke2 Ke7 Ke1 Ke8').castling).toBe('');
});

it('takes a pawn in passing, but only at once', () => {
  const p = line(START, 'e4 a6 e5 d5');
  expect(line(p, 'exd6').board[squareOf('d5')!]).toBe('.');
  expect(() => line(p, 'h3 h6 exd6')).toThrow('exd6');
});

it('says which of two pieces it was, and what a pawn became', () => {
  expect(line(fromFen('4k3/8/8/8/8/5N2/4K3/1N6 w - - 0 1'), 'Nbd2').turn).toBe('b');
  expect(line(fromFen('R6R/8/8/8/8/4k3/8/K7 w - - 0 1'), 'Rad8').turn).toBe('b');
  expect(line(fromFen('R7/8/8/8/4k3/8/8/R5K1 w - - 0 1'), 'R1a3').turn).toBe('b');
  expect(line(fromFen('7k/P5pp/8/8/8/8/8/K7 w - - 0 1'), 'a8=Q#').board[0]).toBe('Q');
});

it('reads moves the way people type them', () => {
  const read = (p: Position, said: string) => {
    const m = readMove(p, said);
    return m && written(p, m);
  };
  expect(['e2e4', 'E2 E4', 'e4', 'Nf3', 'e5', 'hello'].map((s) => read(START, s))).toEqual(['e4', 'e4', 'e4', 'Nf3', null, null]);
  const castle = line(START, 'e4 e5 Nf3 Nc6 Bc4 Bc5');
  expect(['O-O', '0-0', 'e1g1'].map((s) => read(castle, s))).toEqual(['O-O', 'O-O', 'O-O']);
  const pawn = fromFen('1r5k/P7/8/8/8/8/8/K7 w - - 0 1');
  expect(['a7a8', 'a8=N', 'axb8=Q+', 'a7b8r'].map((s) => read(pawn, s))).toEqual(['a8=Q', 'a8=N', 'axb8=Q+', 'axb8=R+']);
});

it('refuses what the rules don’t allow', () => {
  const move = (from: string, to: string) => play(START, { from: squareOf(from)!, to: squareOf(to)! });
  expect(move('e2', 'e5')).toBeNull();
  expect(move('e7', 'e5')).toBeNull();
  expect(move('d4', 'd5')).toBeNull();
  // A pawn has to become something.
  expect(play(fromFen('7k/P7/8/8/8/8/8/K7 w - - 0 1'), { from: 8, to: 0 })).toBeNull();
});

it('knows when nobody can mate any more', () => {
  const few = (rows: string) => tooFew(fromFen(`${rows} w - - 0 1`).board);
  expect(few('4k3/8/8/8/8/8/8/4K3')).toBe(true);
  expect(few('4k3/8/8/8/8/8/8/4KN2')).toBe(true);
  expect(few('4kb2/8/8/8/8/8/8/2B1K3')).toBe(true);
  expect(few('2b1k3/8/8/8/8/8/8/2B1K3')).toBe(false);
  expect(few('4k3/8/8/8/8/8/P7/4K3')).toBe(false);
  expect(few('4k3/8/8/8/8/8/8/3NKN2')).toBe(false);
  expect(bare(fromFen('4k3/p7/8/8/8/8/8/4K3 w - - 0 1').board, 'w')).toBe(true);
});

it('tells two positions apart by who could still castle, and by a pawn only if it can be taken', () => {
  const back = line(START, 'Nf3 Nf6 Ng1 Ng8');
  expect(keyOf(back)).toBe(keyOf(START));
  expect(keyOf(line(START, 'e4'))).toBe(keyOf({ ...line(START, 'e4'), passed: null }));
  const jump = line(START, 'e4 a6 e5 d5');
  expect(keyOf(jump)).not.toBe(keyOf({ ...jump, passed: null }));
});

it('counts what has been taken, and names squares', () => {
  expect(lostBy(line(START, 'e4 d5 exd5 Qxd5 Nc3 Qxg2').board, 'w')).toEqual(['p', 'p']);
  expect(lostBy(START.board, 'b')).toEqual([]);
  expect([0, 7, 36, 63].map(nameOf)).toEqual(['a8', 'h8', 'e4', 'h1']);
  expect(squareOf('i9')).toBeNull();
});
