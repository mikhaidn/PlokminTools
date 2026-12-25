import { expect, it } from 'vitest';
import { Script } from '../../src/motion/pad-hand.ts';
import { townPad } from './gamepad.ts';

it('goes through what there is to pick, and picks it', () => {
  const s = Script.of(townPad).press('right').press('left').press('a');
  expect(s.said.map((m) => m.t === 'game' && m.data)).toEqual([{ k: 'turn', by: 1 }, { k: 'turn', by: -1 }, { k: 'go' }]);
});
