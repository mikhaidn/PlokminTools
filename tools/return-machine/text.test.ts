import { describe, expect, it } from 'vitest';
import type { Outcome, Result } from './tennis/sim.ts';
import { callFor, coach, readSettings } from './text.ts';

const ball = (timing: number | null, outcome: Outcome = 'in', x = 0): Result => ({ serve: 1, outcome, points: outcome === 'in' ? 1 : 0, timing, kmh: outcome === 'miss' ? 0 : 100.4, landed: outcome === 'miss' ? null : { x, z: -9 } });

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
  const defaults = { config: { level: 'rally', spin: 'mix', place: 'mix', hand: 'right' }, screenLag: 0 };
  expect(readSettings(null)).toEqual(defaults);
  expect(readSettings('{oops')).toEqual(defaults);
  expect(readSettings('null')).toEqual(defaults);
  expect(readSettings('{"config":{"level":"tour","hand":"foot"},"screenLag":9999}')).toEqual({ ...defaults, config: { ...defaults.config, level: 'tour' } });
  expect(readSettings('{"screenLag":80}').screenLag).toBe(80);
});
