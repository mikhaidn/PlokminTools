import { expect, it } from 'vitest';
import { Script } from '../../src/motion/pad-hand.ts';
import { cutName, guardName } from './blade.ts';
import { swordPad } from './gamepad.ts';

it('buttons and flicks cut', () => {
  const s = Script.of(swordPad).press('a').press('x').hold({ right: [1, 0] }).hold({}).hold({ right: [0, 1] });
  // There is no cut upwards.
  expect(s.moves).toEqual([cutName('down'), cutName('left'), cutName('right')]);
});

it('the stick guards, but not during a cut, and is back after it', () => {
  const s = Script.of(swordPad).hold({ left: [0, 1] }, 100);
  expect(s.moves).toEqual([guardName('head')]);
  s.hold({ left: [0, 1], keys: ['b'] }).hold({ left: [0, 1] }, 200);
  expect(s.moves.slice(1)).toEqual([guardName(null), cutName('right')]);
  s.hold({ left: [0, 1] }, 300);
  expect(s.moves.at(-1)).toBe(guardName('head'));
  s.hold({});
  expect(s.moves.at(-1)).toBe(guardName(null));
});
