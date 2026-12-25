import { describe, expect, it } from 'vitest';
import type { Outcome, Result } from './tennis/sim.ts';
import { initialWall, type WallState } from './tennis/wall.ts';
import { callFor, coach, hudFor, phoneStatus, readSettings, wallCall } from './text.ts';

const ball = (timing: number | null, outcome: Outcome = 'in', x = 0): Result => ({ serve: 1, outcome, points: outcome === 'in' ? 1 : 0, timing, kmh: outcome === 'miss' ? 0 : 100.4, landed: outcome === 'miss' ? null : { x, z: -9 }, spin: '' });

it('names each ball in plain words', () => {
  expect(callFor(ball(-42.3))).toEqual({ title: 'In, 1 point', detail: '42 ms early, 100 km/h' });
  expect(callFor(ball(4))).toMatchObject({ detail: 'perfect timing, 100 km/h' });
  expect(callFor(ball(60, 'out', 4.6)).title).toBe('Wide');
  expect(callFor(ball(0, 'out', 1)).title).toBe('Long');
  expect(callFor(ball(190, 'miss'))).toEqual({ title: 'Too late', detail: '190 ms late' });
  expect(callFor(ball(null, 'miss')).title).toBe('No swing');
});

describe('coach', () => {
  it('suspects the screen only when lateness is steady', () => {
    expect(coach([80, 95, 70, 88, 90, 75].map((t) => ball(t))).maybeLag).toBe(88);
    expect(coach([-90, 200, 60, 180, -40, 90].map((t) => ball(t))).maybeLag).toBe(0);
  });
  it('covers a set without a single swing', () => {
    expect(coach([ball(null, 'miss')]).text).toMatch(/No swings/);
  });
});

it('settings survive damage', () => {
  const defaults = { config: { level: 'rally', spin: 'mix', place: 'mix', hand: 'right', game: 'return', players: 1, racket: 'real' } };
  expect(readSettings(null)).toEqual(defaults);
  expect(readSettings('{oops')).toEqual(defaults);
  expect(readSettings('null')).toEqual(defaults);
  expect(readSettings('{"config":{"level":"tour","hand":"foot"}}')).toEqual({ ...defaults, config: { ...defaults.config, level: 'tour' } });
});

describe('wall game words', () => {
  const config = { ...readSettings(null).config, game: 'wall' as const, players: 2 as const };
  const point = (change: Partial<WallState> = {}): WallState => ({ ...initialWall(1, config), phase: 'over', number: 3, score: [3, 2], shots: 8, end: { player: 1, fault: 'late', timing: 141.6 }, ...change });

  it('tells the room and each player the same news from their side', () => {
    expect(wallCall(point())).toEqual({ title: 'Point to Player 1', detail: 'Player 2 swung 142 ms late' });
    expect(phoneStatus(point(), 0)).toMatchObject({ title: 'Your point', detail: 'Player 2 swung 142 ms late' });
    expect(phoneStatus(point(), 1)).toMatchObject({ title: 'Their point', detail: 'You swung 142 ms late' });
    expect(wallCall(point({ score: [7, 2] })).title).toBe('Player 1 wins');
  });

  it('says what every ball in practice was like, and never that it is over', () => {
    const lastHit = { player: 0 as const, timing: 31.7, kmh: 61.6, spin: 'backspin', tick: 1, side: 1 as const, force: 0.5 };
    const s = point({ game: 'practice', phase: 'rally', score: [9, 40], longest: 9, shots: 4, end: null, lastHit });
    expect(hudFor(s).chips).toEqual([['Rally', '4'], ['Best', '9'], ['Last hit', '62 km/h backspin']]);
    expect(phoneStatus(s, 0)).toMatchObject({ title: 'Rally 4', detail: '32 ms late, backspin' });
    expect(hudFor(point({ game: 'practice', score: [9, 40] })).call!.tone).toBe('plain');
  });

  it('sums up a finished match and a solo run', () => {
    expect(hudFor(point({ phase: 'idle', score: [4, 7], longest: 21 })).panel).toMatchObject({ title: 'Player 2 wins, 7 to 4', text: 'Longest rally: 21 hits.' });
    const solo = point({ config: { ...config, players: 1 }, end: { player: 0, fault: 'low', timing: 0 }, score: [12, 3], longest: 12 });
    expect(wallCall(solo)).toEqual({ title: 'Rally of 8', detail: 'You hit below the line' });
    expect(hudFor(solo).panel.title).toBe('Longest rally: 12');
  });
});
