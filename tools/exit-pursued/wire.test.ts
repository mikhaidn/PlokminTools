import { expect, it } from 'vitest';
import { initialPlay } from './play.ts';
import { bit, HIGH, REST } from './rules.ts';
import { viewFor } from './text.ts';
import { readFromPhone, readToPhone } from './wire.ts';

const over = (data: unknown): unknown => JSON.parse(JSON.stringify(data));

it('what a thumb does survives the way to the screen', () => {
  const pad = { x: -1, y: 0, g: HIGH, b: bit('lunge') };
  expect(readFromPhone(over({ k: 'pad', seq: 3, at: 120.5, hand: 1, ...pad }))).toEqual({ k: 'pad', seq: 3, at: 120.5, hand: 1, pad });
  expect(readFromPhone(over({ k: 'pad', seq: 0, at: null, ...REST }))).toEqual({ k: 'pad', seq: 0, at: null, hand: 0, pad: REST });
});

it.each([null, 'pad', { k: 'pad' }, { k: 'pad', seq: 1, at: 1, ...REST, x: 7 }, { k: 'pad', seq: 1, at: 1, ...REST, g: 1.5 }, { k: 'pad', seq: 1, at: 1, ...REST, b: 999 }, { k: 'pad', seq: 1, at: 1, ...REST, hand: 9 }, { k: 'tap', at: 'now' }, { k: 'win' }])('refuses %j from a phone', (data) => {
  expect(readFromPhone(data)).toBeNull();
});

it('what a phone shows survives the way back, and nonsense doesn’t', () => {
  const view = viewFor(initialPlay(), 0, 1, ['Ana', null]);
  expect(readToPhone(over(view))).toEqual(view);
  expect(readToPhone({ ...view, set: 9 })).toBeNull();
  expect(readToPhone({ ...view, title: 'x'.repeat(200) })).toBeNull();
  expect(readToPhone({ k: 'feel', what: 'touched' })).toEqual({ k: 'feel', what: 'touched' });
  expect(readToPhone({ k: 'feel', what: 'pain' })).toBeNull();
});
