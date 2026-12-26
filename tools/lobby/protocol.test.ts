import { expect, it } from 'vitest';
import { readToPhone, readToScreen } from '../../src/motion/protocol.ts';
import { MOST_SEATS } from '../../src/motion/seats.ts';
import { readFromLobby, readToLobby } from './protocol.ts';
import { aside, emptyRoom, enter, play, start } from './room.ts';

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

it('understands a big screen from before there was a menu', () => {
  const { paused: _p, options: _o, ...older } = enter(emptyRoom('kendo'), 0, 'Ana');
  expect(readFromLobby(wire({ r: 'room', me: 0, room: older }))).toMatchObject({ room: { paused: false, options: {} } });
  const room = { ...older, options: { bowling: { frames: '5', x: { y: 1 } }, '../x': { a: 'b' }, kendo: 3 } };
  expect(readFromLobby(wire({ r: 'room', me: 0, room }))).toMatchObject({ room: { options: { bowling: { frames: '5' }, kendo: {} } } });
});

it('knows which game goes on after this one', () => {
  const board = play(start(enter(enter(emptyRoom('lamplighters'), 0, 'Ana'), 1, 'Ben'), 8));
  const room = aside(board, 'kendo', [1, 0]);
  expect(readFromLobby(wire({ r: 'room', me: 0, room }))).toEqual({ r: 'room', me: 0, room });
  expect(readFromLobby(wire({ r: 'room', me: 0, room: { ...room, outer: { pick: '../x', seats: [0], chairs: [] } } }))).toMatchObject({ room: { outer: null } });
});

it('knows who is a computer player', () => {
  const room = start(enter(emptyRoom('lamplighters'), 0, 'Ana'), 8);
  expect(room.people.filter((p) => p.com)).toHaveLength(3);
  expect(readFromLobby(wire({ r: 'room', me: 0, room }))).toEqual({ r: 'room', me: 0, room });
});

it('takes only what a phone may say', () => {
  expect(readToLobby(wire({ r: 'enter', id: 'abcdefgh', name: '  Ana\n' }))).toEqual({ r: 'enter', id: 'abcdefgh', name: 'Ana' });
  for (const bad of [{ r: 'enter', id: 'abcdefgh', name: ' ' }, { r: 'enter', id: '<b>', name: 'Ana' }, { r: 'choose', game: '../x' }, { r: 'remove', n: 9 }, { r: 'voting' }, { r: 'nope' }, null]) {
    expect(readToLobby(wire(bad))).toBeNull();
  }
  const option = { r: 'option', game: 'bowling', id: 'frames', value: '10' };
  expect(readToLobby(wire(option))).toEqual(option);
  expect(readToLobby(wire({ ...option, value: 10 }))).toBeNull();
  expect(readToLobby(wire({ r: 'pause', on: 1 }))).toBeNull();
});

it('never mistakes its own messages for a game’s, or the other way round', () => {
  expect(readToScreen(wire({ r: 'start' }))).toBeNull();
  expect(readToPhone(wire({ r: 'full' }))).toBeNull();
  expect(readToLobby(wire({ t: 'press', button: 'start' }))).toBeNull();
});
