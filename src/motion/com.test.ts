import { describe, expect, it } from 'vitest';
import { comId, comSkill, isComId, Pause, pickOne, SKILLS, slip } from './com.ts';
import { padId } from './gamepad.ts';

it('is known by its id, which also says how well it plays', () => {
  for (const skill of SKILLS) expect(comSkill(comId(3, skill))).toBe(skill);
  for (const id of ['computer-3-perfect', 'computer-hard', padId(1), 'a-phone-by-itself']) expect(isComId(id)).toBe(false);
  // The lobby's own rule for ids.
  expect(comId(0, 'easy')).toMatch(/^[\w-]{8,64}$/);
});

describe('being only human', () => {
  it('misses by a little, as often to one side as to the other', () => {
    const all = Array.from({ length: 4000 }, () => slip(Math.random, 10));
    expect(Math.abs(all.reduce((a, b) => a + b) / all.length)).toBeLessThan(1);
    expect(all.filter((x) => Math.abs(x) < 10).length / all.length).toBeCloseTo(0.67, 1);
    expect(Math.max(...all.map(Math.abs))).toBeLessThanOrEqual(30);
  });
  it('takes a moment over each thing, and does it once', () => {
    const pause = new Pause();
    expect(pause.over('throw', 0, () => 500)).toBe(false);
    expect(pause.over('throw', 499, () => 0)).toBe(false);
    expect(pause.over('throw', 500, () => 0)).toBe(true);
    expect(pause.over('throw', 900, () => 0)).toBe(false);
    expect(pause.over('take', 900, () => 100)).toBe(false);
    expect(pause.over('take', 1000, () => 100)).toBe(true);
  });
  it('picks any of several, also with a roll of one', () => {
    expect(pickOne(() => 1, ['a', 'b'])).toBe('b');
    expect(pickOne(() => 0, [])).toBeUndefined();
  });
});
