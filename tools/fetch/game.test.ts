import { describe, expect, it } from 'vitest';
import { apart, basketOf } from './course.ts';
import { canThrow, finished, headingFor, holeNumber, holeOf, initialGame, leaders, playing, scores, secs, spread, stepGame, toPar, total, type Fling, type GameState, type Input } from './game.ts';

const CONFIG = { holes: 3, reach: 1 } as const;
const FLING: Fling = { disc: null, power: 0.5, aim: 0, bank: 0, fades: -1 };
const run = (s: GameState, ticks: number, ...inputs: Input[]) => {
  s = stepGame(s, inputs);
  for (let i = 1; i < ticks; i++) s = stepGame(s, []);
  return s;
};
const start = (players = 1, seed = 0) => run(initialGame(CONFIG), secs(3.6), { k: 'start', players, seed });
const until = (s: GameState, done: (s: GameState) => boolean, seconds = 30) => {
  for (let i = 0; i < secs(seconds) && !done(s); i++) s = stepGame(s, []);
  expect(done(s)).toBe(true);
  return s;
};
/** Looks for the throw that ends closest to the basket, or in it. */
function best(s: GameState, seat = 0): Input {
  const h = holeOf(s);
  const tries = [0.1, 0.25, 0.4, 0.55, 0.7, 0.85, 1].flatMap((power) => [-0.6, -0.3, -0.1, 0, 0.1, 0.3, 0.6].map((aim): Input => ({ k: 'fling', seat, ...FLING, power, aim })));
  const worth = (i: Input) => {
    const { flight } = stepGame(s, [i]).players[seat]!.shot!;
    return (flight.ends === 'in' ? -10 : flight.ends === 'wet' ? 50 : 0) + apart(flight.lie, basketOf(h));
  };
  return tries.map((i) => ({ i, w: worth(i) })).sort((a, b) => a.w - b.w)[0]!.i;
}

describe('a hole', () => {
  it('is shown first, and nobody throws before that', () => {
    const s = run(initialGame(CONFIG), secs(1), { k: 'start', players: 2, seed: 0 });
    expect(s.phase).toBe('tee');
    expect(stepGame(s, [{ k: 'fling', seat: 0, ...FLING }]).players[0]!.shot).toBeNull();
    expect(start().phase).toBe('playing');
  });
  it('goes on from where the disc ends up', () => {
    let s = run(start(), 1, { k: 'fling', seat: 0, ...FLING, power: 0.2 });
    const { flight } = s.players[0]!.shot!;
    expect(canThrow(s, 0)).toBe(false);
    expect(stepGame(s, [{ k: 'fling', seat: 0, ...FLING }]).players[0]!.shot!.n).toBe(s.players[0]!.shot!.n);
    s = until(s, (x) => canThrow(x, 0));
    expect(s.players[0]).toMatchObject({ throws: 1, lie: flight.lie });
    expect(flight.far).toBeGreaterThan(20);
  });
  it('ends once everybody is through with it, whoever is first', () => {
    let s = start(2);
    while (s.players[0]!.done === null) s = until(run(s, 1, best(s)), (x) => canThrow(x, 0) || x.players[0]!.done !== null);
    expect(s.players[0]!.throws).toBeLessThan(5);
    s = run(s, secs(5));
    expect(s.phase).toBe('playing');
    expect(canThrow(s, 1)).toBe(true);
    s = run(s, 2, { k: 'skip' });
    expect(s.phase).toBe('green');
    expect(s.players[1]).toMatchObject({ lifted: true, throws: 7, card: [7] });
    expect(until(s, (x) => x.phase === 'playing').players.map((p) => p.throws)).toEqual([0, 0]);
  });
  it('counts a wet one twice, and lets nobody throw forever', () => {
    let s = start(1, 0);
    s = until(run(run(s, 2, { k: 'skip' }), secs(8)), (x) => canThrow(x, 0));
    expect(holeOf(s).name).toBe('Ducks');
    s = until(run(s, 1, { k: 'fling', seat: 0, ...FLING, disc: 1, power: 0.4 }), (x) => x.players[0]!.shot!.settled);
    expect(s.players[0]!.shot!.flight.ends).toBe('wet');
    expect(s.players[0]!.throws).toBe(2);
    for (let i = 0; i < 9 && s.players[0]!.done === null; i++) s = until(run(until(s, (x) => canThrow(x, 0)), 1, { k: 'fling', seat: 0, ...FLING, disc: 2, power: 0, aim: 1 }), (x) => x.players[0]!.shot!.settled);
    expect(s.players[0]).toMatchObject({ lifted: true, throws: 7 });
  });
  it('aims further to the side from far away', () => {
    expect(spread(60)).toBeGreaterThan(3 * spread(8));
    const h = holeOf(start());
    expect(headingFor(h, { x: 0, z: 0 }, 1)).toBeGreaterThan(headingFor(h, { x: 0, z: 0 }, 0) + 0.3);
  });
});

describe('a game', () => {
  it('can be played to the end, around par', () => {
    let s = start(2, 1);
    expect(holeNumber(s)).toBe(4);
    for (let i = 0; i < 80 && playing(s); i++) {
      s = until(s, (x) => !playing(x) || canThrow(x, 0) || canThrow(x, 1));
      for (const seat of [0, 1]) if (canThrow(s, seat)) s = run(s, 1, seat ? { k: 'fling', seat, ...FLING, power: 0.3 } : best(s));
    }
    expect(finished(s)).toBe(true);
    expect(s.players[0]!.card).toHaveLength(3);
    expect(toPar(s, s.players[0]!)).toBeLessThan(3);
    expect(leaders(s)).toEqual([0]);
    const [a, b] = scores(s);
    expect(a! - b!).toBe(total(s.players[1]!) - total(s.players[0]!));
  });
  it('can be practice: always from the same place, without a score, until somebody has had enough', () => {
    let s = run(initialGame({ ...CONFIG, practice: true }), 2, { k: 'start', players: 1, seed: 0 });
    for (const power of [0.2, 0.5, 0.8]) {
      s = until(s, (x) => canThrow(x, 0));
      expect(s.players[0]!.lie).toEqual({ x: 0, z: 0 });
      s = run(s, 1, { k: 'fling', seat: 0, ...FLING, power });
      expect(canThrow(s, 0)).toBe(false);
    }
    s = until(s, (x) => canThrow(x, 0));
    expect(s.players[0]).toMatchObject({ throws: 3, done: null, card: [] });
    s = run(s, 1, { k: 'skip' });
    expect(finished(s)).toBe(true);
    expect(toPar(s, s.players[0]!)).toBe(0);
  });
  it('can be stopped', () => {
    expect(run(start(), 1, { k: 'stop' }).phase).toBe('idle');
    expect(finished(run(start(), 1, { k: 'stop' }))).toBe(false);
  });
});
