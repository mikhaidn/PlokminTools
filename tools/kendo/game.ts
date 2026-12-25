/** Whichever of the two games is on. */
import { initialDuel, stepDuel, type DuelState } from './duel.ts';
import type { Config, Input } from './rules.ts';
import { initialSlice, stepSlice, type SliceState } from './slice.ts';

export type GameState = DuelState | SliceState;

export function initialGame(rng: number, config: Config): GameState {
  return config.mode === 'slice' ? initialSlice(rng, config) : initialDuel(rng, config);
}

export function stepGame(prev: GameState, inputs: readonly Input[]): GameState {
  let s = prev;
  const config = inputs.findLast((i) => i.k === 'config')?.config;
  // A new setup starts from scratch, so an old result is never read under new settings.
  if (config) s = { ...initialGame(s.rng, config), tick: s.tick };
  return s.game === 'slice' ? stepSlice(s, inputs) : stepDuel(s, inputs);
}
