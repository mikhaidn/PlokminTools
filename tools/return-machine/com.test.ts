import { describe, expect, it } from 'vitest';
import type { Skill } from '../../src/motion/com.ts';
import { dice, seated } from '../../src/motion/com-testing.ts';
import { Rollback } from '../../src/motion/rollback.ts';
import { comRacket } from './com.ts';
import { initialGame, stepGame, type GameState } from './tennis/game.ts';
import { SWING_LEAD, type Config, type Input, type Player } from './tennis/sim.ts';
import { matchOver, type WallState } from './tennis/wall.ts';

const config: Config = { game: 'wall', players: 2, racket: 'swung', level: 'club', spin: 'flat', place: 'body', hand: 'right' };

function match(skills: readonly [Skill, Skill], seed: number): WallState {
  // As on the screen: a swing counts from before it was seen.
  const sim = new Rollback<GameState, Input>(initialGame(seed, config), stepGame, 60);
  let seq = 0;
  sim.add({ tick: 0, source: 'screen', seq, data: { k: 'start' } });
  const hands = skills.map((skill, seat) =>
    seated(comRacket(() => ({ state: sim.state, tick: sim.tick, playerOf: (n) => n as Player }), dice(seed + seat)), seat, skill, {
      swing: (shot) => void sim.add({ tick: sim.tick - SWING_LEAD, source: `phone-${seat}`, seq: ++seq, data: { k: 'swing', player: seat as Player, peak: sim.tick, ...shot } }),
    }),
  );
  while (!matchOver(sim.state as WallState) && sim.tick < 300 * 120) {
    for (const think of hands) think(0);
    sim.advance(2);
  }
  return sim.state as WallState;
}

describe('a computer player at the wall', () => {
  it('keeps a rally going, but not for ever, and wins more often the better it is', () => {
    const matches = Array.from({ length: 6 }, (_, n) => ({ better: n % 2, s: match(n % 2 ? ['easy', 'hard'] : ['hard', 'easy'], n * 10) }));
    for (const { s } of matches) {
      expect(matchOver(s)).toBe(true);
      expect(s.longest).toBeGreaterThan(3);
    }
    expect(matches.filter(({ s, better }) => s.score[better as Player]! >= 7).length).toBeGreaterThan(3);
  });
});
