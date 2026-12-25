import { beforeEach, expect, it } from 'vitest';
import { Script } from '../../src/motion/pad-hand.ts';
import { gridOf, homeOf, TABLE } from './cut.ts';
import { PadPointer, type Spot } from './gamepad.ts';
import { deal, drop, grab, move, type Hand, type Table } from './table.ts';

let table: Table;
let at: Spot | null = null;
let taken: Hand | null = null;
let pointer: PadPointer;
let s: Script;
const { w, h } = gridOf(24);
const lies = (piece: number) => table.groups.get(table.of[piece]!)!;
const middle = (piece: number) => ({ x: homeOf(24, piece).x + lies(piece).x + w / 2, y: homeOf(24, piece).y + lies(piece).y + h / 2 });

beforeEach(() => {
  table = deal({ picture: 'reef', size: 24, seed: 5, guide: true });
  [at, taken] = [null, null];
  pointer = new PadPointer(
    {
      table: () => table,
      grab: (piece) => {
        const next = grab(table, { hand: 0, piece });
        table = next ?? table;
        return next !== null;
      },
      move: (x, y) => (table = move(table, 0, x, y)),
      drop: () => (table = drop(table, 0).table),
      show: (to) => (at = to),
      taken: (by) => (taken = by),
    },
    () => middle(3),
  );
  s = new Script(pointer);
  s.hold({});
});

it('picks up what it is on, carries it, and puts it down with a second press', () => {
  const before = lies(3);
  s.press('a');
  expect(table.held).toEqual([{ hand: 0, piece: 3 }]);
  s.hold({ left: [0, 1] }, 200).hold({}, 400);
  expect(table.held).toHaveLength(1);
  expect(lies(3).y).toBeLessThan(before.y);
  expect(lies(3).x).toBe(before.x);
  s.press('a');
  expect(table.held).toEqual([]);
});

it('or drags, for as long as A is held', () => {
  s.hold({ keys: ['a'], left: [0, 0.8] }, 500);
  expect(table.held).toHaveLength(1);
  s.hold({});
  expect(table.held).toEqual([]);
});

it('goes slowly with the cross, and never leaves the table', () => {
  const x = at!.x;
  s.hold({ keys: ['right'] }, 160);
  expect(at!.x - x).toBeCloseTo(24, 0);
  s.hold({ left: [-1, 0] }, 3000).hold({ left: [0, -1] }, 3000);
  expect(at).toEqual({ x: 0, y: TABLE.h });
});

it('leaves alone what somebody else is holding, and goes away with the table', () => {
  table = grab(table, { hand: 4, piece: 3 })!;
  s.press('a');
  expect(taken).toBe(4);
  expect(table.held).toHaveLength(1);
  pointer.leave();
  expect(at).toBeNull();
});
