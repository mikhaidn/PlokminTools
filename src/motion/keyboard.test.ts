import { expect, it } from 'vitest';
import { readPad } from './gamepad.ts';
import { halfId, halfOfId, keyHelp, keyWords, Keyboard } from './keyboard.ts';

const both = () => {
  const keyboard = new Keyboard();
  keyboard.join('left');
  keyboard.join('right');
  return keyboard;
};
const look = (keyboard: Keyboard, t: number) => keyboard.pads(t).map((raw) => readPad(raw, t));

it('is two gamepads, each with its own half', () => {
  const keyboard = both();
  for (const code of ['KeyD', 'KeyF', 'ArrowUp', 'Period']) keyboard.press(code, 0);
  const [left, right] = look(keyboard, 100);
  expect(left).toMatchObject({ way: { x: 1, y: 0 } });
  expect([...left!.down]).toEqual(['a']);
  expect(right).toMatchObject({ way: { x: 0, y: 1 } });
  expect([...right!.down]).toEqual(['b']);
  keyboard.leave('left');
  expect(keyboard.pads(200).map((g) => g.index)).toEqual([101]);
  expect(keyboard.has('KeyD')).toBe(false);
});

it('is all for one person until a second one presses a key on the right', () => {
  const keyboard = new Keyboard();
  expect(keyboard.has('KeyW') || keyboard.invites('Comma')).toBe(false);
  keyboard.join('left');
  // The arrows and the keys under the right hand are theirs too.
  expect(['KeyW', 'ArrowLeft', 'KeyJ'].every((code) => keyboard.has(code) && !keyboard.invites(code))).toBe(true);
  expect(keyboard.invites('Comma')).toBe(true);
  keyboard.join('right');
  expect(keyboard.has('KeyJ')).toBe(false);
  keyboard.press('ArrowLeft', 0);
  expect(look(keyboard, 50).map((p) => p.way.x)).toEqual([0, -1]);
  // Nobody has pressed Object's own properties.
  expect(keyboard.has('toString')).toBe(false);
});

it('has a second stick, and doesn’t miss a tap', () => {
  const keyboard = both();
  keyboard.press('KeyH', 0);
  keyboard.press('KeyW', 0);
  expect(look(keyboard, 10)[0]).toMatchObject({ left: { x: 0, y: 0 }, right: { x: 0, y: 1 } });
  keyboard.clear();
  keyboard.press('KeyF', 100);
  keyboard.release('KeyF', 101);
  expect(look(keyboard, 130)[0]!.down.has('a')).toBe(true);
  expect(look(keyboard, 150)[0]!.down.has('a')).toBe(false);
});

it('aims gently at first', () => {
  const keyboard = both();
  keyboard.gentle = true;
  keyboard.press('ArrowRight', 0);
  const at = (t: number) => look(keyboard, t)[1]!.way.x;
  expect(at(16)).toBeGreaterThan(0.2);
  expect(at(16)).toBeLessThan(0.4);
  expect(at(250)).toBeGreaterThan(at(16));
  expect(at(600)).toBe(1);
});

it('says what the keys are called', () => {
  expect(keyWords('left', 'Stick to aim, LB RB turn, hold A and let go to putt')).toBe('WASD to aim, Q E turn, hold F and let go to putt');
  expect(keyWords('right', 'Let go of A to bowl, lean the stick to hook')).toBe('Let go of Comma to bowl, hold ← or → to hook');
  expect(keyHelp('left', [['Left stick', 'aim'], ['Cross', 'slowly'], ['RT or right stick round', 'wind the reel'], ['Up or Y', 'drop']])).toEqual([['WASD', 'aim'], ['V', 'wind the reel'], ['W or T', 'drop']]);
  expect(halfOfId(halfId('right'))).toBe('right');
  expect(halfOfId('gamepad-0')).toBeNull();
  expect(halfOfId('8a7b-phone')).toBeNull();
});
