import { describe, expect, it } from 'vitest';
import { Rollback } from '../../src/motion/rollback.ts';
import { facing, HOLES } from './course.ts';
import { CARD, finished, holeOf, initialGame, INTRO, mayPutt, MOST_PUTTS, overPar, stepGame, totalOf, TURN, type Config, type GameState, type Input } from './game.ts';

const config: Config = { mode: 'turns', players: 2, holes: 3, from: 0 };
const run = (s: GameState, ticks: number, ...inputs: Input[]): GameState => {
  s = stepGame(s, inputs);
  for (let i = 1; i < ticks; i++) s = stepGame(s, []);
  return s;
};
const until = (s: GameState, done: (s: GameState) => boolean, most = 6000): GameState => {
  for (let i = 0; i < most && !done(s); i++) s = stepGame(s, []);
  expect(done(s)).toBe(true);
  return s;
};
const begin = (change: Partial<Config> = {}) => run(initialGame({ ...config, ...change }), INTRO + 1, { k: 'start' });
const putt = (s: GameState, who: number, power: number, aim = 0) => run(s, 1, { k: 'putt', who, power, aim });
const mine = (who: number) => (s: GameState) => mayPutt(s, who);
/** What holes the first hole in one. */
const ACE = 0.5;

describe('taking turns', () => {
  it('goes round one putt at a time, past whoever is done', () => {
    let s = begin({ players: 3 });
    expect([0, 1, 2].map((who) => mayPutt(s, who))).toEqual([true, false, false]);
    s = until(putt(s, 0, 0.1), mine(1));
    s = until(putt(s, 1, ACE), mine(2));
    expect(s.cards[1]).toEqual([1]);
    expect(overPar(s, 1)).toBe(-1);
    s = until(putt(s, 2, 0.1), mine(0));
    s = until(putt(s, 0, 0.1), mine(2));
    expect(s.golfers.map((g) => g.putts)).toEqual([2, 1, 1]);
  });

  it('ignores whoever isn’t up', () => {
    const s = begin();
    expect(putt(s, 1, 0.5).golfers[1]!.phase).toBe('ready');
    expect(run(s, 1, { k: 'turn', who: 1, way: 1 }).golfers[1]!.heading).toBe(s.golfers[1]!.heading);
  });

  it('lets whoever leads begin the next hole', () => {
    let s = until(putt(begin(), 0, 0.1), mine(1));
    s = until(putt(s, 1, ACE), mine(0));
    s = until(run(s, 1, { k: 'skip' }), (s) => s.phase === 'card');
    expect(s.cards).toEqual([[MOST_PUTTS + 1], [1]]);
    s = run(s, CARD + INTRO + 5);
    expect(s).toMatchObject({ phase: 'playing', hole: 1, up: 1 });
    expect(holeOf(s)).toBe(HOLES[1]);
  });
});

it('aiming at the screen again takes the putter back up', () => {
  const s = run(begin(), 1, { k: 'grip', who: 0 }, { k: 'rest', who: 0 });
  expect(s.golfers[0]).toMatchObject({ held: true, resting: true });
  expect(run(s, 1, { k: 'set', who: 0 }).golfers[0]).toMatchObject({ aimed: true, held: false, resting: false });
});

describe('all at once', () => {
  it('lets everybody putt whenever their own ball is still', () => {
    let s = begin({ mode: 'together', players: 8 });
    s = run(s, 30, ...s.golfers.map((_, who): Input => ({ k: 'putt', who, power: 0.1 + who / 40, aim: 0 })));
    expect(s.golfers.every((g) => g.phase === 'rolling')).toBe(true);
    s = until(s, mine(0));
    expect(mayPutt(s, 7)).toBe(false);
    s = until(s, mine(7));
    // Balls go through each other, so all of them went straight.
    expect(s.golfers.every((g) => Math.abs(g.ball.x) < 1e-6)).toBe(true);
  });

  it('goes on when everybody is done, or when the host has waited enough', () => {
    let s = begin({ mode: 'together' });
    s = until(putt(s, 0, ACE), (s) => s.golfers[0]!.phase === 'done');
    expect(s.phase).toBe('playing');
    s = until(run(s, 1, { k: 'skip' }), (s) => s.phase === 'card');
    expect(s.cards).toEqual([[1], [MOST_PUTTS + 1]]);
  });
});

describe('a round', () => {
  it('ends after its last hole, and begins wherever it is told to', () => {
    let s = begin({ players: 1, from: 8 });
    expect(holeOf(s).name).toBe('The Volcano');
    for (let hole = 0; hole < 3; hole++) s = until(run(until(s, mine(0)), 1, { k: 'skip' }), (s) => s.cards[0]!.length === hole + 1 && s.phase !== 'playing');
    expect(s.phase).toBe('idle');
    expect(finished(s)).toBe(true);
    expect(totalOf(s, 0)).toBe(21);
    // Holes 9, 1 and 2: par 4, 2 and 2.
    expect(overPar(s, 0)).toBe(13);
  });

  it('writes down seven after six putts', () => {
    let s = begin({ players: 1 });
    for (let n = 0; n < MOST_PUTTS; n++) s = putt(until(s, mine(0)), 0, 0.03);
    s = until(s, (s) => s.phase === 'card');
    expect(s.cards[0]).toEqual([MOST_PUTTS + 1]);
  });

  it('puts a ball back after the pond, for one more putt', () => {
    const s = begin({ players: 1, from: 5 });
    const wet = until(putt(s, 0, 0.6, -0.4), (s) => s.golfers[0]!.result === 'water');
    const back = until(wet, mine(0)).golfers[0]!;
    expect(back.putts).toBe(2);
    expect([back.ball.x, back.ball.z]).toEqual(HOLES[5]!.tee);
  });
});

it('turning walks around the ball, and the next putt goes by it', () => {
  let s = run(begin({ players: 1 }), 1, { k: 'turn', who: 0, way: 1 });
  expect(s.golfers[0]!.heading).toBeCloseTo(TURN);
  s = run(putt(s, 0, 0.2), 10);
  expect(s.golfers[0]!.ball.x).toBeGreaterThan(0);
  s = until(s, mine(0));
  const { ball, heading } = s.golfers[0]!;
  expect(heading).toBeCloseTo(facing(HOLES[0]!, [ball.x, ball.z]));
});

it('a putt that arrives late ends up where it would have', () => {
  const start = initialGame({ ...config, players: 1, from: 3 });
  const late = new Rollback<GameState, Input>(start, stepGame, 90);
  const prompt = new Rollback<GameState, Input>(start, stepGame, 90);
  for (const sim of [late, prompt]) sim.add({ tick: 0, source: 'screen', seq: 0, data: { k: 'start' } });
  const hit = { tick: 500, source: 'phone', seq: 0, data: { k: 'putt', who: 0, power: 0.6, aim: 0.02 } } as const;
  prompt.advance(500);
  prompt.add(hit);
  prompt.advance(400);
  late.advance(560);
  late.add(hit);
  late.advance(340);
  expect(late.state).toEqual(prompt.state);
  expect(late.replayed).toBeGreaterThan(50);
});
