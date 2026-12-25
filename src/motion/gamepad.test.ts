import { describe, expect, it } from 'vitest';
import { Flick, isPadId, momentOf, padId, padNumber, readPad, Steps, Windup } from './gamepad.ts';
import { rawPad, type Held } from './pad-hand.ts';
import { nearest } from './pad-focus.ts';

const at = (t: number, how: Held = {}) => readPad(rawPad(how), t);

describe('reading a gamepad', () => {
  it('ignores a stick that nearly rests, and reaches the end before the stick does', () => {
    expect(at(0, { left: [0.1, -0.1] }).left).toEqual({ x: 0, y: 0 });
    expect(at(0, { left: [0.96, 0] }).left.x).toBe(1);
    expect(at(0, { left: [0, 1] }).left.y).toBe(1);
  });

  it('takes the cross for the stick, and a pulled trigger for a button', () => {
    expect(at(0, { keys: ['left', 'up'], left: [1, 0] }).way).toEqual({ x: -1, y: 1 });
    const pad = rawPad();
    expect(readPad({ ...pad, buttons: pad.buttons.map((b, i) => (i === 7 ? { pressed: false, value: 0.7 } : b)) }, 0)).toMatchObject({ trigger: 0.7, down: new Set(['rt']) });
  });

  it('works with fewer buttons and sticks than expected', () => {
    expect(readPad({ index: 0, axes: [], buttons: [] }, 0)).toMatchObject({ left: { x: 0, y: 0 }, trigger: 0, down: new Set() });
  });

  it('notices what goes down and up, but not what was held before anybody looked', () => {
    const [first, second, third] = [at(0, { keys: ['a'] }), at(16, { keys: ['a', 'b'] }), at(900)];
    expect(momentOf(null, first, rawPad())).toMatchObject({ fresh: true, ms: 0 });
    expect(momentOf(null, first, rawPad()).pressed('a')).toBe(false);
    const m = momentOf(first, second, rawPad());
    expect([m.pressed('a'), m.pressed('b')]).toEqual([false, true]);
    expect(momentOf(second, third, rawPad()).released('b')).toBe(true);
    // Nothing jumps after a hiccup.
    expect(momentOf(second, third, rawPad()).ms).toBe(50);
  });

  it('knows its own by name', () => {
    expect(padNumber(padId(3))).toBe(3);
    expect(isPadId('gamepad-')).toBe(false);
    expect(isPadId('5ce7f2de-gamepad-1')).toBe(false);
  });
});

it('a flick is quick, counts once, and a slow lean isn’t one', () => {
  const flick = new Flick();
  expect(flick.feed({ x: 0, y: 0 }, 0)).toBeNull();
  expect(flick.feed({ x: 0, y: -0.5 }, 16)).toBeNull();
  expect(flick.feed({ x: 0, y: -1 }, 32)).toMatchObject({ x: 0, y: -1 });
  expect(flick.feed({ x: 0, y: -1 }, 48)).toBeNull();
  flick.feed({ x: 0, y: 0 }, 100);
  expect(flick.feed({ x: 1, y: 0 }, 600)).toBeNull();
});

it('a menu goes one step at a time, and on by itself when held', () => {
  const steps = new Steps();
  const found = Array.from({ length: 50 }, (_, i) => steps.feed(at(i * 16, { left: [0, -1] })));
  expect(found[0]).toBe('down');
  expect(found.filter(Boolean)).toHaveLength(4);
  expect(steps.feed(at(900))).toBeNull();
  expect(steps.feed(at(916, { keys: ['right'] }))).toBe('right');
});

it('a windup climbs and falls for as long as it is held', () => {
  const windup = new Windup(1000);
  expect(windup.power(500)).toBe(0);
  windup.start(100);
  expect([100, 600, 1100].map((t) => windup.power(t))).toEqual([0, 1, 0]);
});

it('the next button is the nearest that way, not one far off to the side', () => {
  const [fold, call, raise, cards, leave] = [{ x: 70, y: 734 }, { x: 195, y: 734 }, { x: 317, y: 734 }, { x: 195, y: 475 }, { x: 356, y: 35 }];
  const all = [fold, call, raise, cards, leave];
  expect(nearest(call, all, 'right')).toBe(2);
  expect(nearest(call, all, 'left')).toBe(0);
  expect(nearest(raise, all, 'right')).toBeNull();
  expect(nearest(fold, all, 'up')).toBe(3);
  expect(nearest(cards, all, 'down')).toBe(1);
});
