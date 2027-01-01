import { expect, it } from 'vitest';
import * as R from './room.ts';
import { ANY_GAME, gameBy, optionOf, posterBy } from './games.ts';
import { cardFor, factsText, floorText, menuFor, lineupText, mouseKeys, musicNow, notFoundText, SKIP, optionsNow, phoneLineup, phoneScreen, pictureOf, shortOf, soundNow, troubleText, waitingText, worldText } from './text.ts';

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
  expect(phoneScreen(r, 0)).toMatchObject({ view: 'game', start: null, back: false, menu: true });
  expect(phoneScreen(R.setReady(r, 0), 0).start?.text).toBe('Start now');
  expect(phoneScreen(r, 2)).toMatchObject({ view: 'wait', title: 'You’re up next', detail: 'Ana and Ben are playing Kendo.' });
  expect(waitingText(r)).toBe('Next up: Cleo');
  r = R.finish(R.play(r), [1]);
  expect(cardFor(r)).toEqual({ title: 'Ben wins', detail: 'Next up: Cleo and Ana' });
  expect(phoneScreen(r, 1).title).toBe('You win!');
  expect(phoneScreen(r, 0)).toMatchObject({ title: 'Ben wins', start: { text: 'Start the next game' }, back: true });
});

it('opens a game that can be watched on every phone, and plays it on two', () => {
  const four = R.enter(R.enter(R.choose(three, 0, 'chess'), 3, 'Dev'), 4, 'Pad 1', true);
  let r = R.start(four, 2);
  expect(r.seats).toEqual([0, 1]);
  // Somebody with a gamepad has the big screen to look at.
  expect(R.watchers(r).map((p) => p.name)).toEqual(['Cleo', 'Dev']);
  expect(phoneScreen(r, 2)).toMatchObject({ view: 'game', start: null, menu: false });
  // Nobody waits for them.
  expect(R.allReady(R.setReady(R.setReady(r, 0), 1))).toBe(true);
  expect(R.setReady(r, 2)).toBe(r);
  // The host can be one of them, and still has the menu.
  expect(phoneScreen(R.makeHost(r, 2), 2)).toMatchObject({ view: 'game', menu: true });
  r = R.play(r);
  expect(R.watchers(R.joinIn(R.enter(r, 5, 'Eve'), 5)).map((p) => p.name)).toContain('Eve');
  r = R.finish(r, [1]);
  expect(R.watchers(r)).toEqual([]);
  expect(phoneScreen(r, 2).title).toBe('You’re up next');
  // In other games they look at the big screen.
  expect(R.watchers(R.start(three, 2))).toEqual([]);
});

it('has nobody pick anything up for the camera', () => {
  const r = R.start(R.choose(three, 0, 'long-gone'), 2);
  expect(cardFor(r)?.title).toBe('Put your phones away');
  expect(cardFor(R.setOption(r, 'long-gone', 'by', 'phones'))?.title).toBe('Pick up your bats');
});

it('lets everybody win a game that is solved together', () => {
  const r = R.start(R.choose(three, 0, 'freecell'), 8);
  expect(cardFor(r)?.title).toBe('Pick up your cards');
  const done = R.finish(R.play(r), [0, 1, 2]);
  expect(cardFor(done)?.title).toBe('Ana, Ben and Cleo solved it');
  expect(phoneScreen(done, 1).title).toBe('You solved it!');
});

it('says how many more people a game needs', () => {
  const alone = R.setHere(R.setHere(three, 1, false), 2, false);
  const forThree = { ...gameBy('kendo'), fewest: 3 };
  expect(shortOf(alone, forThree)).toBe('Needs 2 more people');
  expect(shortOf(R.setHere(alone, 1, true), forThree)).toBe('Needs 1 more person');
  expect(shortOf(three, forThree)).toBe('');
});

it('gives the host the same menu in every game, and nobody else', () => {
  let r = R.pause(R.start(three, 2), true);
  expect(menuFor(r, 0)).toMatchObject({ close: 'Done', start: 'Start without waiting', again: null });
  expect(cardFor(r)?.detail).toBe('Ana has the menu open');
  r = R.play(r);
  expect(menuFor(r, 0)).toBeNull();
  r = R.pause(r, true);
  expect(menuFor(r, 0)).toMatchObject({ close: 'Carry on', again: { text: 'Start over', enabled: true } });
  expect(menuFor(r, 1)).toBeNull();
  expect(phoneScreen(r, 1)).toMatchObject({ menu: false, held: 'Ana has the menu open' });
  expect(cardFor(r)?.title).toBe('Paused');
  // Somebody who isn't playing can be the host too.
  expect(phoneScreen(R.makeHost(r, 2), 2)).toMatchObject({ view: 'wait', menu: true, back: false });
  // A game for two can't start over with one.
  const cards = R.pause(R.play(R.start({ ...three, pick: 'holdem' }, 8)), true);
  expect(menuFor(R.setHere(R.leave(cards, 1), 2, false), 0)?.again).toEqual({ text: 'Needs 1 more person', enabled: false });
});

it('offers the options that matter for this many players', () => {
  const ids = (r: R.Room) => optionsNow(r)?.map(({ option, value }) => [option.id, value]);
  const alone = R.enter(R.emptyRoom('kendo'), 0, 'Ana');
  expect(ids(alone)).toEqual([['mode', 'practice'], ['level', 'calm']]);
  expect(ids(R.setOption(alone, 'kendo', 'level', 'fierce'))).toEqual([['mode', 'practice'], ['level', 'fierce']]);
  expect(ids(three)).toEqual([]);
  expect(ids(R.setOption({ ...three, pick: 'bowling' }, 'bowling', 'frames', '99'))).toEqual([['frames', '3'], ['style', 'normal']]);
  expect(optionsNow(R.setVoting(three, true))).toBeNull();
});

it('has one poster for the card games, and the host says which', () => {
  const which = (r: R.Room) => optionsNow(r)?.map(({ of, option, value }) => [of, option.id, value]);
  const cards = posterBy('cards')!;
  expect(worldText(three, cards)).toBe('Hold’em, FreeCell');
  let r = R.choose(three, 0, 'cards');
  expect(worldText(r, cards)).toBe('Hold’em. Ana can press Start');
  expect(phoneScreen(r, 0).start?.text).toBe('Start Hold’em');
  expect(which(r)).toEqual([['cards', 'game', 'holdem'], ['holdem', 'stack', '500']]);
  expect(pictureOf(three, cards).art).toBe(cards.art);
  expect(pictureOf(r, cards).art).toBe(gameBy('holdem').art);
  r = R.setOption(r, 'cards', 'game', 'freecell');
  expect(phoneScreen(r, 0).start?.text).toBe('Start FreeCell');
  expect(phoneScreen(r, 1).detail).toBe('Up now: FreeCell. Watch the big screen.');
  expect(which(r)).toEqual([['cards', 'game', 'freecell']]);
  expect(pictureOf(r, cards).art).toBe(gameBy('freecell').art);
  // Once it has started, the menu is about that game only.
  expect(which(R.start(r, 8))).toEqual([]);
});

it('keeps how loud it is through every game', () => {
  let r = R.start(R.setOption(three, ANY_GAME, 'sound', 'quiet'), 2);
  expect(soundNow(r).value).toBe('quiet');
  r = R.back(R.play(R.start(r, 3)));
  expect(soundNow(R.pick(r, 'kendo')).value).toBe('quiet');
  // It isn't a setting of the game, so it doesn't wait for a new one.
  expect(optionsNow(r)!.map((o) => o.option.id)).not.toContain('sound');
  expect(soundNow(three).value).toBe('loud');
  expect(soundNow(R.setOption(three, ANY_GAME, 'sound', 'nonsense')).value).toBe('loud');
  expect(musicNow(three).value).toBe('on');
  expect(musicNow(R.setOption(r, ANY_GAME, 'music', 'off')).value).toBe('off');
  expect(optionOf(ANY_GAME, 'frames')).toBeUndefined();
});

it('counts votes for Cards together, and lets the host say which before it starts', () => {
  let r = R.setVoting(three, true);
  r = R.choose(R.choose(R.choose(r, 0, 'cards'), 1, 'cards'), 2, 'kendo');
  expect(phoneScreen(r, 1).title).toBe('You’re for Cards');
  expect(phoneScreen(r, 0).start?.text).toBe('Start Hold’em');
  expect(optionsNow(r)?.map(({ option }) => option.id)).toEqual(['game']);
  r = R.setOption(r, 'cards', 'game', 'freecell');
  expect(floorText(r)).toBe('FreeCell it is. Ana can press Start.');
  expect(R.start(r, 8)).toMatchObject({ pick: 'freecell', seats: [0, 1, 2] });
});

it('gives different advice for a wrong code and for networks that keep devices apart', () => {
  expect(troubleText('silent').detail).toContain('new code');
  expect(troubleText('blocked').detail).toContain('the code is right');
  expect(troubleText('offline').title).toContain('offline');
  expect(troubleText('unheard').title).toContain('Connected');
  // A phone that couldn't ask can't know that the letters are wrong.
  expect(notFoundText('silent', 'KXTR')).toContain('No screen answers to KXTR');
  expect(notFoundText('offline', 'KXTR')).toContain('This phone can’t reach');
});

it('says that a game is a part of another, which the host can skip or end', () => {
  const board = R.play(R.start(R.pick(three, 'lamplighters'), 8));
  expect(menuFor(R.pause(board, true), 0)).toMatchObject({ back: 'Pick another game' });
  const duel = R.play(R.aside(board, 'kendo', [1, 2]));
  expect(phoneScreen(duel, 0)).toMatchObject({ view: 'wait', title: 'Watch Ben and Cleo', detail: 'They’re playing Kendo. Then Lamplighters goes on.' });
  expect(menuFor(R.pause(duel, true), 0)).toMatchObject({ back: 'End Lamplighters', actions: [{ id: SKIP, name: 'Skip Kendo' }, { id: 'delay' }], note: '' });
  const over = R.finish(duel, [1]);
  expect(cardFor(over)).toEqual({ title: 'Cleo wins', detail: 'Back to Lamplighters' });
  expect(phoneScreen(over, 0)).toMatchObject({ view: 'wait', start: null, back: false });
});

it('says how many computer players come along', () => {
  const lamps = posterBy('lamplighters')!;
  const alone = R.pick(R.enter(R.emptyRoom('kendo'), 0, 'Ana'), 'lamplighters');
  expect(worldText(alone, lamps)).toBe('Ana can press Start. 3 computers will play too');
  expect(phoneScreen(alone, 0).start).toEqual({ text: 'Start Lamplighters', enabled: true });
  const without = R.setOption(alone, 'lamplighters', 'coms', '0');
  expect(phoneScreen(without, 0).start).toEqual({ text: 'Needs 1 more person', enabled: false });
  expect(worldText(R.pick(three, 'lamplighters'), lamps)).toBe('Ana can press Start');
});

it('gives the mouse at the big screen what the host can do, also with nobody in', () => {
  const nobody = R.pick(R.emptyRoom('kendo'), 'bowling');
  expect(mouseKeys(nobody)).toEqual({ start: { text: 'Needs 1 more person', enabled: false }, vote: null, back: false });
  expect(mouseKeys(R.pick(three, 'bowling'))).toEqual({ start: { text: 'Start Bowling', enabled: true }, vote: 'open', back: false });

  const vote = R.setVoting(three, true);
  expect(mouseKeys(vote)).toMatchObject({ start: { text: 'Waiting for votes', enabled: false }, vote: 'close' });
  expect(mouseKeys(R.choose(R.choose(vote, 1, 'kendo'), 2, 'bowling')).start).toEqual({ text: 'It’s a tie', enabled: false });

  const playing = R.play(R.start(R.pick(three, 'kendo'), 2));
  expect(mouseKeys(playing)).toEqual({ start: null, vote: null, back: false });
  expect(mouseKeys(R.finish(playing, [0]))).toEqual({ start: { text: 'Start the next game', enabled: true }, vote: null, back: true });
  expect(mouseKeys(R.finish(R.play(R.start(R.pick(three, 'bowling'), 8)), [0])).start?.text).toBe('Play again');

  // Everybody has left in the middle of a game. The big screen can still end it.
  const left = R.pause([0, 1, 2].reduce(R.leave, playing), true);
  expect(left.host).toBeNull();
  expect(menuFor(left, left.host)).toMatchObject({ title: 'Paused', back: 'Pick another game', again: { enabled: false } });
});

it('says which player is next while people line up, and who sits out after it', () => {
  expect(phoneLineup(three, 0)).toBeNull();
  const r = R.lineUp(R.openLineup(three), 1);
  expect(phoneLineup(r, 0)).toMatchObject({ title: 'Who is player 2?', press: true, done: true });
  expect(phoneLineup(r, 1)).toMatchObject({ title: 'You’re player 1', press: false, done: false });
  expect(lineupText(r, []).detail).toBe('Press the button on your phone. First is player 1. Whoever doesn’t press sits out.');
  expect(lineupText(r, ['A on a gamepad', 'F']).detail).toContain('Press the button on your phone, A on a gamepad, or F.');
  expect(phoneScreen(R.closeLineup(r), 2).title).toBe('You’re sitting out');
});

it('says how far joining got in one line, for a screenshot', () => {
  const facts = { services: 3, theirs: 1, answers: 2, opened: 1, myWays: 'local+public', theirWays: 'local' };
  expect(factsText(facts, 12, '')).toMatch(/^Services: phone 3 of 3, screen 1 of 3 · addresses local\+public \/ local · answers 2, connected 1, messages 12 · \w+$/);
  expect(factsText({ ...facts, answers: 0, theirs: null }, 0, 'TypeError: x')).toContain('no answer yet');
});
