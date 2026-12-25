import { expect, it } from 'vitest';
import { Script } from '../../src/motion/pad-hand.ts';
import { METER_MS, putterPad } from './gamepad.ts';

it('putts once a turn, as hard as the putter was back', () => {
  const s = Script.of(putterPad).press('a');
  expect(s.said).toEqual([]);
  s.hear({ turn: '1-1' }).hold({ keys: ['a'] }, METER_MS / 2).hold({});
  expect(s.moves).toEqual(['putt']);
  if (s.last?.t === 'act') expect(s.last.power).toBeGreaterThan(0.95);
  s.press('a');
  expect(s.moves).toEqual(['putt']);
  s.hear({ turn: '1-2' }).press('lb').press('a');
  expect(s.moves).toEqual(['putt', 'turn', 'putt']);
});

it('B lets the putter hang again', () => {
  expect(Script.of(putterPad).hear({ turn: '1-1' }).hold({ keys: ['a'] }, 400).hold({ keys: ['a', 'b'] }).hold({}).moves).toEqual([]);
});
