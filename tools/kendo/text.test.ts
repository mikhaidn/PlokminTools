import { describe, expect, it } from 'vitest';
import { initialDuel, type DuelState, type Exchange } from './duel.ts';
import { initialGame } from './game.ts';
import type { Mode } from './rules.ts';
import type { Outcome, Result, SliceState } from './slice.ts';
import { hudFor, newBest, phoneStatus, readSettings, sliceCall, sliceCoach } from './text.ts';

const last: Exchange = { kind: 'hit', by: 1, cut: 'down', at: 495, gap: 41.7 };
const duel = (change: Partial<DuelState>, mode: Mode = 'versus'): DuelState => ({ ...initialDuel(1, { mode, level: 'keen' }), phase: 'fight', tick: 500, since: 300, number: 2, ...change });

describe('a duel in words', () => {
  it('says who scored, how, and by how much they were first', () => {
    const s = duel({ phase: 'point', score: [1, 1], last });
    expect(hudFor(s, {}).call).toMatchObject({ title: 'Player 2 scores', detail: 'A cut to the head, 42 ms ahead' });
    expect(phoneStatus(s, 1)).toEqual({ playing: true, title: 'Your point', detail: '1 to 1' });
    expect(phoneStatus(s, 0).title).toBe('Their point');
  });

  it('talks to you when you play alone', () => {
    expect(hudFor(duel({ phase: 'point', score: [2, 0], last: { ...last, by: 0, gap: null } }, 'practice'), {}).call).toMatchObject({ title: 'You win', detail: 'A cut to the head' });
    expect(hudFor(duel({ phase: 'idle', score: [1, 2], last }, 'practice'), {}).panel.title).toBe('Sensei wins, 2 to 1');
  });

  it('tells the blocker to strike back, and says how close a clash was', () => {
    const blocked = duel({ last: { ...last, kind: 'block', by: 0, gap: null }, fighters: [{ guard: null, cut: null, openUntil: 580 }, { guard: 'head', cut: null, openUntil: 0 }] });
    expect(hudFor(blocked, {}).call).toMatchObject({ title: 'Blocked', detail: 'Player 2 can strike back' });
    expect(phoneStatus(blocked, 1).detail).toBe('Strike back!');
    expect(phoneStatus(blocked, 0).detail).toBe('You’re open!');
    expect(hudFor(duel({ last: { ...last, kind: 'clash' } }), {}).call).toMatchObject({ title: 'Clash', detail: '42 ms apart' });
    expect(hudFor(duel({ last: { ...last, kind: 'clash', at: 300 }, since: 100 }), {}).call).toBeNull();
  });
});

const cut = (ms: number | null, arrow: Result['arrow'] = 'down', outcome: Outcome = ms === null ? 'slow' : 'clean'): Result => ({ outcome, arrow, made: outcome === 'slow' ? null : arrow, ms });

describe('quick cuts in words', () => {
  it('leads with the reaction time', () => {
    expect(sliceCall(cut(412.4)).title).toBe('412 ms');
    expect(sliceCall({ outcome: 'wrong', arrow: 'left', made: 'down', ms: 300 }).detail).toBe('You cut down, the arrow pointed to the left');
  });

  it('points out what cost the most', () => {
    expect(sliceCoach([cut(400), cut(420), cut(600, 'left'), cut(620, 'left'), cut(410, 'right'), cut(400, 'right')])).toBe('Cutting to the left is your slowest, at 610 ms.');
    expect(sliceCoach(Array.from({ length: 3 }, () => cut(null, 'down', 'early')))).toContain('jumping the gun');
    expect(sliceCoach([cut(400), cut(400)])).toContain('next level');
  });

  it('only keeps a best that beats the old one over a mostly clean round', () => {
    const round = (clean: number, ms: number) => ({ ...(initialGame(1, { mode: 'slice', level: 'keen' }) as SliceState), results: Array.from({ length: 10 }, (_, i) => (i < clean ? cut(ms) : cut(null))) });
    expect(newBest(round(9, 450.4), {})).toBe(450);
    expect(newBest(round(9, 450), { keen: 440 })).toBeNull();
    expect(newBest(round(9, 449.6), { keen: 450 })).toBeNull(); // the same, once rounded
    expect(newBest(round(9, 450), { calm: 440 })).toBe(450);
    expect(newBest(round(6, 300), {})).toBeNull();
  });
});

it('reads back settings and survives damaged ones', () => {
  expect(readSettings('{"config":{"mode":"slice","level":"fierce"},"best":{"keen":412,"calm":"x"}}')).toEqual({ config: { mode: 'slice', level: 'fierce' }, best: { keen: 412 } });
  // On a phone you start with something for one.
  expect(readSettings(null, true).config.mode).toBe('practice');
  expect(readSettings('{"config":{"mode":"versus"}}', true).config.mode).toBe('versus');
  for (const bad of [null, '{', 'null', '{"config":{"mode":"chess"}}']) expect(readSettings(bad)).toEqual({ config: { mode: 'versus', level: 'calm' }, best: {} });
});
