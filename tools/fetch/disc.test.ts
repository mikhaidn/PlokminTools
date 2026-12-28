import { describe, expect, it } from 'vitest';
import { apart, inWater, type Hole, type Tree } from './course.ts';
import { discAt, discFor, fly, offAt, REACHES, type Throw } from './disc.ts';

const TEE = { x: 0, z: 0 };
const hole = (far: number, changes: Partial<Hole> = {}): Hole => ({ name: '', par: 3, line: [TEE, { x: 0, z: far }], trees: [], ponds: [], ...changes });
const birch = (x: number, z: number): Tree => ({ kind: 'birch', x, z, r: 0.2, high: 11, crown: 4.6, wide: 2.5 });
const FLAT: Throw = { disc: 1, power: 0.5, bank: 0, fades: -1 };
const end = (t: Partial<Throw>) => fly(hole(500), TEE, 0, { ...FLAT, ...t }).path.at(-1)!;

describe('a disc', () => {
  it('goes further when it is thrown harder, and a driver furthest', () => {
    for (const [soft, medium, hard] of REACHES as [number, number, number][]) {
      expect(medium).toBeGreaterThan(soft * 1.4);
      expect(hard).toBeGreaterThan(medium * 1.4);
    }
    expect(REACHES[0]![2]).toBeGreaterThan(REACHES[1]![2]! + 20);
    expect(REACHES[1]![2]).toBeGreaterThan(REACHES[2]![2]! + 20);
  });
  it('turns towards its low side', () => {
    expect(end({ bank: -1 }).x).toBeLessThan(-3);
    expect(end({ bank: 1 }).x).toBeGreaterThan(3);
  });
  it('falls off to the side its spin says, a driver most, and a level throw still ends where it was aimed', () => {
    const bow = (t: Partial<Throw>) => fly(hole(500), TEE, 0, { ...FLAT, power: 1, ...t }).path.reduce((far, p) => (Math.abs(p.x) > Math.abs(far) ? p.x : far), 0);
    expect(bow({ disc: 0 })).toBeGreaterThan(1);
    expect(bow({ disc: 0, fades: 1 })).toBeLessThan(-1);
    expect(Math.abs(bow({ disc: 2 }))).toBeLessThan(0.5);
    for (const disc of [0, 1, 2]) for (const power of [0.1, 0.5, 1]) for (const fades of [-1, 1] as const) {
      const { x, z } = end({ disc, power, fades });
      expect(Math.abs(x) / z).toBeLessThan(0.015);
    }
  });
  it('that goes too far has still come past the basket on the line', () => {
    const f = fly(hole(34), TEE, 0, { ...FLAT, disc: 0, power: 1 });
    expect(f.far).toBeGreaterThan(60);
    expect(Math.abs(offAt(f, 34))).toBeLessThan(0.3);
  });
  it('is chosen by how far it has to go', () => {
    expect([10, 28, 60].map(discFor)).toEqual([2, 1, 0]);
  });
});

describe('the basket', () => {
  it('catches one that comes in at a good speed, and only one that gets there', () => {
    const putt = (power: number) => fly(hole(12), TEE, 0, { ...FLAT, disc: 2, power }).ends;
    expect(putt(0)).toBe('down');
    expect([0.35, 0.5, 0.7].map(putt)).toEqual(['in', 'in', 'in']);
  });
  it('spits out one that is much too hard', () => {
    const f = fly(hole(8), TEE, 0, { ...FLAT, disc: 0, power: 1 });
    expect(f.ends).toBe('down');
    expect(f.hits[0]!.what).toBe('chains');
    expect(apart(f.lie, { x: 0, z: 8 })).toBeLessThan(6);
  });
  it('is kinder with a longer reach', () => {
    const wide = (reach: number) => fly(hole(10), TEE, 0.08, { ...FLAT, disc: 2 }, reach).ends;
    expect([wide(1), wide(1.6)]).toEqual(['down', 'in']);
  });
});

describe('what is in the way', () => {
  it('a trunk stops it, and nobody stands in a tree afterwards', () => {
    const f = fly(hole(60, { trees: [birch(0, 15)] }), TEE, 0, FLAT);
    expect(f.hits.map((h) => h.what)).toContain('tree');
    expect(f.path.at(-1)!.z).toBeLessThan(15.5);
    expect(apart(f.lie, { x: 0, z: 15 })).toBeGreaterThan(1.4);
  });
  it('leaves only slow it down', () => {
    const pine: Tree = { kind: 'pine', x: 1.2, z: 15, r: 0.2, high: 10, crown: 0.7, wide: 2.1 };
    const f = fly(hole(60, { trees: [pine] }), TEE, 0, FLAT);
    expect(f.hits[0]!.what).toBe('leaves');
    expect(f.path.at(-1)!.z).toBeGreaterThan(15);
    expect(f.path.at(-1)!.z).toBeLessThan(28);
  });
  it('water swallows it, and the next throw is from the bank', () => {
    const h = hole(60, { ponds: [{ x: 0, z: 31, rx: 9, rz: 6 }] });
    const f = fly(h, TEE, 0, FLAT);
    expect(f.ends).toBe('wet');
    expect(inWater(h, f.lie)).toBe(false);
    expect(f.lie.z).toBeLessThan(25);
    expect(f.hits.at(-1)!.what).toBe('splash');
  });
  it('the wood gives back what is lost in it', () => {
    const f = fly(hole(100), TEE, 1.2, { ...FLAT, disc: 0, power: 0.9 });
    expect(Math.abs(f.lie.x)).toBeLessThan(24.1);
  });
});

it('can be asked where it is at any time', () => {
  const f = fly(hole(60), TEE, 0, FLAT);
  expect(discAt(f, 0)).toMatchObject({ x: 0, z: 0 });
  expect(discAt(f, 99)).toMatchObject({ z: f.path.at(-1)!.z });
  expect(discAt(f, 1).z).toBeGreaterThan(discAt(f, 0.9).z);
});
