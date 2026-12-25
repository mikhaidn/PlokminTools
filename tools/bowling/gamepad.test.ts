import { expect, it } from 'vitest';
import { Script } from '../../src/motion/pad-hand.ts';
import { ballPad, METER_MS } from './gamepad.ts';

it('aims, winds up, and bowls when A is let go, hooked the way the stick leans', () => {
  const s = Script.of(ballPad).hold({ left: [1, 0] }, 400).press('rb').hold({ keys: ['a'] }, METER_MS / 2);
  expect(s.moves).toEqual(['step', 'grip']);
  s.hold({ left: [-1, 0] });
  const ball = s.last;
  expect(ball).toMatchObject({ t: 'act', name: 'bowl', curve: -1 });
  if (ball?.t !== 'act') throw new Error('not a move');
  expect(ball.power).toBeGreaterThan(0.95);
  expect(ball.aim).toBeCloseTo(0.3, 1);
});

it('B puts the ball back, and so does a pause', () => {
  expect(Script.of(ballPad).hold({ keys: ['a'] }, 200).hold({ keys: ['a', 'b'] }).hold({}).moves).toEqual(['grip', 'drop']);
  expect(Script.of(ballPad).hold({ keys: ['a'] }, 200).pause().hold({}).moves).toEqual(['grip', 'drop']);
});
