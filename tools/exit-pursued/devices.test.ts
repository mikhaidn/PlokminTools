import { expect, it } from 'vitest';
import { Script } from '../../src/motion/pad-hand.ts';
import { deviceOfKey, foilPad, padOfGamepad, padOfKeys, Players } from './devices.ts';
import { bit, HIGH, LOW, REST, WALKS } from './rules.ts';
import { readFromPhone } from './wire.ts';

it('both halves of a keyboard are a whole controller', () => {
  expect(padOfKeys('keys', new Set(['KeyD', 'KeyW', 'KeyF']))).toEqual({ x: 1, y: 1, g: null, b: bit('lunge') });
  expect(padOfKeys('arrows', new Set(['ArrowLeft', 'Slash', 'KeyF']))).toEqual({ x: -1, y: 0, g: null, b: bit('jump') });
  expect([deviceOfKey('KeyJ'), deviceOfKey('Period'), deviceOfKey('KeyQ')]).toEqual(['keys', 'arrows', null]);
});

it('a stick pushed sideways doesn’t move the blade, and the second one holds it', () => {
  const pad = (axes: number[]) => padOfGamepad({ axes, buttons: [] });
  expect(pad([1, -0.5, 0, 0])).toMatchObject({ x: 1, y: 0, g: null });
  expect(pad([0.2, -0.9, 0, 0])).toMatchObject({ x: 0, y: 1 });
  expect(pad([0, 0, 0, -1]).g).toBe(HIGH);
  expect(pad([0, 0, 0, 1]).g).toBe(LOW);
  expect(pad([0.1, 0.1, 0, 0.2])).toEqual(REST);
  expect(pad([-0.5, 0, 0, 0]).x).toBe(-WALKS);
});

it('phones go before keyboards, and nobody takes a phone’s place', () => {
  const players = new Players();
  players.join('keys');
  players.join('arrows');
  expect(players.join('pad-0')).toBeNull();
  expect(players.join('phone-0')).toBe(1);
  expect(players.join('phone-1')).toBe(0);
  expect(players.join('touch')).toBeNull();
  players.leave('phone-0');
  expect(players.count).toBe(1);
});

const pads = (s: Script) => s.said.flatMap((m) => (m.t === 'game' ? [readFromPhone(m.data)] : [])).map((m) => (m?.k === 'pad' ? m.pad : null));

it('in the lobby, a gamepad says what a phone would, and only when it changes', () => {
  const s = Script.of(foilPad).hold({ keys: ['a'], left: [1, 0] }, 100).hold({ right: [0, 1] }, 50);
  expect(pads(s)).toEqual([{ ...REST, x: 1, b: bit('lunge') }, { ...REST, g: HIGH }]);
});

it('the button that closed the menu isn’t a lunge', () => {
  const s = Script.of(foilPad).pause().hold({ keys: ['a'] }, 50);
  expect(pads(s)).toEqual([]);
  expect(pads(s.hold({}).hold({ keys: ['a'] }))).toMatchObject([{ b: bit('lunge') }]);
});
