import { expect, it } from 'vitest';
import { initialGame, secs, stepGame, type GameState, type Player } from './game.ts';
import { callFor, hintFor, newBest, panelFor, parShort, parText, phoneStatus, readSettings, resultOf, shoutFor } from './text.ts';

const CONFIG = { holes: 3, reach: 1 } as const;
const over = (...cards: number[][]): GameState => ({ ...initialGame(CONFIG), players: cards.map((card): Player => ({ lie: { x: 0, z: 0 }, ready: 0, throws: 0, shot: null, done: null, lifted: false, card, longest: 0 })) });
function on(seconds = 4, players = 1): GameState {
  let s = stepGame(initialGame(CONFIG), [{ k: 'start', players, seed: 0 }]);
  for (let i = 0; i < secs(seconds); i++) s = stepGame(s, []);
  return s;
}
const thrown = (power: number, disc: number, aim = 0): GameState => {
  let s = stepGame(on(), [{ k: 'fling', seat: 0, disc, power, aim, bank: 0, fades: -1 }]);
  while (!s.players[0]!.shot!.settled) s = stepGame(s, []);
  return s;
};

it('settings survive anything', () => {
  expect(readSettings(null)).toEqual({ holes: 3, by: 'camera', players: 1, best: {} });
  expect(readSettings('{"holes":9,"by":"phones","players":2,"best":{"9":-2,"3":"x","4":1}}')).toEqual({ holes: 9, by: 'phones', players: 2, best: { 9: -2 } });
  expect(readSettings('nonsense').holes).toBe(3);
  expect(readSettings('null').by).toBe('camera');
});

it('has the right words for a score', () => {
  expect([1, 2, 3, 4, 7].map((n) => resultOf(n, 3))).toEqual(['Hole in one!', 'Birdie!', 'Par', 'Bogey', '7 throws']);
  expect([-2, 0, 1].map(parText)).toEqual(['2 under par', 'on par', '1 over par']);
  expect([-2, 0, 1].map(parShort)).toEqual(['−2', 'E', '+1']);
});

it('says what is next, and how a throw went', () => {
  expect(shoutFor(on(1))).toEqual({ title: 'Good Morning', lines: ['Hole 1, par 3, 42 m'] });
  expect(hintFor(on(), 0, false, false)).toContain('close your hand');
  expect(hintFor(on(), 0, true, false)).toContain('Lean to aim');
  expect(hintFor(on(), 0, true, true)).toContain('Practice');
  const call = callFor(thrown(0.4, 1), 0)!;
  expect(call.title).toMatch(/^\d+ m$/);
  expect(call.detail).toMatch(/m to go$/);
  expect(phoneStatus(thrown(0.4, 1), 0, 'phones').title).toBe(call.title);
  expect(phoneStatus(on(), 0, 'phones')).toEqual({ playing: true, title: '42 m to go', detail: 'Throw 1, par 3' });
  expect(phoneStatus(on(), 0, 'camera').title).toBe('Put your phone away');
});

it('the panel says who won, and keeps the best', () => {
  expect(panelFor(initialGame(CONFIG), { 3: -1 }).text).toContain('Your best is 1 under par');
  expect(panelFor(over([3, 2, 3]), {})).toEqual({ title: '1 under par', text: '8 throws (3, 2, 3).' });
  expect(panelFor(over([3, 2, 3], [3, 3, 3]), {}).title).toBe('Player 1 wins');
  expect(panelFor(over([3, 3, 3], [2, 4, 3]), {}).title).toBe('A tie');
  expect(newBest(over([3, 2, 3]), { 3: 0 })).toBe(-1);
  expect(newBest(over([3, 3, 3]), { 3: 0 })).toBeNull();
  expect(newBest(over([3, 2, 3], [3, 3, 3]), {})).toBeNull();
});
