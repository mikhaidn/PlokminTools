import { expect, it } from 'vitest';
import { Script } from '../../src/motion/pad-hand.ts';
import { METER_MS, rodPad } from './gamepad.ts';
import type { RodView } from './text.ts';

const view = (phase: RodView['phase']): RodView => ({ phase, tension: 0, run: null });

it('casts when A is let go, strikes, and winds', () => {
  const s = Script.of(rodPad).press('a');
  expect(s.moves).toEqual([]);
  s.hear(view('in')).hold({ left: [1, 0] }, 300).hold({ keys: ['a'] }, METER_MS / 2).hold({});
  expect(s.moves).toEqual(['cast']);
  if (s.last?.t === 'act') expect([s.last.power > 0.95, s.last.aim > 0.2]).toEqual([true, true]);
  s.hear(view('bite')).press('a');
  expect(s.moves.at(-1)).toBe('pull');
  s.hear(view('fight')).hold({ left: [-1, 0] });
  expect(s.last).toMatchObject({ name: 'lean', aim: -1 });
});

it('winds with the trigger, or by going round with the right stick, but not by holding that still', () => {
  const turns = (s: Script) => s.said.reduce((sum, m) => sum + (m.t === 'act' && m.name === 'reel' ? m.power : 0), 0);
  expect(turns(Script.of(rodPad).hear(view('out')).hold({ keys: ['rt'] }, 1000))).toBeCloseTo(1.6, 0);
  const round = Script.of(rodPad).hear(view('out'));
  for (let i = 0; i <= 64; i++) round.hold({ right: [Math.cos((i / 32) * 2 * Math.PI), Math.sin((i / 32) * 2 * Math.PI)] });
  expect(turns(round)).toBeGreaterThan(1.7);
  expect(turns(Script.of(rodPad).hear(view('out')).hold({ right: [1, 0] }, 1000))).toBe(0);
});
