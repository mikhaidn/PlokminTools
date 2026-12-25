import { describe, expect, it } from 'vitest';
import { MOST_GAME_DATA } from '../../src/motion/protocol.ts';
import { change, changes, COLOURS, decode, encode, hasRoom, isBlank, PAPER, readChange, simplify, type Ink, type Stroke } from './ink.ts';

const stroke = (points = 2, c = 0): Stroke => ({ c, w: 1, p: encode(Array.from({ length: points }, (_, i) => ({ x: i * 7, y: (i * i) % PAPER }))) });

describe('strokes', () => {
  it('come back as they were drawn, kept on the paper', () => {
    expect(decode(encode([{ x: 0, y: 1023 }, { x: 31.6, y: 500 }, { x: -20, y: 4000 }]))).toEqual([{ x: 0, y: 1023 }, { x: 32, y: 500 }, { x: 0, y: 1023 }]);
  });

  it('lose the points that say nothing', () => {
    const line = Array.from({ length: 100 }, (_, i) => ({ x: i * 5, y: i * 3 }));
    expect(simplify(line)).toEqual([line[0], line[99]]);
    const corner = [...line, ...line.map(({ x }) => ({ x, y: 600 }))];
    expect(simplify(corner)).toHaveLength(4);
    expect(simplify([{ x: 4, y: 4 }])).toEqual([{ x: 4, y: 4 }]);
    // A circle stays round.
    const circle = Array.from({ length: 200 }, (_, i) => ({ x: 500 + 300 * Math.cos((i / 199) * 2 * Math.PI), y: 500 + 300 * Math.sin((i / 199) * 2 * Math.PI) }));
    const kept = simplify(circle).length;
    expect(kept).toBeGreaterThan(20);
    expect(kept).toBeLessThan(60);
  });
});

describe('sending a drawing as it grows', () => {
  const apply = (ink: Ink, to: Ink) => changes(ink, to).reduce(change, ink);
  it('adds, undoes, clears and starts over', () => {
    const [a, b, c] = [stroke(), stroke(3), stroke(4)];
    for (const [from, to] of [[[], [a]], [[a], [a, b, c]], [[a, b, c], [a, b]], [[a, b], []], [[a, b], [a, c]]] as Ink[][]) expect(apply(from!, to!)).toEqual(to);
    expect(changes([a, b], [a, b])).toEqual([]);
    expect(changes([a], [a, b])).toEqual([{ from: 1, strokes: [b] }]);
  });

  it('splits a big drawing into messages that fit', () => {
    const big = Array.from({ length: 300 }, (_, i) => stroke(38, i % 10));
    const parts = changes([], big);
    expect(parts.length).toBeGreaterThan(2);
    for (const p of parts) expect(JSON.stringify({ t: 'game', data: { k: 'ink', turn: 100, which: 'given', ...p } }).length).toBeLessThan(MOST_GAME_DATA);
    expect(parts.reduce(change, [] as Ink)).toEqual(big);
    expect(hasRoom(big)).toBe(true);
    expect(hasRoom([...big, ...big])).toBe(false);
    // A missing piece is noticed, not drawn in the wrong place.
    expect(change([], parts[1]!)).toEqual([]);
  });

  it('takes nothing on trust', () => {
    expect(readChange({ from: 0, strokes: [stroke()] })).toEqual({ from: 0, strokes: [stroke()] });
    for (const bad of [{ c: 10 }, { c: -1 }, { w: 3 }, { p: '' }, { p: '123' }, { p: 'zzzz' }, { p: 5 }]) expect(readChange({ from: 0, strokes: [{ ...stroke(), ...bad }] })).toBeNull();
    for (const bad of [{ from: -1, strokes: [] }, { from: 0 }, { from: 0, strokes: [null] }]) expect(readChange(bad)).toBeNull();
  });
});

it('a page that was only rubbed out is blank', () => {
  expect(isBlank([])).toBe(true);
  expect(isBlank([stroke(2, COLOURS.length - 1)])).toBe(true);
  expect(isBlank([stroke()])).toBe(false);
});
