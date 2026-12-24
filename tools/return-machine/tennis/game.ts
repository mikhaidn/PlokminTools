/** Both games behind one step function, so one rollback session can switch between them. */
import { initialState, step, type Config, type Input, type SimState } from './sim.ts';
import { initialWall, stepWall, type WallState } from './wall.ts';

export type GameState = SimState | WallState;

export function initialGame(seed: number, config: Config): GameState {
  return config.game === 'wall' ? initialWall(seed | 0, config) : initialState(seed, config);
}

export function stepGame(s: GameState, inputs: readonly Input[]): GameState {
  const game = inputs.reduce((g, i) => (i.k === 'config' ? (i.config.game ?? g) : g), s.game);
  if (game !== s.game) s = { ...initialGame(s.rng, { ...s.config, game }), tick: s.tick };
  return s.game === 'wall' ? stepWall(s, inputs) : step(s, inputs);
}
