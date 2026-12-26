import { describe, expect, it } from 'vitest';
import { Script } from '../../src/motion/pad-hand.ts';
import { deviceOfKey, Keys, Players, rackPad } from './devices.ts';
import type { Act } from './table.ts';
import { readFromPhone } from './wire.ts';

describe('one half of a keyboard', () => {
  it('moves once, then goes on by itself while the key is down', () => {
    const said: [Act, number][] = [];
    const keys = new Keys('keys', (act, at) => said.push([act, at]));
    keys.press('KeyD', 0);
    keys.wait(100);
    expect(said).toEqual([[{ do: 'shift', by: 1 }, 0]]);
    for (let t = 110; t <= 300; t += 10) keys.wait(t);
    expect(said.length).toBe(5);
    // The other way too, and the last one counts.
    keys.press('KeyA', 301);
    expect(said.at(-1)).toEqual([{ do: 'shift', by: -1 }, 301]);
    keys.releaseAll(302);
    const before = said.length;
    keys.wait(2000);
    expect(said).toHaveLength(before);
  });
  it('turns, hurries and drops', () => {
    const said: Act[] = [];
    const keys = new Keys('arrows', (act) => said.push(act));
    for (const code of ['ArrowUp', 'Comma', 'ArrowDown', 'Enter']) {
      keys.press(code, 0);
      keys.release(code, 5);
    }
    expect(said).toEqual([{ do: 'turn', by: 1 }, { do: 'turn', by: -1 }, { do: 'soft', on: true }, { do: 'soft', on: false }, { do: 'drop' }]);
    expect(deviceOfKey('KeyW')).toBe('keys');
    expect(deviceOfKey('KeyP')).toBeNull();
  });
});

describe('a gamepad', () => {
  const acts = (s: Script) => s.said.flatMap((m) => (m.t === 'game' ? [readFromPhone(m.data)] : [])).flatMap((m) => (m?.k === 'act' ? [m.act] : []));
  it('says what a phone would', () => {
    const s = Script.of(rackPad).hold({ keys: ['a'] }, 50).hold({}, 50).hold({ keys: ['b'] }, 50).hold({}, 50).hold({ left: [-1, 0] }, 50).hold({}, 50).hold({ left: [0, -1] }, 50).hold({}, 50).hold({ keys: ['y'] }, 50);
    expect(acts(s)).toEqual([{ do: 'turn', by: 1 }, { do: 'turn', by: -1 }, { do: 'shift', by: -1 }, { do: 'soft', on: true }, { do: 'soft', on: false }, { do: 'drop' }]);
  });
  it('drops once for every push up', () => {
    const s = Script.of(rackPad).hold({}, 50).hold({ left: [0, 1] }, 400).hold({}, 50).hold({ left: [0, 1] }, 50);
    expect(acts(s)).toEqual([{ do: 'drop' }, { do: 'drop' }]);
  });
});

describe('who is who', () => {
  it('keeps whoever plays on this very screen, who can go on with something else', () => {
    const players = new Players();
    players.join('touch');
    for (let seat = 0; seat < 7; seat++) players.join(`phone-${seat}`);
    expect(players.join('phone-7')).toBeNull();
    players.swap('touch', 'keys');
    expect(players.who[0]).toBe('keys');
  });
  it('closes the gap when somebody leaves, and gives a phone the place of a key when it is full', () => {
    const players = new Players();
    players.join('keys');
    for (let seat = 0; seat < 7; seat++) players.join(`phone-${seat}`);
    expect(players.join('arrows')).toBeNull();
    expect(players.join('phone-7')).toBe(0);
    players.leave('phone-2');
    expect(players.of('phone-3')).toBe(3);
    players.bySeat();
    expect(players.who).toEqual([0, 1, 3, 4, 5, 6, 7].map((seat) => `phone-${seat}`));
  });
});
