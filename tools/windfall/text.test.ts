import { expect, it } from 'vitest';
import { initialGame, type GameState, type Player } from './game.ts';
import { callFor, newBest, panelFor, phoneStatus, readBlade, readSettings } from './text.ts';

const CONFIG = { seconds: 60, shape: 'wide', reach: 1 } as const;
const player = (score: number, cut = 0): Player => ({ score, cut, best: Math.min(cut, 4), fruit: [], stains: [], chain: { n: 0, at: 0, x: 0, y: 0 }, combos: [], stungUntil: 0 });
const over = (...players: Player[]): GameState => ({ ...initialGame(CONFIG), players, ripe: 80 });

it('settings survive anything', () => {
  expect(readSettings(null)).toEqual({ seconds: 60, by: 'camera', players: 1, best: {} });
  expect(readSettings('{"seconds":30,"by":"fingers","players":2,"best":{"30":12,"60":"x","7":3}}')).toEqual({ seconds: 30, by: 'fingers', players: 2, best: { 30: 12 } });
  expect(readSettings('nonsense').seconds).toBe(60);
  expect(readSettings('null').players).toBe(1);
});

it('the panel says how it went', () => {
  expect(panelFor(initialGame(CONFIG), { 60: 41 }).text).toContain('Your best is 41');
  expect(panelFor(over(player(52, 40)), { 60: 52 })).toEqual({ title: '52 points', text: '40 of 80 cut, up to 4 in one go. Your best is 52.' });
  expect(panelFor(over(player(3, 2), player(9, 8)), {}).title).toBe('Player 2 wins with 9');
  expect(panelFor(over(player(3, 2), player(3, 3)), {}).title).toBe('A tie at 3');
  expect(panelFor(over(player(0), player(0)), {}).title).toBe('The grass wins');
  expect(newBest(over(player(52)), { 60: 41 })).toBe(52);
  expect(newBest(over(player(40)), { 60: 41 })).toBeNull();
  expect(newBest(over(player(52), player(1)), {})).toBeNull();
});

it('a phone is a blade, or in the way', () => {
  const s = { ...over(player(3), player(0)), phase: 'playing' as const };
  expect(phoneStatus(s, 0, 'camera')).toMatchObject({ swipe: false, title: 'Put your phone away' });
  expect(phoneStatus(s, 0, 'fingers')).toMatchObject({ swipe: true, title: '3 points' });
  expect(phoneStatus(over(player(3), player(0)), 0, 'camera').title).toBe('You win!');
  expect(callFor({ ...s, since: 0, tick: 10 })).toBe('Swipe!');
  expect(callFor({ ...s, since: 0, tick: 51 * 120 })).toBe('Gale!');
});

it('only takes blades that could be one', () => {
  expect(readBlade({ finger: 1, points: [[0, 0.5, 16], [0.2, 0.5, 0]] })).toEqual({ finger: 1, points: [{ x: 0, y: 0.5, ago: 16 }, { x: 0.2, y: 0.5, ago: 0 }] });
  for (const bad of [null, 'x', {}, { finger: 1, points: [] }, { finger: 0.5, points: [[0, 0, 0]] }, { finger: 1, points: [[0, 9, 0]] }, { finger: 1, points: [[0, 0]] }, { finger: 1, points: [[0, NaN, 0]] }, { finger: 1, points: Array.from({ length: 50 }, () => [0, 0, 0]) }]) expect(readBlade(bad)).toBeNull();
});
