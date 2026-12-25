import { expect, it } from 'vitest';
import { ANY_GAME, gameBy, POSTERS } from './games.ts';
import { keyTexts, padMenu, stepIn } from './pads.ts';
import { readRoom } from './protocol.ts';
import * as R from './room.ts';
import { floorText, shortOf } from './text.ts';

const pads = R.enter(R.enter(R.emptyRoom('kendo'), 0, 'Pad 1', true), 1, 'Pad 2', true);
const mixed = R.enter(R.enter(pads, 2, 'Ana'), 3, 'Ben');
const says = (r: R.Room, n: number, key: string) => padMenu(r, n).keys.find((k) => k.key === key)?.say;

it('a phone hears who has a gamepad', () => {
  expect(readRoom(JSON.parse(JSON.stringify(mixed)))).toEqual(mixed);
});

it('the host goes through the games and their settings, and round again at the ends', () => {
  const menu = padMenu(R.pick(pads, 'bowling'), 0);
  expect(menu.rows.map((r) => [r.name, r.value])).toEqual([['Play', 'Bowling'], ['Frames', '3'], ['TV sound', 'Loud']]);
  expect(stepIn(menu, 0, 'left').say).toEqual({ r: 'choose', game: 'kendo' });
  expect(padMenu(R.pick(pads, 'return-machine'), 0).rows[0]!.turn(-1)).toEqual({ r: 'choose', game: POSTERS.at(-1)!.slug });
  expect(stepIn(menu, 0, 'down')).toEqual({ at: 1, say: null });
  expect(stepIn(menu, 2, 'down').at).toBe(2);
  expect(stepIn(menu, 2, 'left').say).toEqual({ r: 'option', game: ANY_GAME, id: 'sound', value: 'medium' });
  expect(stepIn(menu, 1, 'right').say).toEqual({ r: 'option', game: 'bowling', id: 'frames', value: '5' });
  // The mark was on a row that this game doesn't have.
  expect(stepIn(menu, 5, 'up').at).toBe(1);
  expect(keyTexts(menu.keys)).toEqual(['A: Start', 'Y: Hold a vote']);
  expect(padMenu(pads, 1)).toEqual({ rows: [], keys: [] });
});

it('everybody votes for themselves, and the host ends it', () => {
  const r = R.setVoting(pads, true);
  const say = stepIn(padMenu(r, 1), 0, 'right').say;
  expect(say).toEqual({ r: 'choose', game: 'return-machine' });
  expect(says(r, 0, 'a')).toBeUndefined();
  expect(says(R.choose(r, 1, 'bowling'), 0, 'a')).toEqual({ r: 'start' });
  expect(says(r, 0, 'y')).toEqual({ r: 'voting', on: false });
  expect(floorText(r)).toBe('Pick a game on your phone, or with left and right. 0 of 2 have voted.');
});

it('gets ready, pauses, and goes on', () => {
  let r = R.start(pads, 2);
  expect([says(r, 0, 'a'), says(r, 1, 'a')]).toEqual([{ r: 'ready' }, { r: 'ready' }]);
  r = R.setReady(r, 0);
  expect(says(r, 0, 'a')).toEqual({ r: 'start' });
  r = R.play(R.setReady(r, 1));
  expect(padMenu(r, 0).keys.map((k) => k.key)).toEqual(['start']);
  expect(padMenu(r, 1).keys).toEqual([]);
  r = R.pause(r, true);
  expect(keyTexts(padMenu(r, 0).keys)).toEqual(['A: Carry on', 'Y: Start over', 'X: Check the TV’s delay', 'B: Back to the lobby']);
  r = R.finish(R.pause(r, false), [1]);
  expect([says(r, 0, 'a'), says(r, 0, 'b'), says(r, 1, 'a')]).toEqual([{ r: 'start' }, { r: 'back' }, undefined]);
});

it('games with something to hide are for phones', () => {
  const holdem = gameBy('holdem');
  expect(shortOf(pads, holdem)).toBe('Needs 2 more phones');
  expect(shortOf(mixed, holdem)).toBe('');
  expect(R.start(R.pick(mixed, 'holdem'), holdem.seats).seats).toEqual([2, 3]);
  // Enough people are here, but not enough phones.
  expect(R.pick(R.leave(mixed, 3), 'cards').pick).toBe('freecell');
  // Nobody waits in line for something they can't play.
  expect(R.nextUp(R.pick(mixed, 'holdem'), 2)).toEqual([]);
});

it('a name on a gamepad isn’t somebody’s name', () => {
  expect(R.comingBack(R.setHere(pads, 1, false), 'Pad 2')).toBeNull();
});
