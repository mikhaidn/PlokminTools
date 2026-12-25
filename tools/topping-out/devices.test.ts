import { describe, expect, it } from 'vitest';
import { deviceOfKey, padOfGamepad, padOfKeys, Players } from './devices.ts';
import { bit, REST } from './rules.ts';

const gamepad = (axes: number[], ...pressed: number[]) => ({ axes, buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })) });

describe('keys', () => {
  it('two people can share a keyboard', () => {
    expect(deviceOfKey('KeyD')).toBe('keys');
    expect(deviceOfKey('ArrowUp')).toBe('arrows');
    expect(deviceOfKey('Escape')).toBeNull();
    const down = new Set(['KeyD', 'KeyJ', 'ArrowLeft', 'Slash']);
    expect(padOfKeys('keys', down)).toEqual({ ...REST, x: 1, b: bit('hit') });
    expect(padOfKeys('arrows', down)).toEqual({ ...REST, x: -1, b: bit('heavy') });
  });

  it('go no further on a diagonal, and nowhere with both sides down', () => {
    const { x, y } = padOfKeys('keys', new Set(['KeyD', 'KeyW']));
    expect(Math.hypot(x, y)).toBeCloseTo(1);
    expect(padOfKeys('keys', new Set(['KeyA', 'KeyD'])).x).toBe(0);
  });
});

describe('gamepads', () => {
  it('ignore a stick that is only nearly in the middle', () => {
    expect(padOfGamepad(gamepad([0.12, -0.1, 0, 0]))).toEqual(REST);
  });

  it('up is up, and the second stick is a heavy hit that way', () => {
    expect(padOfGamepad(gamepad([0, -1, 0, 0])).y).toBe(1);
    expect(padOfGamepad(gamepad([0, 0, -1, 0]))).toEqual({ ...REST, cx: -1, b: bit('heavy') });
  });

  it('take the cross as a stick', () => {
    expect(padOfGamepad(gamepad([0, 0, 0, 0], 0, 14))).toEqual({ ...REST, x: -1, b: bit('hit') });
  });
});

describe('places', () => {
  it('go to whoever comes first', () => {
    const p = new Players();
    expect([p.join('phone-0'), p.join('keys'), p.join('phone-0'), p.join('arrows')]).toEqual([0, 1, 0, null]);
  });

  it('a phone takes the place of a keyboard somebody leant on, but not of another phone', () => {
    const p = new Players();
    p.join('keys');
    p.join('phone-0');
    expect(p.join('phone-1')).toBe(0);
    expect(p.who).toEqual(['phone-1', 'phone-0']);
    expect(p.join('phone-2')).toBeNull();
  });
});
