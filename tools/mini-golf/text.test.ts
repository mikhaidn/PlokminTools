import { describe, expect, it } from 'vitest';
import { gridFor } from './layout.ts';
import { initialGame, type Config, type GameState } from './game.ts';
import { against, callFor, hintFor, leaders, panelFor, phoneStatus, puttOutcome, readSettings, scoreName, scores, watchedHint } from './text.ts';

const config: Config = { mode: 'turns', players: 2, holes: 3, from: 0 };
const playing: GameState = { ...initialGame(config), phase: 'playing' };
const over = (cards: number[][]): GameState => ({ ...initialGame({ ...config, players: cards.length as Config['players'] }), cards });

describe('settings', () => {
  it('fall back when they are missing or damaged', () => {
    expect(readSettings(null).config).toEqual(config);
    expect(readSettings('{"config":{"mode":"x","players":99,"from":1.5}}').config).toEqual(config);
    expect([readSettings(null).by, readSettings('{"by":"camera"}').by, readSettings('{"by":7}').by]).toEqual(['phones', 'camera', 'phones']);
    expect(readSettings('nonsense', true).config.players).toBe(1);
    expect(readSettings('{"config":{"mode":"together","players":8,"holes":9,"from":4}}').config).toEqual({ mode: 'together', players: 8, holes: 9, from: 4 });
  });
});

describe('scores', () => {
  it('have their names', () => {
    expect([scoreName(1, 3), scoreName(2, 4), scoreName(2, 3), scoreName(3, 3), scoreName(4, 3), scoreName(6, 2), scoreName(7, 3)]).toEqual(['Hole in one!', 'Eagle!', 'Birdie!', 'Par', 'Bogey', 'In, at last', 'Picked up']);
    expect([against(0), against(2), against(-1)]).toEqual(['E', '+2', '−1']);
  });
  it('are won by the fewest', () => {
    expect(leaders(over([[2, 3, 3], [2, 2, 3], [3, 2, 2]]))).toEqual([1, 2]);
    expect(scores(over([[2, 3, 3], [2, 2, 2]]))[1]).toBe(1);
    expect(panelFor(over([[2, 3, 3], [2, 2, 2]]))).toEqual({ title: 'Player 2 wins, 1 under par', text: 'Player 2: 6, Player 1: 8' });
    expect(panelFor(over([[2, 2, 3], [2, 2, 3]])).title).toBe('A tie at 7');
    expect(panelFor(over([[2, 3, 3]])).title).toBe('Round in 8');
  });
});

it('the phone and the screen say what comes next', () => {
  const at = (change: object): GameState => ({ ...playing, golfers: playing.golfers.map((g, i) => (i ? g : { ...g, ...change })) });
  const hands = [{ locked: false, practice: null }, { locked: false, practice: 0.5 }, { locked: true, practice: null }];
  expect(hands.map((hand) => phoneStatus(playing, 0, 0, hand).title)).toEqual(['Player 1, putt 1', 'Practice', 'Swing']);
  expect(hintFor(playing, 0, 'phone', false, hands[1])).toBe('Player 1: That was practice, about 4.8 m on the flat. Tap the phone to lock the line');
  expect(phoneStatus(playing, 1, null)).toMatchObject({ title: 'Player 1 is up' });
  expect(phoneStatus(playing, 5, null).title).toBe('Watching');
  const short = at({ phase: 'read', result: 'short', putts: 1 });
  expect(callFor(short, 0)!.title).toBe('4.4 m to go');
  expect(puttOutcome(callFor(short, 0)!.title, '')).toBe('4.4 m to go');
  expect(puttOutcome('Player 2 is up', 'You’ve had 1 putt')).toBeNull();
});

it('somebody in front of the camera hears what their hands should do, and how far it would roll', () => {
  expect(watchedHint(playing, 0, 'apart', null)).toBe('Player 1: Put your hands together, as if they held a putter');
  expect(watchedHint(playing, 0, 'back', 0.45)).toBe('Player 1: 4.0 m on the flat. Swing through');
  expect(watchedHint(playing, 1, 'ready', null)).toBe('');
});

it('views share the screen without getting narrow', () => {
  expect(gridFor(1, 1920, 1000)).toEqual({ cols: 1, rows: 1 });
  expect(gridFor(2, 1920, 1000)).toEqual({ cols: 2, rows: 1 });
  expect(gridFor(4, 1920, 1000)).toEqual({ cols: 2, rows: 2 });
  expect(gridFor(8, 1920, 1000)).toEqual({ cols: 4, rows: 2 });
  expect(gridFor(2, 390, 660)).toEqual({ cols: 1, rows: 2 });
});
