import { describe, expect, it } from 'vitest';
import { Rollback } from '../../src/motion/rollback.ts';
import { FULL, HEAP, HEXAGON, settled, TRIANGLE } from './fixtures.ts';
import { FLIGHT, HOUSE_AFTER, initialMatch, OVER, READY, speedAt, standing, stepMatch, targetOf, winnersOf, type Input, type Kind, type Match } from './match.ts';
import { coming, POWER, type Table } from './table.ts';

const start = (n: number, kind: Kind = 'person'): Input => ({ k: 'start', kinds: Array.from({ length: n }, () => kind), pace: 'normal', seed: 4 });
function run(m: Match, ticks: number): Match {
  for (; ticks > 0; ticks--) m = stepMatch(m, []);
  return m;
}
const playing = (n: number): Match => run(stepMatch(initialMatch(), [start(n)]), READY + 1);
/** Puts these tables there, by player. */
const put = (m: Match, tables: Record<number, Table>): Match => ({ ...m, sides: m.sides.map((s, p) => (tables[p] ? { ...s, table: tables[p] } : s)) });
const LOST = settled(FULL);

describe('a match', () => {
  it('starts with everybody ready, and with the same balls', () => {
    const m = stepMatch(initialMatch(), [start(3)]);
    expect(m).toMatchObject({ phase: 'ready' });
    expect(new Set(m.sides.map((s) => JSON.stringify(s.table)))).toHaveLength(1);
    const act = (k: Input) => stepMatch(m, [k]).sides[0]!.table;
    // A thumb that is already down counts. Anything else is too early.
    expect(act({ k: 'act', player: 0, act: { do: 'drop' } }).phase).toBe('falling');
    expect(act({ k: 'act', player: 0, act: { do: 'soft', on: true } }).soft).toBe(true);
    expect(playing(3).phase).toBe('play');
  });
  it('gets faster, up to a point', () => {
    expect(speedAt('normal', 7200)).toBeGreaterThan(speedAt('normal', 0));
    expect(speedAt('quick', 0)).toBeGreaterThan(speedAt('easy', 0));
    expect(speedAt('quick', 1e9)).toBe(speedAt('quick', 2e9));
  });
  it('is over once one is left, and is still there to look at', () => {
    let m = stepMatch(put(playing(3), { 1: LOST }), []);
    expect(m).toMatchObject({ phase: 'play' });
    expect(m.sides.map((s) => s.place)).toEqual([null, 3, null]);
    m = stepMatch(put(m, { 0: LOST }), []);
    expect(m).toMatchObject({ phase: 'over' });
    expect(m.sides.map((s) => s.place)).toEqual([2, 3, 1]);
    expect(winnersOf(m)).toEqual([2]);
    m = run(m, OVER);
    expect(m).toMatchObject({ phase: 'idle' });
    expect(m.sides).toHaveLength(3);
  });
  it('is a tie when the last ones go down together', () => {
    const m = stepMatch(put(playing(2), { 0: LOST, 1: LOST }), []);
    expect(m.phase).toBe('over');
    expect(winnersOf(m)).toEqual([0, 1]);
  });
  it('alone goes on until the table is full, and nobody won', () => {
    expect(run(playing(1), 10).phase).toBe('play');
    const m = stepMatch(put(playing(1), { 0: LOST }), []);
    expect(m.phase).toBe('over');
    expect(winnersOf(m)).toEqual([]);
  });
});

describe('attacks', () => {
  it('go around the room, past whoever is out', () => {
    let m = playing(4);
    const hit: number[] = [];
    for (let n = 0; n < 4; n++) {
      if (n === 2) m = stepMatch(put(m, { 3: LOST }), []);
      const before = m.sides.map((s) => coming(s.table));
      m = stepMatch(put(m, { 0: settled(TRIANGLE) }), []);
      hit.push(m.sides.findIndex((s, p) => coming(s.table) > before[p]!));
    }
    expect(hit).toEqual([1, 2, 1, 2]);
    expect(targetOf(m, 1)).toBe(2);
  });
  it('are on their way for a moment, and a hexagon also brings the switch', () => {
    const before = playing(2);
    const m = stepMatch(put(before, { 0: settled(HEXAGON) }), []);
    expect(m.sides[1]!.table.due).toEqual([{ balls: POWER.hexagon, trick: true, at: m.tick + FLIGHT }]);
    expect(m.events.find((e) => e.kind === 'attack')).toMatchObject({ player: 0, to: 1, balls: POWER.hexagon });
  });
  it('need a shape, and somebody to go to', () => {
    expect(coming(stepMatch(put(playing(2), { 0: settled(HEAP) }), []).sides[1]!.table)).toBe(0);
    const alone = stepMatch(put(playing(1), { 0: settled(TRIANGLE) }), []);
    expect(alone.events.find((e) => e.kind === 'attack')).toMatchObject({ to: null });
  });
  it('come from the house for everybody once it gets late, but not for somebody alone', () => {
    const late = (n: number) => stepMatch({ ...playing(n), clock: HOUSE_AFTER - 1 }, []);
    expect(late(2).sides.map((s) => coming(s.table))).toEqual([3, 3]);
    expect(late(1).sides.map((s) => coming(s.table))).toEqual([0]);
  });
});

it('comes out the same when a phone’s moves arrive late', () => {
  const act = (player: number, by: number): Input => ({ k: 'act', player, act: { do: 'shift', by } });
  const drop = (player: number): Input => ({ k: 'act', player, act: { do: 'drop' } });
  const moves = [[130, act(0, -3)], [131, drop(1)], [140, drop(0)], [170, act(1, 5)], [172, drop(1)], [190, act(0, 2)]] as const;
  const play = (late: number) => {
    const sim = new Rollback<Match, Input>(initialMatch(), stepMatch, 30);
    sim.add({ tick: 0, source: 'screen', seq: 0, data: start(2) });
    for (let now = 0; now < 260; now++) {
      moves.forEach(([tick, data], seq) => tick + late === now && sim.add({ tick, source: 'phone', seq, data }));
      sim.advance();
    }
    return sim.state;
  };
  expect(play(17)).toEqual(play(0));
  expect(standing(play(0))).toEqual([0, 1]);
});
