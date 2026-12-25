import { describe, expect, it } from 'vitest';
import { initialFight, stepFight, type Fight, type Fighter } from './fight.ts';
import { bit, REST, type Input } from './rules.ts';
import { ALL_TARGETS, clockText, howMany, spotOf, TARGETS } from './targets.ts';

const go = (s: Fight, ticks: number, ...inputs: Input[]) => {
  s = stepFight(s, inputs);
  for (let i = 1; i < ticks; i++) s = stepFight(s, []);
  return s;
};
const begin = () => go(initialFight(), 60, { k: 'start', kinds: ['rigger', 'nobody'] });
const put = (s: Fight, change: Partial<Fighter>, left = s.run!.left): Fight => ({ ...s, run: { ...s.run!, left }, fighters: [{ ...s.fighters[0], ...change }, s.fighters[1]] });

describe('target test', () => {
  it('counts down, then runs the clock, with nobody else there', () => {
    expect(go(initialFight(), 10, { k: 'start', kinds: ['rigger', 'nobody'] })).toMatchObject({ phase: 'ready', run: { ticks: 0, left: ALL_TARGETS } });
    const s = go(begin(), 200);
    expect(s.phase).toBe('play');
    expect(s.run!.ticks).toBeGreaterThan(200);
    expect(s.fighters[1].act).toBe('out');
  });

  it('breaks what a hit touches, and what a rivet flies through', () => {
    const near = go(put(begin(), { x: 42, face: 1 }), 12, { k: 'pad', player: 0, pad: { ...REST, b: bit('hit') } });
    expect(howMany(near.run!)).toBe(TARGETS.length - 1);
    const far = go(put(begin(), { x: 0, face: 1 }), 40, { k: 'pad', player: 0, pad: { ...REST, b: bit('special') } });
    expect(howMany(far.run!)).toBe(TARGETS.length - 1);
    expect(far.shots).toEqual([]);
  });

  it('is over with the last one, and keeps that time', () => {
    const s = go(put(begin(), { x: 42, face: 1 }, 1), 12, { k: 'pad', player: 0, pad: { ...REST, b: bit('hit') } });
    expect(s).toMatchObject({ phase: 'over', run: { left: 0 } });
    expect(go(s, 50).run).toEqual(s.run);
    expect(go(s, 200).phase).toBe('idle');
  });

  it('goes on after a fall, and starts over on a reset', () => {
    const s = go(put(begin(), { x: 100, y: -90, floor: null, act: 'air' }, 1), 200);
    expect(s.phase).toBe('play');
    expect(['ride', 'air', 'stand']).toContain(s.fighters[0].act);
    expect(go(s, 1, { k: 'reset' })).toMatchObject({ phase: 'ready', run: { ticks: 0, left: ALL_TARGETS } });
  });

  it('swings targets by the time of the run, and tells time', () => {
    const swinging = TARGETS.find((t) => t.sway)!;
    expect(spotOf(swinging, 0)).toEqual({ x: swinging.x, y: swinging.y });
    expect(spotOf(swinging, 60).x).toBeCloseTo(swinging.x + swinging.sway!.x);
    expect([clockText(0), clockText(1405), clockText(3725)]).toEqual(['0.00', '23.41', '1:02.08']);
  });
});
