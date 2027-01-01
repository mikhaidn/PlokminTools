/** The rules of chess. Pure: a position never changes, and a move gives a new one. */
export type Side = 'w' | 'b';
export type Kind = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
/** As in FEN: capitals are White's. */
export type Piece = Kind | Uppercase<Kind>;
/** From 0 (a8) along the rows to 63 (h1), the order that FEN has them in. */
export type Square = number;

export interface Position {
  /** 64 letters, with a dot for an empty square. */
  board: string;
  turn: Side;
  /** Who can still castle where: some of "KQkq". */
  castling: string;
  /** The square that a pawn has just jumped over. */
  passed: Square | null;
  /** Half moves since a pawn moved or something was taken. */
  quiet: number;
}

export type Promotion = Exclude<Kind, 'p' | 'k'>;
export const PROMOTIONS: readonly Promotion[] = ['q', 'r', 'b', 'n'];
export interface Move {
  from: Square;
  to: Square;
  /** What a pawn becomes on the last row. */
  into?: Promotion;
}

export const START: Position = { board: 'rnbqkbnrpppppppp................................PPPPPPPPRNBQKBNR', turn: 'w', castling: 'KQkq', passed: null, quiet: 0 };

export const other = (side: Side): Side => (side === 'w' ? 'b' : 'w');
export const pieceAt = (p: Pick<Position, 'board'>, at: Square): Piece | null => (p.board[at] === '.' ? null : (p.board[at] as Piece));
export const sideOf = (piece: Piece): Side => (piece === piece.toUpperCase() ? 'w' : 'b');
export const kindOf = (piece: Piece): Kind => piece.toLowerCase() as Kind;
export const columnOf = (at: Square): number => at % 8;
export const rowOf = (at: Square): number => Math.floor(at / 8);
/** "e4". */
export const nameOf = (at: Square): string => `${'abcdefgh'[columnOf(at)]!}${8 - rowOf(at)}`;
export const squareOf = (name: string): Square | null => (/^[a-h][1-8]$/.test(name) ? 'abcdefgh'.indexOf(name[0]!) + 8 * (8 - Number(name[1])) : null);

type Step = readonly [dx: number, dy: number];
const STRAIGHT: readonly Step[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAGONAL: readonly Step[] = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const ROUND = [...STRAIGHT, ...DIAGONAL];
const JUMPS: readonly Step[] = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
/** What goes as far as it likes. */
const SLIDES: Partial<Record<Kind, readonly Step[]>> = { b: DIAGONAL, r: STRAIGHT, q: ROUND };
const HOPS: Partial<Record<Kind, readonly Step[]>> = { n: JUMPS, k: ROUND };

function beside(at: Square, [dx, dy]: Step): Square | null {
  const [x, y] = [columnOf(at) + dx, rowOf(at) + dy];
  return x < 0 || x > 7 || y < 0 || y > 7 ? null : y * 8 + x;
}
/** Which way this side's pawns go. */
const ahead = (side: Side) => (side === 'w' ? -1 : 1);
const pieceOf = (side: Side, kind: Kind) => (side === 'w' ? kind.toUpperCase() : kind) as Piece;

/** Whether `by` could take something on this square. */
export function attacked(board: string, at: Square, by: Side): boolean {
  const is = (on: Square | null, kind: Kind) => on !== null && board[on] === pieceOf(by, kind);
  if ([-1, 1].some((dx) => is(beside(at, [dx, -ahead(by)]), 'p'))) return true;
  if (JUMPS.some((s) => is(beside(at, s), 'n')) || ROUND.some((s) => is(beside(at, s), 'k'))) return true;
  return ([['b', DIAGONAL], ['r', STRAIGHT]] as const).some(([kind, steps]) =>
    steps.some((s) => {
      let on = beside(at, s);
      while (on !== null && board[on] === '.') on = beside(on, s);
      return is(on, kind) || is(on, 'q');
    }),
  );
}

export const kingOf = (p: Pick<Position, 'board'>, side: Side): Square => p.board.indexOf(pieceOf(side, 'k'));
export const inCheck = (p: Position, side = p.turn): boolean => attacked(p.board, kingOf(p, side), other(side));

/** Where a piece could go if nobody minded their king. */
function reach(p: Position, from: Square): Move[] {
  const { board, turn } = p;
  const piece = pieceAt(p, from);
  if (!piece || sideOf(piece) !== turn) return [];
  const kind = kindOf(piece);
  const free = (to: Square | null): to is Square => to !== null && board[to] === '.';
  const theirs = (to: Square | null): to is Square => to !== null && board[to] !== '.' && sideOf(board[to] as Piece) !== turn;
  const to: Square[] = [];

  if (kind === 'p') {
    const dy = ahead(turn);
    const one = beside(from, [0, dy]);
    if (free(one)) {
      to.push(one);
      const two = beside(one, [0, dy]);
      if (rowOf(from) === (turn === 'w' ? 6 : 1) && free(two)) to.push(two);
    }
    for (const dx of [-1, 1]) {
      const side = beside(from, [dx, dy]);
      if (theirs(side) || (side !== null && side === p.passed)) to.push(side);
    }
    return to.flatMap((t): Move[] => (rowOf(t) % 7 === 0 ? PROMOTIONS.map((into) => ({ from, to: t, into })) : [{ from, to: t }]));
  }
  for (const s of HOPS[kind] ?? []) {
    const t = beside(from, s);
    if (free(t) || theirs(t)) to.push(t);
  }
  for (const s of SLIDES[kind] ?? []) {
    let t = beside(from, s);
    for (; free(t); t = beside(t, s)) to.push(t);
    if (theirs(t)) to.push(t);
  }
  if (kind === 'k') {
    const safe = (at: Square) => !attacked(board, at, other(turn));
    const castle = (letter: Kind, between: readonly number[], over: number) =>
      p.castling.includes(pieceOf(turn, letter)) && between.every((d) => board[from + d] === '.') && safe(from) && safe(from + over) && to.push(from + 2 * over);
    castle('k', [1, 2], 1);
    castle('q', [-1, -2, -3], -1);
  }
  return to.map((t) => ({ from, to: t }));
}

/** The squares whose pieces a castle needs never to have moved, and what is lost with each. */
const CORNERS: Readonly<Record<Square, string>> = { 0: 'q', 4: 'kq', 7: 'k', 56: 'Q', 60: 'KQ', 63: 'K' };

/** Makes a move without asking whether it is allowed. */
function make(p: Position, { from, to, into }: Move): Position {
  const board = [...p.board];
  const piece = board[from] as Piece;
  const kind = kindOf(piece);
  const taking = board[to] !== '.';
  board[to] = into ? pieceOf(p.turn, into) : piece;
  board[from] = '.';
  // A pawn that takes one in passing takes it from beside where it ends up.
  if (kind === 'p' && to === p.passed) board[to - 8 * ahead(p.turn)] = '.';
  if (kind === 'k' && Math.abs(to - from) === 2) {
    const [corner, next] = to > from ? [from + 3, from + 1] : [from - 4, from - 1];
    board[next] = board[corner]!;
    board[corner] = '.';
  }
  const lost = `${CORNERS[from] ?? ''}${CORNERS[to] ?? ''}`;
  return {
    board: board.join(''),
    turn: other(p.turn),
    castling: [...p.castling].filter((c) => !lost.includes(c)).join(''),
    passed: kind === 'p' && Math.abs(to - from) === 16 ? (from + to) / 2 : null,
    quiet: kind === 'p' || taking ? 0 : p.quiet + 1,
  };
}

/** Every move from this square that leaves one's own king safe. */
export const movesFrom = (p: Position, from: Square): Move[] => reach(p, from).filter((m) => !inCheck(make(p, m), p.turn));
export const allMoves = (p: Position): Move[] => Array.from(p.board, (_, at) => at).flatMap((at) => movesFrom(p, at));

export const sameMove = (a: Move, b: Move): boolean => a.from === b.from && a.to === b.to && a.into === b.into;
/** The position after it, or null if the rules don't allow it. */
export const play = (p: Position, m: Move): Position | null => (movesFrom(p, m.from).some((x) => sameMove(x, m)) ? make(p, m) : null);

/** Two positions with the same key count as the same one. */
export function keyOf(p: Position): string {
  // A pawn that has jumped only matters if somebody can take it.
  const passed = p.passed !== null && allMoves(p).some((m) => m.to === p.passed && kindOf(pieceAt(p, m.from)!) === 'p') ? p.passed : '';
  return `${p.board} ${p.turn} ${p.castling} ${passed}`;
}

/** Whether what is left can't mate, however badly somebody plays. */
export function tooFew(board: string): boolean {
  const left = Array.from(board, (c, at) => ({ c: c.toLowerCase(), at })).filter(({ c }) => c !== '.' && c !== 'k');
  if (left.length <= 1) return left.every(({ c }) => c === 'n' || c === 'b');
  // Any number of bishops, as long as they all stand on one colour.
  return left.every(({ c }) => c === 'b') && new Set(left.map(({ at }) => (columnOf(at) + rowOf(at)) % 2)).size === 1;
}
/** Whether this side has only its king, so it can't win even if the other runs out of time. */
export const bare = (board: string, side: Side): boolean => Array.from(board).every((c) => c === '.' || sideOf(c as Piece) !== side || kindOf(c as Piece) === 'k');

/** A move as it is written down, such as "Nbd7", "exd6", "O-O" or "e8=Q#". */
export function written(p: Position, m: Move): string {
  const kind = kindOf(pieceAt(p, m.from)!);
  const next = make(p, m);
  const end = !inCheck(next) ? '' : allMoves(next).length ? '+' : '#';
  if (kind === 'k' && Math.abs(m.to - m.from) === 2) return `${m.to > m.from ? 'O-O' : 'O-O-O'}${end}`;
  const takes = p.board[m.to] !== '.' || (kind === 'p' && m.to === p.passed);
  const from = nameOf(m.from);
  if (kind === 'p') return `${takes ? `${from[0]}x` : ''}${nameOf(m.to)}${m.into ? `=${m.into.toUpperCase()}` : ''}${end}`;
  // Others of its kind that could have gone there as well.
  const rivals = allMoves(p).filter((o) => o.to === m.to && o.from !== m.from && p.board[o.from] === p.board[m.from]);
  const which = !rivals.length ? '' : rivals.every((o) => columnOf(o.from) !== columnOf(m.from)) ? from[0]! : rivals.every((o) => rowOf(o.from) !== rowOf(m.from)) ? from[1]! : from;
  return `${kind.toUpperCase()}${which}${takes ? 'x' : ''}${nameOf(m.to)}${end}`;
}

/** A move that somebody typed: "e2e4", "a7a8n", or the way it is written down, with or without the signs at its end. Without a word about it, a pawn becomes a queen. */
export function readMove(p: Position, said: string): Move | null {
  const plain = (s: string) => s.replace(/[+#=x\s]/g, '').replaceAll('0', 'O');
  const all = allMoves(p);
  const text = plain(said);
  const squares = (m: Move) => `${nameOf(m.from)}${nameOf(m.to)}`;
  return all.find((m) => `${squares(m)}${m.into ?? ''}` === text.toLowerCase()) ?? all.find((m) => squares(m) === text.toLowerCase()) ?? all.find((m) => plain(written(p, m)) === text) ?? null;
}

const PIECES_EACH = 'qrrbbnnpppppppp';
/** What this side has lost, the most valuable first. A pawn that became something else counts as lost. */
export function lostBy(board: string, side: Side): Kind[] {
  const left = Array.from(board).filter((c) => c !== '.' && sideOf(c as Piece) === side).map((c) => c.toLowerCase());
  return Array.from(PIECES_EACH).filter((c) => {
    const at = left.indexOf(c);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  }) as Kind[];
}

/** From the usual short notation, for tests and for looking at a position. */
export function fromFen(fen: string): Position {
  const [rows = '', turn, castling = '-', passed = '-', quiet = '0'] = fen.split(' ');
  return { board: rows.replaceAll('/', '').replace(/\d/g, (n) => '.'.repeat(Number(n))), turn: turn === 'b' ? 'b' : 'w', castling: castling === '-' ? '' : castling, passed: squareOf(passed), quiet: Number(quiet) };
}
