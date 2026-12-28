import { expect, it } from 'vitest';
import { canThrow, initialGame, stepGame, type GameState, type Play, type Player } from './game.ts';
import { callFor, newBest, panelFor, phoneStatus, pitchText, readSettings, roleFor, shoutFor, usuallyLate } from './text.ts';

const CONFIG = { pitches: 10, level: 'rookie', reach: 1, duel: false } as const;
const player = (changes: Partial<Player> = {}): Player => ({ runs: 0, hits: 0, homers: 0, longest: 0, strikes: 0, outs: 0, bases: [false, false, false], play: null, offs: [], ...changes });
const over = (...players: Player[]): GameState => ({ ...initialGame(CONFIG), players });

/** In the middle of the first pitch, with this come of it. */
function called(changes: Partial<Play>): GameState {
  let s = stepGame(initialGame(CONFIG), [{ k: 'start', players: 1, seed: 1 }]);
  while (!s.pitch) s = stepGame(s, []);
  const play: Play = { pitch: 0, at: s.tick, off: 0, side: 1, flight: null, result: 'strike', settles: s.tick, settled: true, runs: 0, struckOut: false, retired: false, ...changes };
  return { ...s, pitch: { ...s.pitch, kind: 'straight' }, players: [player({ play })] };
}

it('settings survive anything', () => {
  expect(readSettings(null)).toEqual({ pitches: 10, level: 'rookie', by: 'camera', players: 1, duel: false, best: {} });
  expect(readSettings('{"pitches":15,"level":"star","by":"phones","players":2,"duel":true,"best":{"star 15":4,"star 10":"x","mad 15":3}}')).toEqual({ pitches: 15, level: 'star', by: 'phones', players: 2, duel: true, best: { 'star 15': 4 } });
  expect(readSettings('nonsense').pitches).toBe(10);
  expect(readSettings('null').level).toBe('rookie');
});

it('says what became of a pitch, and how to do better', () => {
  expect(callFor(called({ off: -83 }), 0)).toEqual({ title: 'Strike', detail: '0.08 s early', tone: 'bad' });
  expect(callFor(called({ off: 110, struckOut: true }), 0)).toMatchObject({ title: 'Strikeout', detail: '0.11 s late' });
  expect(callFor(called({ result: 'looking', off: null }), 0)?.detail).toBe('That one was over the plate');
  expect(callFor(called({ result: 'walk', off: null, runs: 1 }), 0)).toEqual({ title: 'Good eye', detail: 'You walk, 1 run', tone: 'good' });
  expect(callFor(called({ settled: false }), 0)).toBeNull();
});

it('the panel says how it went', () => {
  expect(panelFor(initialGame(CONFIG), { 'rookie 10': 6 }).text).toContain('Your best is 6');
  expect(panelFor(over(player({ runs: 7, hits: 5, homers: 3, longest: 126 })), {})).toEqual({ title: '7 runs', text: '5 hits, 3 of them long gone, the longest 413 feet.', late: null });
  expect(panelFor(over(player({ runs: 1, hits: 1, longest: 80 }), player({ runs: 3, hits: 2, longest: 70 })), {}).title).toBe('Player 2 wins');
  expect(panelFor(over(player({ runs: 3, hits: 1, longest: 80 }), player({ runs: 3, hits: 2, longest: 70 })), {}).title).toBe('Player 1 wins by the longest hit');
  expect(panelFor(over(player(), player()), {}).title).toBe('The scarecrow wins');
  expect(newBest(over(player({ runs: 7 })), { 'rookie 10': 6 })).toBe(7);
  expect(newBest(over(player({ runs: 6 })), { 'rookie 10': 6 })).toBeNull();
  expect(newBest(over(player({ runs: 7 }), player()), {})).toBeNull();
});

it('blames the clock only when everybody is off by about the same', () => {
  expect(usuallyLate([90, 110, 95, 100, 20])).toBe(95);
  expect(usuallyLate([-90, -70, -80, -100])).toBe(-80);
  expect(usuallyLate([10, -20, 30, 5, 0])).toBeNull();
  expect(usuallyLate([150, -140, 60, -80, 160])).toBeNull();
  expect(usuallyLate([100, 100])).toBeNull();
  expect(panelFor(over(player({ offs: [90, 95, 100, 105] })), {})).toMatchObject({ late: 100, text: expect.stringContaining('Most swings were 0.10 s late') as string });
});

it('a phone is a bat, or in the way', () => {
  const s = called({ off: 0 });
  expect(phoneStatus(s, 0, 'camera')).toMatchObject({ playing: true, title: 'Put your phone away' });
  expect(phoneStatus(s, 0, 'phones')).toEqual({ playing: true, title: 'Strike', detail: 'Right on time' });
  expect(phoneStatus({ ...s, players: [player({ runs: 2, strikes: 1, outs: 2 })] }, 0, 'phones')).toEqual({ playing: true, title: '2 runs', detail: '1 strike, 2 out' });
  expect(phoneStatus(s, 1, 'phones').title).toBe('Next game');
  expect(phoneStatus(over(player({ runs: 2 }), player()), 0, 'phones').title).toBe('You win!');
});

it('tells two who pitch to each other whose turn it is to do what', () => {
  let s = stepGame(initialGame({ ...CONFIG, duel: true }), [{ k: 'start', players: 2, seed: 1 }]);
  while (s.phase !== 'playing') s = stepGame(s, []);
  expect(shoutFor(s)).toBe('Player 1 is up');
  while (!canThrow(s)) s = stepGame(s, []);
  expect([roleFor(s, 0), roleFor(s, 1), pitchText(s), shoutFor(s)]).toEqual(['At bat', 'Throw!', '5', '']);
  expect(phoneStatus(s, 1, 'phones').title).toBe('Throw!');
  s = stepGame(s, [{ k: 'throw', seat: 1, power: 0.5, lift: -1, side: 1, wound: true }]);
  expect([roleFor(s, 1), pitchText(s)]).toEqual(['Pitching', '5']);
  expect(phoneStatus(s, 1, 'phones')).toMatchObject({ title: 'You pitch', detail: 'To Player 1' });
  while (!s.players[0]!.play) s = stepGame(s, []);
  // Both hear what came of it, until the next throw.
  expect(phoneStatus(s, 1, 'phones').title).toBe('Strike');
  while (!canThrow(s)) s = stepGame(s, []);
  expect([callFor(s, 0), pitchText(s)]).toEqual([null, '4']);
  expect(panelFor({ ...s, phase: 'idle' }, {}).title).toBe('Nobody scored');
});
