import { expect, it } from 'vitest';
import { ANY_GAME, gameBy, POSTERS } from './games.ts';
import { beside } from './layout.ts';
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

it('the host goes to the poster on that side, whichever games there are', () => {
  const slugs = POSTERS.map((p) => p.slug);
  for (const { slug, games } of POSTERS)
    for (const way of ['up', 'down', 'left', 'right'] as const) {
      const to = beside(slugs, slug, way);
      // Also from a game that shares its poster.
      for (const game of games) expect(stepIn(padMenu(R.pick(pads, game.slug), 0), 0, way).say).toEqual(to === slug ? null : { r: 'choose', game: to });
    }
  expect(keyTexts(padMenu(pads, 0))).toEqual(['Stick: Pick a game', 'A: Start', 'X: Settings', 'Y: Hold a vote']);
  expect(padMenu(pads, 1)).toEqual({ rows: [], keys: [] });
});

it('the settings of a game open by themselves, and go round at the ends', () => {
  const menu = padMenu(R.pick(pads, 'bowling'), 0, true);
  expect(menu.rows.map((r) => [r.name, r.value])).toEqual([['Frames', '3'], ['Style', 'Normal'], ['TV sound', 'Loud'], ['Music', 'On']]);
  expect(stepIn(menu, 0, 'down')).toEqual({ at: 1, say: null });
  expect(stepIn(menu, 3, 'down').at).toBe(3);
  expect(stepIn(menu, 3, 'right').say).toEqual({ r: 'option', game: ANY_GAME, id: 'music', value: 'off' });
  expect(stepIn(menu, 2, 'left').say).toEqual({ r: 'option', game: ANY_GAME, id: 'sound', value: 'medium' });
  expect(stepIn(menu, 0, 'right').say).toEqual({ r: 'option', game: 'bowling', id: 'frames', value: '5' });
  // The mark was on a row that this game doesn't have.
  expect(stepIn(menu, 6, 'up').at).toBe(2);
  expect(keyTexts(menu)).toEqual(['A: Start', 'B: Done', 'Y: Recalibrate players']);
});

it('everybody votes for themselves, and the host ends it', () => {
  const r = R.setVoting(pads, true);
  const say = stepIn(padMenu(r, 1), 0, 'right').say;
  // The first press is for the first poster.
  expect(say).toEqual({ r: 'choose', game: POSTERS[0]!.slug });
  expect(stepIn(padMenu(R.choose(r, 1, POSTERS[0]!.slug), 1), 0, 'right').say).toEqual({ r: 'choose', game: POSTERS[1]!.slug });
  expect(says(r, 0, 'a')).toBeUndefined();
  expect(says(R.choose(r, 1, 'bowling'), 0, 'a')).toEqual({ r: 'start' });
  expect(says(r, 0, 'y')).toEqual({ r: 'voting', on: false });
  expect(floorText(r)).toBe('Pick a game on your phone, or with the stick. 0 of 2 have voted.');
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
  expect(keyTexts(padMenu(r, 0))).toEqual(['A: Carry on', 'Y: Start over', 'X: Check the TV’s delay', 'B: Back to the lobby']);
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

it('somebody at the keyboard reads about keys', () => {
  const keys = R.enter(R.emptyRoom('kendo'), 0, 'WASD', true, 'left');
  expect(readRoom(JSON.parse(JSON.stringify(keys)))).toEqual(keys);
  expect(keyTexts(padMenu(keys, 0), 'left')).toEqual(['WASD: Pick a game', 'F: Start', 'Space: Settings', 'T: Hold a vote']);
  const playing = R.play(R.start(keys, 2));
  expect(keyTexts(padMenu(playing, 0), 'left')).toEqual(['Esc: Menu']);
  expect(floorText(R.setVoting(keys, true))).toBe('Pick a game on your phone, or with your keys. 0 of 1 have voted.');
});

it('a gamepad presses to be the next player, and the host’s ends it', () => {
  const open = R.openLineup(mixed);
  expect(readRoom(JSON.parse(JSON.stringify(open)))).toEqual(open);
  expect([says(open, 1, 'a'), says(open, 1, 'x'), says(open, 1, 'start')]).toEqual([{ r: 'here' }, { r: 'here' }, undefined]);
  // Somebody has to have pressed.
  expect(says(open, 0, 'start')).toBeUndefined();
  const one = R.lineUp(open, 0);
  expect(says(one, 0, 'a')).toBeUndefined();
  expect(keyTexts(padMenu(one, 0))).toEqual(['Y: Done', 'B: Cancel']);
  const r = R.closeLineup(R.lineUp(open, 2));
  expect(says(r, 1, 'a')).toEqual({ r: 'here' });
  expect(says(r, 0, 'b')).toEqual({ r: 'here' });
  expect(readRoom(JSON.parse(JSON.stringify(r)))).toEqual(r);
});
