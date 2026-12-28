import { expect, it } from 'vitest';
import { Script } from '../../src/motion/pad-hand.ts';
import { discPad, PULL_MS } from './gamepad.ts';

it('throws when A is let go, as hard as the mark says and tilted by the right stick', () => {
  const s = Script.of(discPad).hold({ left: [1, 0] }, 300).hold({ keys: ['a'] }, PULL_MS / 2).hold({ right: [-1, 0] });
  expect(s.moves).toEqual(['fling']);
  expect(s.last).toMatchObject({ t: 'act', curve: -1 });
  expect(s.last?.t === 'act' && s.last.power).toBeGreaterThan(0.9);
  expect(s.last?.t === 'act' && s.last.aim).toBeGreaterThan(0.15);
});

it('takes another disc, and B is a change of mind', () => {
  expect(Script.of(discPad).press('rb').hold({ keys: ['a'] }, 400).hold({ keys: ['a', 'b'] }).hold({}).moves).toEqual(['disc']);
});
