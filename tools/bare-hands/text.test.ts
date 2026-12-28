import { describe, expect, it } from 'vitest';
import { gameBy, settingsFor } from '../lobby/games.ts';
import { aboutHere, BARE, bestKey, endingOf, menuLine, nextAfter, nextValue, optionsFor, readKept, settingsHere } from './text.ts';

const [windfall, longGone] = [gameBy('windfall'), gameBy('long-gone')];
const none = readKept(null);

describe('games', () => {
  it('are the ones that can be played hands-free, and go round', () => {
    expect(BARE).toContain(windfall);
    expect(BARE).toContain(longGone);
    expect(BARE).not.toContain(gameBy('bowling'));
    expect(BARE.at(-1)).toBe(gameBy('mini-golf'));
    expect(aboutHere(gameBy('mini-golf'))).not.toContain('phone');
    expect(nextAfter(BARE.at(-1)!)).toBe(BARE[0]);
  });
  it('each say what to do, and fit two', () => {
    for (const g of BARE) {
      expect(g.moves, g.slug).toBeTruthy();
      expect(settingsFor(g, 2).some(({ option }) => option.id in g.handsFree!), g.slug).toBe(true);
    }
  });
});

describe('settings', () => {
  it('leave out what this page decides, but tell the game', () => {
    expect(settingsHere(windfall, 1, none).map((s) => s.option.id)).toEqual(['seconds']);
    expect(optionsFor(windfall, 1, readKept('{"options":{"windfall":{"by":"fingers","seconds":"30"}}}'))).toEqual({ seconds: '30', by: 'camera' });
  });
  it('only ask how two play when there are two', () => {
    expect(settingsHere(longGone, 1, none).map((s) => s.option.id)).not.toContain('versus');
    expect(settingsHere(longGone, 2, none).map((s) => s.option.id)).toContain('versus');
  });
  it('go round', () => {
    const [seconds] = settingsHere(windfall, 1, none);
    expect(nextValue(seconds!)).toBe('90');
    expect(nextValue({ ...seconds!, value: '90' })).toBe('30');
  });
  it('survive damage', () => {
    expect(readKept('nonsense')).toEqual({ options: {}, best: {} });
    expect(readKept('{"options":{"windfall":3,"long-gone":{"level":7,"pitches":"15"}},"best":{"a":"b","c":4}}')).toEqual({ options: { windfall: {}, 'long-gone': { pitches: '15' } }, best: { c: 4 } });
  });
  it('keep the best of a short game apart from a long one', () => {
    expect(bestKey(windfall, none)).not.toBe(bestKey(windfall, readKept('{"options":{"windfall":{"seconds":"30"}}}')));
  });
});

describe('the line under the games', () => {
  it('says what to do', () => {
    expect(menuLine(0, 'missing', 0.5)).toContain('two metres');
    expect(menuLine(1, 'ok', 0.5)).toBe('Hold a hand over a game to play it');
    expect(menuLine(1, 'ok', 0.02)).toContain('dark');
    expect(menuLine(1, 'closer', 0.5)).toContain('closer');
  });
});

describe('endings', () => {
  it('say the score, and whether it is the best', () => {
    expect(endingOf(windfall, 1, [0], [41], undefined, [0, 0])).toEqual({ title: '41 points', detail: '' });
    expect(endingOf(windfall, 1, [0], [1], 0, [0, 0])).toEqual({ title: '1 point', detail: 'Your best yet' });
    expect(endingOf(longGone, 1, [0], [3.0142], 5.01, [0, 0])).toEqual({ title: '3 runs', detail: 'Your best is 5 runs' });
  });
  it('say who won, and how it stands', () => {
    expect(endingOf(windfall, 2, [1], [20, 31], undefined, [1, 2])).toEqual({ title: 'Right wins', detail: '20 points – 31 points. Games so far: 1 – 2' });
    expect(endingOf(windfall, 2, [0, 1], [20, 20], undefined, [0, 0]).title).toBe('It’s a tie');
  });
  it('manage without a score that can be said', () => {
    expect(endingOf({ ...windfall, scoreText: undefined }, 1, [0], [-2], -5, [0, 0])).toEqual({ title: 'Good game', detail: 'Your best yet' });
    expect(endingOf(windfall, 1, [], [], 5, [0, 0]).title).toBe('That was short');
  });
});
