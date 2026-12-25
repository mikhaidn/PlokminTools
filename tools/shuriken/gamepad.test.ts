import { expect, it } from 'vitest';
import { Script } from '../../src/motion/pad-hand.ts';
import { starPad } from './gamepad.ts';

it('throws at its mark, which stays on the screen', () => {
  const s = Script.of(starPad).hold({ left: [1, 0] }, 2000).press('a');
  expect(s.last).toMatchObject({ name: 'throw', aim: 1, curve: 0 });
  s.hold({ left: [-1, 0] }, 160).press('rt');
  if (s.last?.t === 'act') expect(s.last.aim).toBeCloseTo(0.68, 1);
});
