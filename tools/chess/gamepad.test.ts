import { expect, it } from 'vitest';
import { Script } from '../../src/motion/pad-hand.ts';
import { PAD, readNudge } from './gamepad.ts';

it('goes one square for each push, and picks up with A', () => {
  const s = Script.of(PAD);
  s.hold({ left: [0, 1] }, 100).hold({}, 50).hold({ keys: ['left'] }, 100).press('a').press('b');
  const said = s.said.map((m) => (m.t === 'game' ? readNudge(m.data) : m));
  expect(said).toEqual([{ k: 'step', way: 'up' }, { k: 'step', way: 'left' }, { k: 'press' }, { k: 'back' }]);
  expect(readNudge({ k: 'step', way: 'round' })).toBeNull();
});
