import { expect, it } from 'vitest';
import { readToPhone, readToScreen } from '../../src/motion/protocol.ts';
import { MOST_SEATS } from '../../src/motion/seats.ts';
import { readFromLobby, readToLobby } from './protocol.ts';
import { emptyRoom, enter, start } from './room.ts';

const wire = (msg: unknown) => JSON.stringify(msg);

it('brings a full room to a phone in one piece', () => {
  let room = emptyRoom('return-machine');
  for (let n = 0; n < MOST_SEATS; n++) room = enter(room, n, 'W'.repeat(12));
  room = start(room, MOST_SEATS);
  expect(readFromLobby(wire({ r: 'room', me: 7, room }))).toEqual({ r: 'room', me: 7, room });
  expect(readFromLobby(wire({ r: 'room', me: 8, room }))).toBeNull();
  expect(readFromLobby(wire({ r: 'room', me: 0, room: { ...room, line: [99] } }))).toBeNull();
  expect(readFromLobby(wire({ r: 'room', me: 0, room: { ...room, people: [null] } }))).toBeNull();
});

it('takes only what a phone may say', () => {
  expect(readToLobby(wire({ r: 'enter', id: 'abcdefgh', name: '  Ana\n' }))).toEqual({ r: 'enter', id: 'abcdefgh', name: 'Ana' });
  for (const bad of [{ r: 'enter', id: 'abcdefgh', name: ' ' }, { r: 'enter', id: '<b>', name: 'Ana' }, { r: 'choose', game: '../x' }, { r: 'remove', n: 9 }, { r: 'voting' }, { r: 'nope' }, null]) {
    expect(readToLobby(wire(bad))).toBeNull();
  }
});

it('never mistakes its own messages for a game’s, or the other way round', () => {
  expect(readToScreen(wire({ r: 'start' }))).toBeNull();
  expect(readToPhone(wire({ r: 'full' }))).toBeNull();
  expect(readToLobby(wire({ t: 'press', button: 'start' }))).toBeNull();
});
