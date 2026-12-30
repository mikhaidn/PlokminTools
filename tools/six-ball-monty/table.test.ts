import { describe, expect, it } from 'vitest';
import { FULL, HEAP, HEXAGON, LINE, settled, table, TRIANGLE } from './fixtures.ts';
import { COLOURS, EIGHT, EMPTY, FIRST_X, groupsOf, HIGH, LAST_X, rowOf, SPOTS, type Board } from './rack.ts';
import { act, CHAIN_BONUS, coming, dealtAt, freshTable, heightOf, MOST_AT_ONCE, POWER, stepTable, switched, type Around, type Happening, type Table } from './table.ts';

const AROUND: Around = { tick: 1000, seed: 1, speed: 0.03 };
const step = (t: Table) => stepTable(t, AROUND);
/** Goes on until `done`, and collects what happened. */
function until(t: Table, done: (t: Table) => boolean): { table: Table; happened: Happening[] } {
  const happened: Happening[] = [];
  for (let n = 0; n < 2000 && !done(t); n++) {
    const next = step(t);
    t = next.table;
    happened.push(...next.happened);
  }
  expect(done(t)).toBe(true);
  return { table: t, happened };
}
const count = (board: Board, c: number) => board.filter((b) => b?.c === c).length;
const attackOf = (t: Table) => step(t).happened.find((h) => h.kind === 'attack');

describe('the pieces', () => {
  it('hold six of every colour in ten, and are the same for everybody', () => {
    for (const from of [0, 10, 20]) {
      const balls = Array.from({ length: 10 }, (_, n) => dealtAt(9, from + n)).flat();
      for (let c = 0; c < COLOURS; c++) expect(balls.filter((b) => b === c)).toHaveLength(6);
    }
    expect(freshTable(9).piece).toEqual(freshTable(9).piece);
    expect(Array.from({ length: 10 }, (_, n) => dealtAt(9, n))).not.toEqual(Array.from({ length: 10 }, (_, n) => dealtAt(10, n)));
  });
});

describe('moving a piece', () => {
  const fresh = freshTable(1);
  it('stops at the cushions', () => {
    expect(act(fresh, { do: 'shift', by: -40 }).piece!.x).toBe(FIRST_X);
    expect(act(fresh, { do: 'shift', by: 40 }).piece!.x).toBe(LAST_X);
  });
  it('is back where it was after six turns', () => {
    let t = fresh;
    for (let n = 0; n < 6; n++) t = act(t, { do: 'turn', by: 1 });
    expect(t.piece).toMatchObject({ x: fresh.piece!.x, turn: 0 });
    expect(t.piece!.y).toBeCloseTo(fresh.piece!.y);
  });
  it('doesn’t go through a pile', () => {
    const wall = table('.2', '.3', '.4', '.1', '.2', '.3');
    const t: Table = { ...fresh, board: wall, piece: { ...fresh.piece!, x: 9, y: 0 } };
    expect(act(t, { do: 'shift', by: -9 }).piece!.x).toBeGreaterThan(4);
  });
  it('drops at once, and hurries while the thumb is down', () => {
    const dropped = act(fresh, { do: 'drop' });
    expect(dropped).toMatchObject({ phase: 'rolling', piece: null });
    expect(dropped.board.filter(Boolean)).toHaveLength(3);
    const hurried = act(fresh, { do: 'soft', on: true });
    expect(step(hurried).table.piece!.y).toBeLessThan(step(fresh).table.piece!.y);
  });
  it('lies still for a moment before it is let go, and longer if it is moved', () => {
    const down: Table = { ...fresh, piece: { ...fresh.piece!, y: 0 } };
    const ticks = (moves: boolean) => {
      let t = down;
      let n = 0;
      for (; t.phase === 'falling'; n++) t = step(moves && n % 20 === 19 ? act(t, { do: 'shift', by: n % 40 === 19 ? 1 : -1 }) : t).table;
      return n;
    };
    expect(ticks(false)).toBeGreaterThan(15);
    expect(ticks(true)).toBeGreaterThan(ticks(false));
    // Not for ever.
    expect(ticks(true)).toBeLessThan(600);
  });
});

describe('six of a colour', () => {
  it('go, and without a shape nobody else notices', () => {
    const { table: t, happened } = until(settled(HEAP), (t) => t.phase === 'falling');
    expect(t.board).toEqual(EMPTY);
    expect(t.tally).toMatchObject({ popped: 6, sent: 0 });
    expect(happened.map((h) => h.kind)).toEqual(['pop']);
  });
  it('take the rest of their colour off the table, and nothing else', () => {
    const { table: t, happened } = until(settled(table('000012012', '00..1.20')), (t) => t.phase === 'falling');
    expect(happened.map((h) => h.kind)).toEqual(['pop']);
    expect([0, 1, 2].map((c) => count(t.board, c))).toEqual([0, 3, 3]);
    expect(t.tally).toMatchObject({ popped: 8, sent: 0 });
  });
  it('send eight-balls as a triangle, a line or a hexagon', () => {
    expect(attackOf(settled(TRIANGLE))).toMatchObject({ balls: POWER.triangle, trick: false, shape: 'triangle' });
    expect(attackOf(settled(LINE))).toMatchObject({ balls: POWER.line, trick: false, shape: 'line' });
    expect(attackOf(settled(HEXAGON))).toMatchObject({ balls: POWER.hexagon, trick: true, shape: 'hexagon' });
  });
  it('send more later in a chain', () => {
    expect(attackOf(settled(TRIANGLE, { chain: 2 }))).toMatchObject({ balls: POWER.triangle + 4 });
  });
  it('go one after the other when one lets the next fall into place', () => {
    const { table: t, happened } = until(settled(table('000000111', '..111')), (t) => t.phase === 'falling');
    expect(happened.filter((h) => h.kind === 'pop').map((h) => h.chain)).toEqual([1, 2]);
    expect(happened.flatMap((h) => (h.kind === 'attack' ? [h.balls] : []))).toEqual([POWER.line, POWER.line + CHAIN_BONUS]);
    expect(t.board).toEqual(EMPTY);
  });
  it('turn back what is on its way first', () => {
    const due = [{ balls: 3, trick: false, at: 5000 }];
    const one = step(settled(TRIANGLE, { due }));
    expect(one.table.due).toEqual([]);
    expect(one.happened.find((h) => h.kind === 'attack')).toMatchObject({ balls: POWER.triangle - 3 });
    const all = step(settled(TRIANGLE, { due: [{ balls: 10, trick: false, at: 5000 }] }));
    expect(coming(all.table)).toBe(10 - POWER.triangle);
    expect(all.happened.some((h) => h.kind === 'attack')).toBe(false);
  });
});

describe('eight-balls', () => {
  const floor = table('012340123');
  it('come down once they are here, before the next piece if there is none', () => {
    const early = step(settled(floor, { due: [{ balls: 5, trick: false, at: 1001 }] }));
    expect(early.table).toMatchObject({ phase: 'falling', due: [{ balls: 5 }] });
    const { table: t, happened } = until(settled(floor, { due: [{ balls: 5, trick: false, at: 1000 }] }), (t) => t.phase === 'falling');
    expect(happened).toEqual([{ kind: 'eights', balls: 5 }]);
    expect(count(t.board, EIGHT)).toBe(5);
  });
  it('are never too many at once', () => {
    const { table: t } = until(settled(floor, { due: [{ balls: 30, trick: false, at: 0 }] }), (t) => t.phase === 'falling');
    expect(count(t.board, EIGHT)).toBe(MOST_AT_ONCE);
    expect(coming(t)).toBe(30 - MOST_AT_ONCE);
  });
  it('also come down after a pop that didn’t turn them back', () => {
    const { table: t, happened } = until(settled(HEAP, { due: [{ balls: 5, trick: false, at: 0 }] }), (t) => t.phase === 'falling');
    expect(happened.map((h) => h.kind)).toEqual(['pop', 'eights']);
    expect(coming(t)).toBe(0);
  });

  const falling = (more: Partial<Table>): Table => ({ ...freshTable(1), board: floor, ...more });
  it('lock in whoever has a piece in the air until they have settled', () => {
    const before = falling({ due: [{ balls: 5, trick: false, at: 1000 }] });
    let { table: t, happened } = step(before);
    expect(happened).toEqual([{ kind: 'eights', balls: 5 }]);
    let ticks = 0;
    for (; t.phase !== 'falling'; ticks++) {
      expect(t.piece).toEqual(before.piece);
      for (const a of [{ do: 'shift', by: 1 }, { do: 'turn', by: 1 }, { do: 'drop' }] as const) expect(act(t, a)).toBe(t);
      t = step(t).table;
    }
    expect(ticks).toBeGreaterThan(20);
    expect(t).toMatchObject({ piece: before.piece, dealt: before.dealt });
    expect(count(t.board, EIGHT)).toBe(5);
    expect(act(t, { do: 'shift', by: 1 }).piece!.x).toBe(before.piece!.x + 1);
  });
  it('lift a piece they would have buried', () => {
    const low = falling({ due: [{ balls: 12, trick: false, at: 1000 }] });
    const { table: t } = until(step({ ...low, piece: { ...low.piece!, y: 1 } }).table, (t) => t.phase === 'falling');
    expect(t.piece!.y).toBeGreaterThan(1);
    expect(act(t, { do: 'drop' }).board.filter(Boolean)).toHaveLength(9 + 12 + 3);
  });
  it('lock nobody in twice with the same piece', () => {
    const { table: t } = until(step(falling({ due: [{ balls: 30, trick: false, at: 1000 }] })).table, (t) => t.phase === 'falling');
    expect(coming(t)).toBe(30 - MOST_AT_ONCE);
    expect(step(t).table.phase).toBe('falling');
    const next = until(act(t, { do: 'drop' }), (t) => t.phase === 'falling' || t.phase === 'out');
    expect(next.happened).toContainEqual({ kind: 'eights', balls: MOST_AT_ONCE });
  });
  it('can be the end while a piece is in the air', () => {
    const almost = FULL.map((b, i) => (rowOf(i) < HIGH ? b : null));
    const { table: t } = until(step(falling({ board: almost, due: [{ balls: 12, trick: false, at: 1000 }] })).table, (t) => t.phase === 'out');
    expect(t.piece).toBeNull();
  });
});

describe('the switch', () => {
  const full = table('012340123', '34081234', '123401234');
  it('moves the coloured balls around, leaves the eights, and gives nobody six', () => {
    const { table: t, happened } = step(settled(full, { due: [{ balls: 0, trick: true, at: 0 }] }));
    expect(happened).toEqual([{ kind: 'switch' }]);
    expect(t).toMatchObject({ phase: 'switching', due: [] });
    expect(t.board).not.toEqual(full);
    const all = (board: Board) => SPOTS.map((i) => board[i]?.id ?? 0).sort((a, b) => a - b);
    expect(all(t.board)).toEqual(all(full));
    const eight = full.findIndex((b) => b?.c === EIGHT);
    expect(t.board[eight]).toEqual(full[eight]);
    for (let seed = 0; seed < 20; seed++) expect(groupsOf(switched(full, seed))).toEqual([]);
  });
});

it('the switch and its eight-balls lock a piece in as well', () => {
  const t = { ...freshTable(1), board: table('012340123', '34081234'), due: [{ balls: 4, trick: true, at: 1000 }] };
  const { table: after, happened } = until(step(t).table, (t) => t.phase === 'falling');
  expect(happened).toEqual([{ kind: 'eights', balls: 4 }]);
  expect(after).toMatchObject({ dealt: t.dealt, piece: t.piece, due: [] });
});

it('a ball that comes to rest over the line is the end', () => {
  const fine = FULL.map((b, i) => (rowOf(i) < HIGH ? b : null));
  expect(heightOf(fine)).toBe(HIGH);
  expect(step(settled(fine)).table.phase).toBe('falling');
  expect(step(settled(FULL))).toMatchObject({ table: { phase: 'out' }, happened: [{ kind: 'out' }] });
});
