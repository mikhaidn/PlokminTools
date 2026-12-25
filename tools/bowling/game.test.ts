import { describe, expect, it } from 'vitest';
import { Rollback } from '../../src/motion/rollback.ts';
import { cardOf, finished, initialGame, playerUp, stepGame, type Config, type GameState, type Input, type LaneNumber } from './game.ts';

const config = (c: Partial<Config> = {}): Config => ({ mode: 'together', players: 2, frames: 3, ...c });
const started = (c?: Partial<Config>) => stepGame(initialGame(config(c)), [{ k: 'start' }]);
const GUTTER = { power: 0.5, aim: 1, hook: 0 };
/** Found by trying: this one is a strike. */
const STRIKE = { power: 0.5, aim: 0.1, hook: 0 };
const bowl = (lane: LaneNumber, b = STRIKE): Input => ({ k: 'bowl', lane, ...b });

function until(s: GameState, done: (s: GameState) => boolean): GameState {
  for (let i = 0; i < 3000 && !done(s); i++) s = stepGame(s, []);
  expect(done(s)).toBe(true);
  return s;
}
const ready = (lane: LaneNumber) => (s: GameState) => s.lanes[lane]!.phase === 'ready' || s.lanes[lane]!.phase === 'done';
const play = (s: GameState, lane: LaneNumber, b = STRIKE) => until(stepGame(s, [bowl(lane, b)]), ready(lane));

describe('a lane each', () => {
  it('lets both bowl at once, each at their own pace', () => {
    let s = stepGame(started(), [bowl(0)]);
    for (let i = 0; i < 60; i++) s = stepGame(s, []);
    s = stepGame(s, [bowl(1, GUTTER)]);
    expect(s.lanes.map((l) => l.phase)).toEqual(['rolling', 'rolling']);
    s = until(s, (x) => ready(0)(x) && ready(1)(x));
    expect(s.rolls).toEqual([[10], [0]]);
    expect(cardOf(s, 0).next).toMatchObject({ frame: 1, ball: 0 });
    expect(cardOf(s, 1).next).toMatchObject({ frame: 0, ball: 1 });
  });

  it('takes one ball at a time', () => {
    const s = stepGame(started(), [bowl(0)]);
    expect(stepGame(s, [bowl(0, GUTTER)]).lanes[0]!.ball!.vx).toBeCloseTo(s.lanes[0]!.ball!.vx);
  });

  it('ends when both are done', () => {
    let s = started();
    for (let i = 0; i < 5; i++) s = play(s, 0);
    expect(s.lanes[0]!.phase).toBe('done');
    expect(s.phase).toBe('playing');
    expect(cardOf(s, 0).total).toBe(90);
    for (let i = 0; i < 6; i++) s = play(s, 1, GUTTER);
    s = until(s, (x) => x.phase === 'idle');
    expect(finished(s)).toBe(true);
    expect(cardOf(s, 1).total).toBe(0);
    expect(stepGame(s, [{ k: 'start' }]).rolls).toEqual([[], []]);
  });
});

describe('taking turns', () => {
  it('passes the lane on after each frame', () => {
    let s = started({ mode: 'turns', players: 3 });
    expect(s.lanes).toHaveLength(1);
    const order = [];
    for (let i = 0; i < 5; i++) {
      order.push(playerUp(s.lanes[0]!));
      s = play(s, 0, i === 1 ? GUTTER : STRIKE);
    }
    // Player 2 gets a second ball, which clears all ten: a spare.
    expect(order).toEqual([0, 1, 1, 2, 0]);
    expect(cardOf(s, 1).frames[0]!.marks).toEqual(['–', '/']);
  });
});

describe('what a ball did', () => {
  it('counts strikes in a row', () => {
    let s = started({ mode: 'solo' });
    s = play(play(s, 0), 0);
    expect(s.lanes[0]!.outcome).toEqual({ kind: 'strike', pins: 10, streak: 2 });
  });

  it('tells a spare from a strike, even with ten pins up', () => {
    const s = play(play(started({ mode: 'solo' }), 0, GUTTER), 0);
    expect(s.lanes[0]!.outcome).toMatchObject({ kind: 'spare', pins: 10, streak: 0 });
  });

  it('leaves the pins that stood where they are for the second ball', () => {
    const s = play(started({ mode: 'solo' }), 0, { power: 0.5, aim: 0.6, hook: 0 });
    const left = s.lanes[0]!.pins.length;
    expect(left).toBeGreaterThan(0);
    expect(left).toBe(10 - s.rolls[0]![0]!);
  });
});

describe('letting go', () => {
  it('without a swing keeps the ball', () => {
    let s = stepGame(started(), [{ k: 'grip', lane: 1, aim: 0.3 }]);
    expect(s.lanes[1]!.held).toMatchObject({ aim: 0.3 });
    s = stepGame(s, [{ k: 'drop', lane: 1 }]);
    expect(s.lanes[1]).toMatchObject({ held: null, dropped: true, phase: 'ready' });
  });
});

it('a ball that arrives late ends up exactly where it would have been', () => {
  const run = (late: number) => {
    const sim = new Rollback<GameState, Input>(started(), stepGame, 90);
    sim.advance(10);
    sim.advance(late);
    sim.add({ tick: 10, source: 'phone', seq: 0, data: bowl(0, { power: 0.7, aim: -0.2, hook: 0.4 }) });
    sim.advance(600 - late);
    return sim.state;
  };
  expect(run(80)).toEqual(run(0));
});
