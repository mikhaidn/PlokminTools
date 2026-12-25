import { describe, expect, it } from 'vitest';
import type { Cut } from './blade.ts';
import { initialGame, stepGame } from './game.ts';
import type { Config, Input } from './rules.ts';
import { initialSlice, LIMIT, ROUND, stepSlice, summarise, type SliceState } from './slice.ts';

const config: Config = { mode: 'slice', level: 'keen' };
const cut = (way: Cut, peak: number): Input => ({ k: 'cut', player: 0, cut: way, power: 0.5, peak });
const start = (seed = 1) => stepSlice(initialSlice(seed, config), [{ k: 'start' }]);

function until(s: SliceState, phase: SliceState['phase']): SliceState {
  while (s.phase !== phase) s = stepSlice(s, []);
  return s;
}
function after(s: SliceState, ticks: number): SliceState {
  for (let i = 0; i < ticks; i++) s = stepSlice(s, []);
  return s;
}

describe('quick cuts', () => {
  it('times a clean cut from the pole appearing to the blade’s fastest moment', () => {
    const s = after(until(start(), 'target'), 60);
    expect(stepSlice(s, [cut(s.arrow, s.tick + 0.6)]).results).toEqual([{ outcome: 'clean', arrow: s.arrow, made: s.arrow, ms: expect.closeTo(505, 5) }]);
  });

  it('calls the wrong way, too early and too slow', () => {
    const shown = until(start(), 'target');
    const wrong: Cut = shown.arrow === 'left' ? 'right' : 'left';
    const at = after(shown, 50);
    expect(stepSlice(at, [cut(wrong, at.tick)]).results[0]).toMatchObject({ outcome: 'wrong', made: wrong });
    expect(stepSlice(start(), [cut('down', 1)]).results[0]).toMatchObject({ outcome: 'early', ms: null });
    expect(stepSlice(shown, [cut(shown.arrow, shown.tick + 0.5)]).results[0]).toMatchObject({ outcome: 'early' }); // a guess
    expect(until(shown, 'over').results[0]).toMatchObject({ outcome: 'slow', made: null });
    const late = after(shown, LIMIT.keen + 3);
    expect(stepSlice(late, [cut(late.arrow, late.tick)]).results).toEqual([]);
  });

  it('plays ten, at moments and in directions you can’t predict', () => {
    let s = start(42);
    const waits = new Set<number>();
    const arrows = new Set<Cut>();
    while (s.phase !== 'idle') {
      const from = s.tick;
      s = until(s, 'target');
      waits.add(s.tick - from);
      arrows.add(s.arrow);
      s = after(s, 48);
      s = stepSlice(s, [cut(s.arrow, s.tick)]);
      while (s.phase === 'over') s = stepSlice(s, []);
    }
    expect(s.results).toHaveLength(ROUND);
    expect(waits.size).toBeGreaterThan(6);
    expect(arrows.size).toBe(3);
    expect(summarise(s.results)).toMatchObject({ clean: 10, average: expect.closeTo(400, 0) });
  });

  it('has no average until something was cut', () => {
    expect(summarise([{ outcome: 'slow', arrow: 'down', made: null, ms: null }])).toEqual({ clean: 0, average: null, fastest: null });
  });
});

it('changing the mode changes the game but not the clock', () => {
  let s = initialGame(1, { mode: 'versus', level: 'keen' });
  s = stepGame(s, []);
  s = stepGame(s, [{ k: 'config', config }]);
  expect(s).toMatchObject({ game: 'slice', tick: 2, phase: 'idle' });
  // Nor may a finished round count for another level.
  s = stepGame({ ...(s as SliceState), results: [{ outcome: 'slow', arrow: 'down', made: null, ms: null }] }, [{ k: 'config', config: { ...config, level: 'calm' } }]);
  expect(s).toMatchObject({ results: [], config: { level: 'calm' } });
});
