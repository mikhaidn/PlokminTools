import { describe, expect, it } from 'vitest';
import { Rollback } from '../../src/motion/rollback.ts';
import { FIELDS } from './field.ts';
import { bonus, FALL, finished, initialGame, inRush, leaders, placeAt, RISE, seatsIn, SIZE, stepGame, TICKS_PER_SECOND, ticksLeft, type Config, type GameState, type Input, type Kind, type Target } from './game.ts';

const CONFIG: Config = { seconds: 30, shape: 'wide' };
const start = (seats: number[], seed = 1): Input => ({ k: 'start', seats, seed });
const run = (s: GameState, ticks: number, inputs: Input[] = []): GameState => {
  s = stepGame(s, inputs);
  for (let i = 1; i < ticks; i++) s = stepGame(s, []);
  return s;
};
/** Started, and past the countdown. */
const begun = (seats: number[], seed = 1, config = CONFIG) => run(initialGame(config), 3 * TICKS_PER_SECOND + 1, [start(seats, seed)]);
/** The same with one target, up and staying up, and no others on their way. */
const facing = (kind: Kind, seats = [0, 1]): GameState => {
  const s = begun(seats);
  const target: Target = { id: 0, kind, place: 7, x: 0, y: 0, vx: 0, born: s.tick - RISE, until: s.tick + 9999, hit: null };
  return { ...s, targets: [target], nextAt: s.tick + 9999 };
};
const throwAt = (seat: number, x = 0, y = 0, power = 1): Input => ({ k: 'throw', seat, x: x / 8, y: y / 4.5, power });
const LANDED = Math.round(0.5 * TICKS_PER_SECOND);

describe('a game', () => {
  it('counts down, runs for its time, and ends', () => {
    let s = run(initialGame(CONFIG), 1, [start([0, 1])]);
    expect(s.phase).toBe('ready');
    s = run(s, 3 * TICKS_PER_SECOND, [throwAt(0)]);
    expect(s.phase).toBe('playing');
    expect(s.stars).toEqual([]); // too early
    expect(ticksLeft(s)).toBeCloseTo(30 * TICKS_PER_SECOND, -1);
    s = run(s, 21 * TICKS_PER_SECOND);
    expect(inRush(s)).toBe(true);
    s = run(s, 13 * TICKS_PER_SECOND);
    expect(s.phase).toBe('idle');
    expect(finished(s)).toBe(true);
    expect(leaders(s)).toEqual([]); // nobody wins with nothing
    expect(new Set(s.events.map((e) => e.id)).size).toBe(s.events.length);
  });

  it('brings up enough targets for everybody, never two in one place', () => {
    for (const shape of ['wide', 'tall'] as const)
      for (const seats of [[0], [0, 1, 2, 3, 4, 5, 6, 7]]) {
        let s = begun(seats, 7, { seconds: 30, shape });
        const kinds = new Set<Kind>();
        let fewest = Infinity;
        for (let i = 0; i < 28 * TICKS_PER_SECOND; i++) {
          s = stepGame(s, []);
          expect(new Set(s.targets.map((t) => t.place)).size).toBe(s.targets.length);
          for (const t of s.targets) kinds.add(t.kind);
          if (i > 5 * TICKS_PER_SECOND) fewest = Math.min(fewest, s.targets.filter((t) => t.kind !== 'cat').length);
        }
        expect(fewest).toBeGreaterThanOrEqual(seats.length > 1 ? 5 : 1);
        expect([...kinds].sort()).toEqual(['cat', 'daruma', 'ninja', 'round']);
      }
  });

  it('keeps every place inside the courtyard, and apart', () => {
    for (const { w, h, places } of Object.values(FIELDS))
      for (const p of places) {
        expect(Math.abs(p.x) + SIZE.round).toBeLessThanOrEqual(w);
        expect(Math.abs(p.y) + SIZE.round).toBeLessThanOrEqual(h);
        for (const q of places) if (p !== q) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(2 * SIZE.round);
      }
  });

  it('lets somebody join in the middle', () => {
    const s = run(begun([0]), 1, [{ k: 'join', seat: 4 }]);
    expect(seatsIn(s)).toEqual([0, 4]);
    expect(run(s, LANDED, [throwAt(4)]).players[4]!.thrown).toBe(1);
  });
});

describe('a star', () => {
  it('scores by the ring it hits', () => {
    for (const [x, points] of [[0, 3], [0.4, 2], [0.8, 1]] as const) expect(run(facing('round'), LANDED, [throwAt(0, x)]).players[0]!.score).toBe(points);
    expect(run(facing('ninja'), LANDED, [throwAt(0, 0.5)]).players[0]!.score).toBe(3);
    expect(run(facing('daruma'), LANDED, [throwAt(0)]).players[0]!.score).toBe(5);
  });

  it('misses, and ends the streak', () => {
    const s = facing('round');
    const hot = { ...s, players: s.players.map((p) => p && { ...p, streak: 5 }) };
    expect(run(hot, LANDED, [throwAt(0, 3)]).players[0]).toMatchObject({ score: 0, streak: 0 });
    expect(run(hot, LANDED, [throwAt(0)]).players[0]).toMatchObject({ score: 5, streak: 6 });
    expect([2, 3, 6, 20].map(bonus)).toEqual([0, 1, 2, 2]);
  });

  it('loses points on the cat, but nobody goes below nothing', () => {
    const s = facing('cat');
    const rich = { ...s, players: s.players.map((p) => p && { ...p, score: 10, streak: 4 }) };
    expect(run(rich, LANDED, [throwAt(0)]).players[0]).toMatchObject({ score: 7, streak: 0 });
    expect(run(s, LANDED, [throwAt(0)]).players[0]!.score).toBe(0);
  });

  it('gets there first or not at all, and being beaten to it is no miss', () => {
    const s = run(run(facing('round'), 5, [throwAt(1)]), LANDED, [throwAt(0)]);
    expect(s.players[1]).toMatchObject({ score: 3, streak: 1 });
    expect(s.players[0]).toMatchObject({ score: 0, thrown: 1 });
    expect(s.events.at(-1)).toMatchObject({ kind: 'beaten', seat: 0 });
    // A harder flick overtakes.
    const fast = run(run(facing('round'), 5, [throwAt(1, 0, 0, 0)]), LANDED, [throwAt(0, 0, 0, 1)]);
    expect(fast.players[0]!.score).toBe(3);
  });

  it('needs a moment before the next one', () => {
    const s = run(run(facing('round'), 5, [throwAt(0)]), 5, [throwAt(0)]);
    expect(s.players[0]!.thrown).toBe(1);
    expect(run(run(s, 40), 5, [throwAt(0)]).players[0]!.thrown).toBe(2);
  });

  it('still counts when it was thrown just in time, and counts double', () => {
    const s = facing('round');
    const last = { ...s, since: s.tick - 30 * TICKS_PER_SECOND + 5 };
    const after = run(last, LANDED, [throwAt(0)]);
    expect(after.phase).toBe('over');
    expect(after.players[0]!.score).toBe(6);
    expect(run(after, 5, [throwAt(0)]).players[0]!.thrown).toBe(1);
  });

  it('that arrives late is judged by when it was thrown', () => {
    // Seat 1 threw first, but its throw takes 100 ms longer to arrive than seat 0's.
    const from = facing('round');
    const play = (late: number) => {
      const sim = new Rollback(from, stepGame, 90);
      sim.advance(10);
      const first = { tick: 4, source: 'b', seq: 0, data: throwAt(1) };
      if (!late) sim.add(first);
      sim.add({ tick: 8, source: 'a', seq: 0, data: throwAt(0) });
      sim.advance(late);
      if (late) sim.add(first);
      sim.advance(80 - late);
      return sim.state;
    };
    expect(play(0).players[1]!.score).toBe(3);
    expect(play(40)).toEqual(play(0));
    // Even after the wrong star has landed on the screen, nothing else has changed because of it.
    expect(play(40).targets).toHaveLength(1);
    expect(FALL).toBeGreaterThan(90);
  });
});

it('runners cross the whole courtyard', () => {
  let s = begun([0, 1], 3);
  while (!s.targets.some((t) => t.kind === 'ninja')) s = stepGame(s, []);
  const t = s.targets.find((x) => x.kind === 'ninja')!;
  expect(placeAt(t, t.until).x).toBeCloseTo(-t.x, 0);
});

it('the most points win, and a tie is shared', () => {
  const s = begun([0, 1, 5]);
  const scored = (scores: Record<number, number>) => ({ ...s, players: s.players.map((p, n) => p && { ...p, score: scores[n] ?? 0 }) });
  expect(leaders(scored({ 1: 12, 5: 9 }))).toEqual([1]);
  expect(leaders(scored({ 0: 12, 5: 12 }))).toEqual([0, 5]);
});
