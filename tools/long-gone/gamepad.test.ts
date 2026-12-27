import { expect, it } from 'vitest';
import { Script } from '../../src/motion/pad-hand.ts';
import { batPad } from './gamepad.ts';

it('swings with A, harder with B, and upwards with the stick', () => {
  const s = Script.of(batPad).press('a');
  expect(s.last).toMatchObject({ t: 'swing', power: 0.55 });
  s.hold({ left: [0, 1] }).hold({ left: [0, 1], keys: ['b'] });
  expect(s.last).toMatchObject({ t: 'swing', power: 0.9 });
  expect(s.last?.t === 'swing' && s.last.lift).toBeGreaterThan(0.9);
});

it('swings once for a flick of the right stick', () => {
  const s = Script.of(batPad).hold({}, 100).hold({ right: [-1, 0] }, 200).hold({}, 100);
  expect(s.moves).toEqual(['swing']);
});
