import { expect, it } from 'vitest';
import { between, FEEL, glide, letterSpot, nearest, pull, START, strain, type Finger, type Glide } from './board.ts';

const COUNT = 12;
const slide = (fingers: readonly Finger[], seconds: number, from: Glide = START, grips?: readonly number[]): Glide => {
  let g = from;
  for (let i = 0; i < seconds * 60; i++) g = glide(g, fingers, COUNT, 1 / 60, FEEL, grips);
  return g;
};

it('puts the letters round the board like a clock', () => {
  expect(between(letterSpot(0, COUNT), { x: 0, y: -1 })).toBeLessThan(1e-9);
  expect(between(letterSpot(3, COUNT), { x: 1, y: 0 })).toBeLessThan(1e-9);
  for (let i = 0; i < COUNT; i++) expect(nearest(letterSpot(i, COUNT), COUNT)).toBe(i);
});

it('only rides along with a finger on the planchette, and pulls harder the further away it is', () => {
  expect(pull({ x: 0.05, y: 0 }, START.at)).toEqual({ x: 0, y: 0 });
  expect(pull(null, START.at)).toEqual({ x: 0, y: 0 });
  expect(pull({ x: 0.3, y: 0 }, START.at).x).toBeLessThan(pull({ x: 0.5, y: 0 }, START.at).x);
  expect(pull({ x: 2, y: 0 }, START.at).x).toBe(1);
});

it('goes where everybody pulls it, and rests there', () => {
  const g = slide([letterSpot(4, COUNT), letterSpot(4, COUNT), letterSpot(4, COUNT)], 4);
  expect(g.over).toBe(4);
  expect(g.rest).toBeGreaterThan(FEEL.rest);
});

it('ends up between two letters side by side when they are pulled equally, and on the one more of them want', () => {
  const [a, b] = [letterSpot(2, COUNT), letterSpot(3, COUNT)];
  expect(slide([a, b], 5).over).toBeNull();
  expect(slide([a, b, b], 5).over).toBe(3);
  expect(slide([a, b], 5, START, [1, 1.9]).over).toBe(3);
});

it('is slower for everybody once somebody lets go', () => {
  const to = letterSpot(0, COUNT);
  const all = slide([to, to, to, to], 0.5).at.y;
  const without = slide([to, to, to, null], 0.5).at.y;
  // More than the quarter they pulled.
  expect(without / all).toBeLessThan(0.7);
});

it('feels strain only when they pull against each other', () => {
  const to = { x: 1, y: 0 };
  expect(strain([to, to], START.at)).toBeCloseTo(0);
  expect(strain([to, { x: -1, y: 0 }], START.at)).toBeCloseTo(1);
  expect(strain([null, null], START.at)).toBe(0);
});
