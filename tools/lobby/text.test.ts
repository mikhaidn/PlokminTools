import { expect, it } from 'vitest';
import * as R from './room.ts';
import { gameBy } from './games.ts';
import { cardFor, floorText, phoneScreen, shortOf, waitingText } from './text.ts';

const three = ['Ana', 'Ben', 'Cleo'].reduce((r, name, n) => R.enter(r, n, name), R.emptyRoom('kendo'));

it('gives the host the buttons, and tells the others who has them', () => {
  expect(phoneScreen(three, 0)).toMatchObject({ view: 'choose', start: { text: 'Start Kendo', enabled: true }, vote: 'open' });
  expect(phoneScreen(three, 1)).toMatchObject({ view: 'wait', title: 'Ana picks the game', start: null, vote: null });
});

it('lets everyone choose during a vote', () => {
  let r = R.setVoting(three, true);
  expect(phoneScreen(r, 1)).toMatchObject({ view: 'choose', title: 'What should we play?', start: null });
  expect(phoneScreen(r, 0)).toMatchObject({ start: { text: 'Waiting for votes', enabled: false }, vote: 'close' });
  r = R.choose(R.choose(r, 1, 'bowling'), 2, 'kendo');
  expect(phoneScreen(r, 0).start).toEqual({ text: 'It’s a tie, so your vote decides', enabled: false });
  expect(floorText(r)).toBe('Pick a game on your phone. 2 of 3 have voted.');
  r = R.choose(r, 0, 'bowling');
  expect(floorText(r)).toBe('Bowling it is. Ana can press Start.');
});

it('follows a game from start to finish', () => {
  let r = R.start(three, 2);
  expect(cardFor(r)?.title).toBe('Pick up your swords');
  expect(phoneScreen(r, 0)).toMatchObject({ view: 'game', start: null, back: true });
  expect(phoneScreen(R.setReady(r, 0), 0).start?.text).toBe('Start without waiting');
  expect(phoneScreen(r, 2)).toMatchObject({ view: 'wait', title: 'You’re up next', detail: 'Ana and Ben are playing Kendo.' });
  expect(waitingText(r)).toBe('Next up: Cleo');
  r = R.finish(R.play(r), [1]);
  expect(cardFor(r)).toEqual({ title: 'Ben wins', detail: 'Next up: Cleo and Ana' });
  expect(phoneScreen(r, 1).title).toBe('You win!');
  expect(phoneScreen(r, 0)).toMatchObject({ title: 'Ben wins', start: { text: 'Start the next game' }, back: true });
});

it('says how many more people a game needs', () => {
  const alone = R.setHere(R.setHere(three, 1, false), 2, false);
  const forThree = { ...gameBy('kendo'), fewest: 3 };
  expect(shortOf(alone, forThree)).toBe('Needs 2 more people');
  expect(shortOf(R.setHere(alone, 1, true), forThree)).toBe('Needs 1 more person');
  expect(shortOf(three, forThree)).toBe('');
});
