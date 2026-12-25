import { describe, expect, it } from 'vitest';
import { setName } from '../../src/motion/names.ts';
import { initialGame, stepGame, TICKS_PER_SECOND, type GameState } from './game.ts';
import { callFor, clockText, newBest, panelFor, phoneStatus, readSettings, standings } from './text.ts';

/** Started by these seats, with these scores. */
function game(scores: Record<number, number>, phase: GameState['phase'] = 'idle'): GameState {
  const s = stepGame(initialGame({ seconds: 60, shape: 'wide' }), [{ k: 'start', seats: Object.keys(scores).map(Number), seed: 1 }]);
  return { ...s, phase, since: s.tick, players: s.players.map((p, n) => p && { ...p, score: scores[n]!, hits: 2, thrown: 5 }) };
}

describe('settings', () => {
  it('survive nonsense', () => {
    for (const bad of [null, 'null', '{', '{"seconds":5,"best":{"60":-3,"30":"9"}}']) expect(readSettings(bad)).toEqual({ seconds: 60, best: {} });
    expect(readSettings('{"seconds":90,"best":{"90":41}}')).toEqual({ seconds: 90, best: { 90: 41 } });
  });
});

describe('the result', () => {
  it('names the winner, a tie, or nobody', () => {
    setName(0, 'Ana');
    expect(panelFor(game({ 0: 12, 1: 9, 2: 4 }), {}, 3)).toEqual({ title: 'Ana wins with 12', text: 'Player 2 9, Player 3 4' });
    expect(panelFor(game({ 0: 12, 1: 12 }), {}, 2).title).toBe('Ana and Player 2 tie at 12');
    expect(panelFor(game({ 0: 0, 1: 0 }), {}, 2).title).toBe('Nobody hit a thing');
    setName(0, null);
  });

  it('alone, is a score to beat', () => {
    const s = game({ 0: 12 });
    expect(newBest(s, { 60: 11 })).toBe(12);
    expect(newBest(s, { 60: 12 })).toBeNull();
    expect(newBest(game({ 0: 12, 1: 3 }), {})).toBeNull();
    expect(panelFor(s, { 60: 12 }, 1)).toEqual({ title: '12 points', text: '2 of 5 stars hit. Your best is 12.' });
  });

  it('gives the same place for the same score', () => {
    expect(standings(game({ 0: 3, 1: 8, 4: 8 })).map((x) => [x.seat, x.place])).toEqual([[1, 1], [4, 1], [0, 3]]);
  });

  it('is told to every phone in its own words', () => {
    const s = game({ 0: 3, 1: 8 });
    expect([0, 1, 5].map((seat) => phoneStatus(s, seat).title)).toEqual(['2nd place', 'You win!', 'Ready']);
    expect(phoneStatus(game({ 0: 1, 1: 8 }, 'playing'), 0)).toEqual({ playing: true, title: '1 point', detail: '2nd of 2' });
  });
});

it('counts down, and calls the last ten seconds', () => {
  const at = (phase: GameState['phase'], seconds: number) => {
    const s = game({ 0: 0 }, phase);
    return { ...s, since: s.tick - Math.round(seconds * TICKS_PER_SECOND) };
  };
  expect([0, 1.5, 2.9].map((t) => callFor(at('ready', t)))).toEqual(['3', '2', '1']);
  expect([0, 5, 50.5, 55].map((t) => callFor(at('playing', t)))).toEqual(['Throw!', '', 'Double points!', '']);
  expect(clockText(at('playing', 59.5))).toBe('1');
});
