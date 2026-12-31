import { describe, expect, it } from 'vitest';
import { table } from './fixtures.ts';
import { chances, clear, EIGHT, EMPTY, FORMS, groupsOf, HIGH, LAST_X, release, restAt, roll, rollOut, ROWS, rowOf, slots, SPAN, spot, SPOTS, taken, TOUCHING, xOf, type Board, type Piece } from './rack.ts';

const seen = (board: Board) => SPOTS.filter((i) => board[i]).map((i) => `${xOf(i)},${rowOf(i)}:${board[i]!.c}`);
const piece = (x: number, turn: number, y: number = HIGH): Piece => ({ colours: [0, 1, 2], id: 900, x, y, turn });

describe('the crate', () => {
  it('has rows of nine and eight, and six neighbours in the middle', () => {
    expect(SPOTS.filter((i) => rowOf(i) === 0)).toHaveLength(9);
    expect(SPOTS.filter((i) => rowOf(i) === 1)).toHaveLength(8);
    expect(TOUCHING[spot(8, 4)]).toHaveLength(6);
    expect(TOUCHING[spot(0, 0)]).toHaveLength(2);
  });
});

describe('rolling', () => {
  it('leaves what is held up alone', () => {
    expect(roll(table('012340123', '34012340', '.0......'), 1)).toBeNull();
  });
  it('drops through a gap, and rolls off a single ball to the open side', () => {
    expect(seen(rollOut(table('.........', '........', '...1.....'), 1))).toEqual(['6,0:1']);
    expect(seen(rollOut(table('...0.....', '........', '...1.....'), 1))).toEqual(['6,0:0', '8,0:1']);
    expect(seen(rollOut(table('...0.....', '........', '...1.....'), -1))).toEqual(['4,0:1', '6,0:0']);
    expect(seen(rollOut(table('..00.....', '........', '...1.....'), -1))).toEqual(['4,0:0', '6,0:0', '5,1:1']);
  });
  it('rolls away from a cushion', () => {
    expect(seen(rollOut(table('0........', '........', '1........'), -1))).toEqual(['0,0:0', '2,0:1']);
  });
  it('never leaves a hole, and never loses a ball, whatever comes down', () => {
    let seed = 7;
    const random = (n: number) => (seed = (Math.imul(seed, 1_103_515_245) + 12_345) & 0x7fffffff) % n;
    let board: Board = EMPTY;
    for (let n = 1; n <= 24; n++) {
      const [x, turn] = [1 + random(LAST_X), random(6)];
      board = rollOut(release(board, { colours: [0, 1, 2], id: n * 3, x, turn, y: restAt(board, x, turn) }), random(2) ? 1 : -1);
      expect(board.filter(Boolean)).toHaveLength(n * 3);
      for (const i of SPOTS) {
        const [bx, r] = [xOf(i), rowOf(i)];
        if (!board[i] || !r) continue;
        if (bx > 0) expect(board[spot(bx - 1, r - 1)]).toBeTruthy();
        if (bx < SPAN - 1) expect(board[spot(bx + 1, r - 1)]).toBeTruthy();
      }
    }
  });
});

describe('three in hand', () => {
  /** Where they end up on a bare cushion, one after the other. */
  const landing = (p: Piece) => {
    const after = rollOut(release(EMPTY, { ...p, y: 0 }), 1);
    return [0, 1, 2].map((k) => after.findIndex((b) => b?.id === p.id + k)).map((i) => [xOf(i), rowOf(i)]);
  };
  it('turn clockwise by sixths, and come round again', () => {
    expect(slots(0)).toEqual([[0, 1], [1, 0], [-1, 0]]);
    expect(slots(1)).toEqual([[1, 1], [0, 0], [-1, 1]]);
    expect(slots(2)[0]).toEqual([1, 0]);
    expect(slots(6)).toEqual(slots(0));
  });
  it('lie on the cushion, between two balls, or on top of one', () => {
    expect(restAt(EMPTY, 5, 0)).toBe(0);
    const two = table('...00....');
    expect(restAt(two, 7, 1)).toBe(1);
    expect(restAt(two, 8, 1)).toBeCloseTo(1.155, 2);
    expect(restAt(two, 1, 0)).toBe(0);
  });
  it('stay together where they fit, and roll apart where they don’t', () => {
    expect(landing(piece(3, 0))).toEqual([[3, 1], [4, 0], [2, 0]]);
    // Point down on a bare cushion: the point lands, and the other two roll off it.
    expect(landing(piece(4, 1))).toEqual([[6, 0], [4, 0], [2, 0]]);
  });
  it('are always let go inside the table and clear of what is there', () => {
    const board = rollOut(table('012340123', '34012340', '.0123...'), 1);
    const before = board.filter(Boolean).length;
    for (let x = 1; x <= LAST_X; x++)
      for (let turn = 0; turn < 6; turn++) {
        const after = release(board, piece(x, turn, restAt(board, x, turn)));
        expect(after.filter(Boolean)).toHaveLength(before + 3);
        expect(SPOTS.filter((i) => after[i])).toHaveLength(before + 3);
        expect(Math.max(...SPOTS.filter((i) => after[i]).map(rowOf))).toBeLessThan(ROWS);
      }
  });
});

describe('six of a colour', () => {
  const only = (board: Board) => groupsOf(board).map((g) => [g.c, g.spots.length, g.shape]);
  it('needs six that touch', () => {
    expect(only(table('00000....'))).toEqual([]);
    expect(only(table('000100...', '00......'))).toEqual([]);
    expect(only(table('0000.....', '00......'))).toEqual([[0, 6, null]]);
  });
  it('knows a line, in all three directions', () => {
    expect(only(table('.222222..'))).toEqual([[2, 6, 'line']]);
    expect(only(table('2........', '2.......', '.2.......', '.2......', '..2......', '..2.....'))).toEqual([[2, 6, 'line']]);
    expect(only(table('.....2...', '....2...', '....2....', '...2....', '...2.....', '..2.....'))).toEqual([[2, 6, 'line']]);
  });
  it('knows a triangle, either way up', () => {
    expect(only(table('.111.....', '.11.....', '..1......'))).toEqual([[1, 6, 'triangle']]);
    expect(only(table('888188888', '88118888', '881118888'))).toEqual([[1, 6, 'triangle']]);
  });
  it('knows a hexagon around anything, and prefers it', () => {
    expect(only(table('888448888', '88484888', '...44....'))).toEqual([[4, 6, 'hexagon']]);
    expect(only(table('888448888', '88444888', '...44....'))).toEqual([[4, 7, 'hexagon']]);
  });
  it('a bigger group still counts as its shape', () => {
    expect(only(table('3333333..', '3.......'))).toEqual([[3, 8, 'line']]);
  });
  it('takes the eight-balls beside it along, and no others', () => {
    const board = table('8000000.8', '88......');
    expect(seen(clear(board, groupsOf(board)))).toEqual([`16,0:${EIGHT}`]);
  });
  it('takes every other ball of its colour along, wherever it lies, but not the eight-balls beside those', () => {
    const board = table('000000128', '1...2.80', '0');
    expect(taken(board, groupsOf(board))).toHaveLength(8);
    expect(seen(clear(board, groupsOf(board)))).toEqual(['12,0:1', '14,0:2', `16,0:${EIGHT}`, '1,1:1', '9,1:2', `13,1:${EIGHT}`]);
  });
  it('every shape is six different places that hang together', () => {
    for (const { spots } of FORMS) {
      expect(new Set(spots).size).toBe(6);
      const reached = [spots[0]!];
      for (const i of reached) reached.push(...TOUCHING[i]!.filter((n) => spots.includes(n) && !reached.includes(n)));
      expect(reached).toHaveLength(6);
    }
  });
});

describe('chances', () => {
  it('are where one ball finishes a shape and would stay', () => {
    expect(chances(table('.222.22..'))).toEqual([{ at: spot(8, 0), c: 2, shape: 'line' }]);
    expect(chances(table('.111.....', '.11.....'))).toEqual([{ at: spot(4, 2), c: 1, shape: 'triangle' }]);
  });
  it('aren’t in mid-air', () => {
    expect(chances(table('888188888', '8811....', '..11.....'))).toEqual([]);
  });
});
