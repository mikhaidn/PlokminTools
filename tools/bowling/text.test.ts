import { describe, expect, it } from 'vitest';
import { initialGame, type Config, type GameState, type Lane } from './game.ts';
import { laneCall, laneHint, newBest, panelFor, phoneStatus, readSettings } from './text.ts';

const state = (config: Partial<Config>, rolls: number[][], lane: Partial<Lane> = {}): GameState => {
  const s = initialGame({ mode: 'together', players: 2, frames: 3, ...config });
  return { ...s, phase: 'playing', rolls, lanes: s.lanes.map((l, i) => (i ? l : { ...l, ...lane })) };
};
const over = (s: GameState): GameState => ({ ...s, phase: 'idle' });
const open = (n: number) => [n, 0, n, 0, n, 0];

describe('settings', () => {
  it('survive nonsense', () => {
    const fallback = { config: { mode: 'together', players: 2, frames: 3 }, best: {}, style: 'normal' };
    for (const json of [null, '', '{', 'null', '{"config":{"mode":"cricket","players":9},"best":{"3":-4,"5":"x"}}']) expect(readSettings(json)).toEqual(fallback);
    expect(readSettings('{"config":{"mode":"turns","players":4,"frames":10},"best":{"10":123},"style":"anime"}')).toEqual({ config: { mode: 'turns', players: 4, frames: 10 }, best: { 10: 123 }, style: 'anime' });
    // On a phone you start alone, unless you chose otherwise.
    expect(readSettings(null, true).config).toEqual({ mode: 'turns', players: 1, frames: 3 });
    expect(readSettings('{"config":{"mode":"together","players":4,"frames":3}}', true).config).toEqual({ mode: 'together', players: 4, frames: 3 });
  });

  it('keep a best only for a finished game alone', () => {
    expect(newBest(state({ players: 1 }, [open(5)]), {})).toBe(15);
    expect(newBest(state({ players: 1 }, [open(5)]), { 3: 20 })).toBeNull();
    expect(newBest(state({ players: 1 }, [[5, 0]]), {})).toBeNull();
    expect(newBest(state({}, [open(5), open(4)]), {})).toBeNull();
  });
});

describe('the result', () => {
  it('names the winner, whoever it is', () => {
    expect(panelFor(over(state({}, [open(5), open(7)])), {}).title).toBe('Player 2 wins, 21 to 15');
    expect(panelFor(over(state({}, [open(5), open(5)])), {}).title).toBe('A tie at 15');
    expect(panelFor(over(state({ mode: 'turns', players: 3 }, [open(1), open(3), open(2)])), {})).toEqual({ title: 'Player 2 wins', text: 'Player 2: 9, Player 3: 6, Player 1: 3' });
    expect(panelFor(over(state({ players: 1 }, [open(5)])), { 3: 40 })).toEqual({ title: 'You scored 15', text: 'Your best over 3 frames is 40.' });
  });
});

describe('calls', () => {
  const call = (outcome: Lane['outcome']) => laneCall(state({}, [[], []], { phase: 'clear', speed: 8, outcome }), state({}, [[], []], { phase: 'clear', speed: 8, outcome }).lanes[0]!)?.title;
  it('say what the ball did', () => {
    expect(call({ kind: 'strike', pins: 10, streak: 1 })).toBe('Strike!');
    expect(call({ kind: 'strike', pins: 10, streak: 3 })).toBe('Turkey!');
    expect(call({ kind: 'strike', pins: 10, streak: 4 })).toBe('4 strikes in a row!');
    expect(call({ kind: 'pins', pins: 1, streak: 0 })).toBe('1 pin');
    expect(call({ kind: 'pins', pins: 0, streak: 0 })).toBe('Missed');
  });
});

describe('what to do next', () => {
  it('is on the phone of whoever is up, and tells the other to wait', () => {
    const s = state({ mode: 'turns' }, [[], []]);
    expect(phoneStatus(s, 0, 0).title).toBe('Player 1’s ball');
    expect(phoneStatus(s, 1, null).title).toBe('Player 1 is up');
    expect(phoneStatus(s, 5, null).title).toBe('Watching');
    expect(phoneStatus(state({}, [[], []], { held: { aim: 0, at: 0 } }), 0, 0).title).toBe('Swing');
    expect(phoneStatus(state({}, [[], []], { aimed: true }), 0, 0).title).toBe('Swing');
    expect(phoneStatus(state({}, [[], []], { dropped: true }), 0, 0).title).toBe('Not thrown');
  });

  it('is under the lane, by phone or by keys', () => {
    const s = state({ mode: 'turns' }, [[], []]);
    expect(laneHint(s, s.lanes[0]!, 'phone', 'none', false)).toMatch(/^Player 1: Point/);
    expect(laneHint(s, s.lanes[0]!, 'keys', 'left', false)).toContain('hook (left)');
    expect(laneHint(s, s.lanes[0]!, 'touch', 'none', false)).toBe('Player 1: Flick up the lane to bowl');
    expect(laneHint(over(s), s.lanes[0]!, 'keys', 'left', false)).toBe('');
  });
});
