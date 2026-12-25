import { describe, expect, it } from 'vitest';
import { initialLake, READY, stepLake, type LakeState, type Line } from './lake.ts';
import { clockText, leaders, newBest, panelFor, phoneStatus, readRodView, readSettings, rodView } from './text.ts';

function fishing(players: number, change: (l: Line, seat: number) => Partial<Line> = () => ({})): LakeState {
  let s = stepLake(initialLake({ minutes: 1 }), [{ k: 'start', players, seed: 1 }]);
  for (let i = 0; i <= READY; i++) s = stepLake(s, []);
  return { ...s, lines: s.lines.map((l, seat) => ({ ...l, ...change(l, seat) })) };
}
const caught = (...weights: number[]): Partial<Line> => ({ catches: weights.map((weight) => ({ kind: 'trout', weight, at: 0 })) });
const over = (s: LakeState): LakeState => ({ ...s, phase: 'idle' });

describe('results', () => {
  it('names the winner and the biggest fish', () => {
    const s = over(fishing(3, (_, seat) => caught(...[[20, 5], [30], []][seat]!)));
    expect(panelFor(s, {})).toEqual({ title: 'Player 2 wins with 3.0 kg', text: 'Biggest fish: Trout, 3.0 kg, Player 2.' });
    expect(leaders(s)).toEqual([1]);
  });
  it('allows a tie, and nobody winning at all', () => {
    const tie = over(fishing(2, () => caught(12)));
    expect(panelFor(tie, {}).title).toBe('A tie at 1.2 kg');
    expect(leaders(tie)).toEqual([0, 1]);
    const none = over(fishing(2));
    expect(panelFor(none, {}).title).toBe('Nothing today');
    expect(leaders(none)).toEqual([]);
  });
  it('has no winner alone, only a best', () => {
    const s = over(fishing(1, () => caught(12, 8)));
    expect(leaders(s)).toEqual([]);
    expect(newBest(s, { 1: 25 })).toBe(null);
    expect(newBest(s, { 1: 15 })).toBe(20);
    expect(panelFor(s, { 1: 25 }).text).toBe('2 fish. Your best is 2.5 kg.');
  });
});

it('counts down', () => {
  const s = fishing(1);
  expect(clockText(s)?.title).toBe('1:00');
  expect(clockText({ ...s, tick: s.tick + 55 * 60 })?.title).toBe('0:05');
  expect(clockText({ ...s, tick: s.tick + 61 * 60 })?.title).toBe('Last fish');
});

it('tells a phone to lean away from the way the fish pulls', () => {
  const s = fishing(2, (_, seat) => ({ phase: 'fight', run: seat ? 1 : -1, tension: 0.42 }));
  expect(phoneStatus(s, 0).detail).toContain('Lean right');
  expect(phoneStatus(s, 1).detail).toContain('Lean left');
  expect(rodView(s, 0)).toEqual({ phase: 'fight', tension: 0.4, run: -1 });
  expect(rodView(s, 5).phase).toBe('wait');
});

it('trusts nothing it is sent or has stored', () => {
  for (const bad of [null, 'in', {}, { phase: 'fly', tension: 0 }, { phase: 'in', tension: 2 }, { phase: 'in', tension: NaN }]) expect(readRodView(bad)).toBe(null);
  expect(readRodView({ phase: 'fight', tension: 0.5, run: 7 })).toEqual({ phase: 'fight', tension: 0.5, run: null });
  expect(readSettings('{"config":{"minutes":9},"best":{"2":-4,"3":77}}')).toEqual({ config: { minutes: 2 }, best: { 3: 77 } });
  expect(readSettings('nonsense').config.minutes).toBe(2);
});
