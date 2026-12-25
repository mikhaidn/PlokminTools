import { expect, it } from 'vitest';
import { Script } from '../../src/motion/pad-hand.ts';
import { riggerPad } from './devices.ts';
import { bit } from './rules.ts';
import { readFromPhone } from './wire.ts';

const pads = (s: Script) => s.said.flatMap((m) => (m.t === 'game' ? [readFromPhone(m.data)] : [])).map((m) => (m?.k === 'pad' ? m.pad : null));

it('in the lobby, a gamepad says what a phone would, and only when it changes', () => {
  const s = Script.of(riggerPad).hold({ keys: ['a'], left: [1, 0] }, 100).hold({ right: [0, 1] }, 50);
  expect(pads(s)).toEqual([{ x: 1, y: 0, cx: 0, cy: 0, b: bit('hit') }, { x: 0, y: 0, cx: 0, cy: 1, b: bit('heavy') }]);
});

it('the button that closed the menu isn’t a hit', () => {
  const s = Script.of(riggerPad).pause().hold({ keys: ['a'] }, 50);
  expect(pads(s)).toEqual([]);
  expect(pads(s.hold({}).hold({ keys: ['a'] }))).toMatchObject([{ b: bit('hit') }]);
});
