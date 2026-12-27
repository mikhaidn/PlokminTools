import { describe, expect, it } from 'vitest';
import { Rollback } from '../../src/motion/rollback.ts';
import { fieldOf, laneAt } from './field.ts';
import { COMBO, fieldFor, finished, initialGame, leaders, placeAt, playing, PUMPKIN_CUTS, SIZE, stepGame, TICKS_PER_SECOND, type Config, type Fruit, type GameState, type Input, type Kind } from './game.ts';

const CONFIG: Config = { seconds: 30, shape: 'wide', reach: 1 };
const start = (players = 1, config = CONFIG, seed = 7) => stepGame(initialGame(config), [{ k: 'start', players, seed }]);
const run = (s: GameState, ticks: number, each: (s: GameState) => Input[] = () => []): GameState => {
  for (let i = 0; i < ticks; i++) s = stepGame(s, each(s));
  return s;
};
const begun = (players = 1, config = CONFIG) => run(start(players, config), 4 * TICKS_PER_SECOND);

/** A game with only these in the air, all of them hanging still in front of the first player. */
function hanging(...list: readonly [Kind, number, number][]): GameState {
  const s = begun();
  const fruit = list.map(([kind, x, y], id): Fruit => ({ id: 1000 + id, kind, x, y, vx: 0, vy: 0, gravity: 0, spin: 0, born: s.tick - 10, cuts: [], done: null }));
  return { ...s, nextAt: Infinity, players: [{ ...s.players[0]!, score: 10, fruit }] };
}
const blade = (x0: number, y0: number, x1: number, y1: number, seat = 0, ticks = 4): Input => ({ k: 'blade', seat, x0, y0, x1, y1, ticks });
const through = (s: GameState, f: Fruit, seat = 0): Input => {
  const [a, b] = [placeAt(f, s.tick - 4), placeAt(f, s.tick)];
  return blade(a.x - 2, a.y, b.x + 2, b.y, seat);
};

describe('cutting', () => {
  it('a blade cuts everything on its way, once', () => {
    let s = hanging(['apple', -3, 1], ['plum', 0, 1], ['pear', 3, 1], ['apple', 0, 3.4]);
    s = stepGame(s, [blade(-5, 1, 5, 1)]);
    expect(s.players[0]!.fruit.map((f) => f.done !== null)).toEqual([true, true, true, false]);
    expect(s.players[0]!.score).toBe(10 + 1 + 2 + 1);
    expect(stepGame(s, [blade(5, 1, -5, 1)]).players[0]!.score).toBe(14);
    expect(s.players[0]!.stains.length).toBe(3);
  });

  it('goes by where the fruit was as the hand passed, however fast both are', () => {
    const s = hanging(['apple', 0, 0]);
    const falling = { ...s.players[0]!.fruit[0]!, vy: -10, born: s.tick - 12 };
    const now = { ...s, players: [{ ...s.players[0]!, fruit: [falling] }] };
    // It fell from 0 to -1 while the hand went by underneath, where it wasn't yet.
    expect(placeAt(falling, s.tick).y).toBeCloseTo(-1);
    expect(stepGame(now, [blade(-1.8, -1.1, 0, -2.5, 0, 12)]).players[0]!.fruit[0]!.done).toBeNull();
    expect(stepGame(now, [blade(-4, -0.5, 4, -0.5, 0, 12)]).players[0]!.fruit[0]!.done).not.toBeNull();
  });

  it('three or more in one go are worth as much again', () => {
    let s = hanging(['apple', -2, 1], ['apple', 0, 1], ['apple', 2, 1]);
    s = stepGame(s, [blade(-3, 1, 1, 1)]);
    s = run(s, 20);
    s = stepGame(s, [blade(1, 1, 3, 1)]);
    s = run(s, 60);
    expect(s.players[0]!.score).toBe(10 + 3 + COMBO);
    expect(s.players[0]!.best).toBe(3);
    expect(s.events.filter((e) => e.kind === 'combo').length).toBe(1);
  });

  it('after a pause it is another go', () => {
    let s = hanging(['apple', -2, 1], ['apple', 0, 1], ['apple', 2, 1]);
    s = stepGame(s, [blade(-3, 1, 1, 1)]);
    s = run(s, 60);
    s = run(stepGame(s, [blade(1, 1, 3, 1)]), 60);
    expect(s.players[0]!.score).toBe(13);
  });

  it('a pumpkin takes several swings, and one swing in small steps is only one', () => {
    let s = hanging(['pumpkin', 0, 1]);
    for (let i = 0; i < 6; i++) s = run(stepGame(s, [blade(-2 + i * 0.6, 1, -1.4 + i * 0.6, 1)]), 2);
    expect(s.players[0]!.fruit[0]!.cuts.length).toBe(1);
    for (let i = 1; i < PUMPKIN_CUTS; i++) s = stepGame(run(s, 40), [blade(-2, 1, 2, 1)]);
    expect(s.players[0]!.fruit[0]!.done).not.toBeNull();
    expect(s.players[0]!.score).toBe(10 + PUMPKIN_CUTS - 1 + 5);
    expect(s.players[0]!.cut).toBe(1);
  });

  it('a nest costs three, and for a moment nothing can be cut', () => {
    let s = hanging(['nest', 0, 1], ['apple', 3, 3]);
    // Close by is fine.
    expect(stepGame(s, [blade(-3, 1 + SIZE.nest, 3, 1 + SIZE.nest)]).players[0]!.score).toBe(10);
    s = stepGame(s, [blade(-3, 1, 3, 1)]);
    expect(s.players[0]!.score).toBe(7);
    s = stepGame(s, [blade(1, 3, 5, 3)]);
    expect(s.players[0]!.score).toBe(7);
    s = stepGame(run(s, 120), [blade(1, 3, 5, 3)]);
    expect(s.players[0]!.score).toBe(8);
  });

  it('bigger targets are easier to hit, but not nests', () => {
    const easy = (s: GameState): GameState => ({ ...s, config: { ...s.config, reach: 1.6 } });
    const off = SIZE.apple + 0.5;
    expect(stepGame(hanging(['apple', 0, 0]), [blade(-3, off, 3, off)]).players[0]!.score).toBe(10);
    expect(stepGame(easy(hanging(['apple', 0, 0])), [blade(-3, off, 3, off)]).players[0]!.score).toBe(11);
    expect(stepGame(easy(hanging(['nest', 0, 0])), [blade(-3, off, 3, off)]).players[0]!.score).toBe(10);
  });
});

describe('a game', () => {
  it.each(['wide', 'tall'] as const)('throws everything within reach on a %s screen', (shape) => {
    for (const players of [1, 2]) {
      const config = { ...CONFIG, shape };
      let s = start(players, config);
      const f = fieldOf(shape, players);
      const top = new Map<number, { x: number; y: number }>();
      while (playing(s)) {
        s = stepGame(s, []);
        for (const x of s.players[0]!.fruit) {
          const p = placeAt(x, s.tick);
          if (s.tick >= x.born && p.y > (top.get(x.id)?.y ?? -Infinity)) top.set(x.id, p);
        }
      }
      expect(top.size).toBeGreaterThan(25);
      for (const { x, y } of top.values()) {
        expect(Math.abs(x)).toBeLessThan(f.lane);
        expect(Math.hypot(x, y - f.shoulders)).toBeLessThan(1.6 * f.body);
        expect(y).toBeLessThan(f.h);
      }
    }
  });

  it('gives two players the same fruit, whatever they do with it', () => {
    let s = begun(2);
    s = run(s, 20 * TICKS_PER_SECOND, (now) => now.players[0]!.fruit.filter((f) => f.done === null && f.kind !== 'nest' && f.born < now.tick - 90).map((f) => through(now, f)));
    expect(s.players[0]!.cut).toBeGreaterThan(8);
    expect(s.players[1]!.cut).toBe(0);
    const coming = (n: number) => s.players[n]!.fruit.filter((f) => f.born > s.tick - 60).map((f) => [f.id, f.kind, f.x]);
    expect(coming(0)).toEqual(coming(1));
    s = run(s, 20 * TICKS_PER_SECOND);
    expect(finished(s)).toBe(true);
    expect(leaders(s)).toEqual([0]);
  });

  it('nobody wins without points, and the wind comes twice with a pumpkin', () => {
    const s = run(start(2), 40 * TICKS_PER_SECOND);
    expect(finished(s)).toBe(true);
    expect(leaders(s)).toEqual([]);
    expect(s.pumpkins).toBe(2);
  });

  it('a hand seen late cuts what was there when it moved', () => {
    const play = (late: number) => {
      const sim = new Rollback<GameState, Input>(initialGame(CONFIG), stepGame, 120);
      sim.add({ tick: 0, source: 'screen', seq: 0, data: { k: 'start', players: 1, seed: 7 } });
      sim.advance(5 * TICKS_PER_SECOND);
      const s = sim.state;
      const input = through(s, s.players[0]!.fruit.find((f) => f.done === null && f.born < s.tick - 20)!);
      sim.advance(late);
      expect(sim.add({ tick: s.tick, source: 'camera', seq: 0, data: input })).toBe('ok');
      sim.advance(100 - late);
      return sim.state;
    };
    expect(play(0).players[0]!.cut).toBe(1);
    expect(play(60)).toEqual(play(0));
  });
});

it('a point belongs to the sheet it is on', () => {
  const f = fieldFor(start(2));
  expect(laneAt(f, -5)).toEqual({ seat: 0, x: -1 });
  expect(laneAt(f, 6)).toEqual({ seat: 1, x: 2 });
  expect(laneAt(f, 99).seat).toBe(1);
});
