import { expect, it } from 'vitest';
import { Script } from '../../src/motion/pad-hand.ts';
import { racketPad } from './gamepad.ts';

it('every button is another shot, and the left stick curves it', () => {
  const s = Script.of(racketPad).hold({ keys: ['y'], left: [-1, 0] });
  expect(s.last).toMatchObject({ t: 'swing', lift: 0.7, curve: -1 });
  expect(s.press('x').last).toMatchObject({ lift: -0.8, curve: 0 });
});

it('a flick swings once: up for topspin, and harder when it is quicker', () => {
  const s = Script.of(racketPad).hold({ right: [0, 1] }, 200);
  expect(s.moves).toEqual(['swing']);
  expect(s.last).toMatchObject({ lift: 1, curve: 0 });
  const slow = Script.of(racketPad).hold({ right: [0, 0.6] }, 120).hold({ right: [0, 1] });
  const power = (x: Script) => (x.last?.t === 'swing' ? x.last.power : NaN);
  expect(power(slow)).toBeLessThan(power(s));
});
