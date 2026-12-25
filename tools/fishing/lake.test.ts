import { describe, expect, it } from 'vitest';
import { Rollback } from '../../src/motion/rollback.ts';
import { SPECIES } from './fish.ts';
import { BITE, extraTime, finished, FURTHEST, initialLake, landing, placeOf, ranking, READY, shore, stepLake, ticksLeft, TICKS_PER_SECOND, type Input, type LakeState } from './lake.ts';

const run = (s: LakeState, ticks: number, each?: (s: LakeState) => Input[]): LakeState => {
  for (let i = 0; i < ticks; i++) s = stepLake(s, each?.(s) ?? []);
  return s;
};
const begin = (players = 1, seed = 1, minutes: 1 | 2 | 3 = 1) => run(stepLake(initialLake({ minutes }), [{ k: 'start', players, seed }]), READY + 1);

/** Somebody sensible: casts at a fish, pulls when it bites, and lets it run. */
function angler(seat: number, winds: (l: LakeState['lines'][number]) => number, leans = false) {
  return (s: LakeState): Input[] => {
    const line = s.lines[seat]!;
    if (line.phase === 'in') {
      const from = placeOf(seat, s.lines.length);
      const near = s.fish.filter((f) => f.after === null).map((f) => ({ x: f.x - from, z: f.z })).filter((f) => Math.abs(Math.atan2(f.x, f.z)) < 0.5);
      const f = near[s.tick % (near.length || 1)];
      return f ? [{ k: 'cast', seat, power: (Math.hypot(f.x, f.z) - 5) / (FURTHEST - 5), aim: Math.atan2(f.x, f.z) / 0.56 }] : [];
    }
    if (line.phase === 'bite') return [{ k: 'pull', seat }];
    const turns = line.phase === 'fight' ? winds(line) / TICKS_PER_SECOND : 0;
    return [...(turns ? [{ k: 'reel', seat, turns } as const] : []), ...(leans && line.run !== null && line.lean !== -line.run ? [{ k: 'lean', seat, way: -line.run as 1 | -1 } as const] : [])];
  };
}
const careful = (l: LakeState['lines'][number]) => (l.run === null ? 2.5 : 0);
const count = (s: LakeState, ticks: number, each: (s: LakeState) => Input[]) => {
  const seen = new Map<string, string>();
  s = run(s, ticks, (s) => {
    for (const e of s.events) seen.set(e.id, e.kind);
    return each(s);
  });
  const kinds = [...seen.values()];
  return { s, of: (kind: string) => kinds.filter((k) => k === kind).length };
};

describe('casting', () => {
  it('lands further out with more power, to the side it was aimed, and in the lake', () => {
    expect(landing(0, { power: 0, aim: 0 })).toEqual({ x: 0, z: 5 });
    expect(landing(0, { power: 1, aim: 0 }).z).toBe(FURTHEST);
    expect(landing(0, { power: 0.5, aim: -1 }).x).toBeLessThan(-5);
    const edge = landing(7.7, { power: 0.4, aim: 1 });
    expect(edge.x).toBeLessThanOrEqual(shore(edge.z));
  });
  it('waits for the start, and for the line to be in', () => {
    const cast: Input = { k: 'cast', seat: 0, power: 0.5, aim: 0 };
    const early = stepLake(stepLake(initialLake({ minutes: 1 }), [{ k: 'start', players: 1, seed: 1 }]), [cast]);
    expect(early.lines[0]!.phase).toBe('in');
    const s = stepLake(begin(), [cast]);
    expect(s.lines[0]!.phase).toBe('air');
    expect(stepLake(s, [{ ...cast, aim: 1 }]).lines[0]!.x).toBe(s.lines[0]!.x);
  });
  it('can be wound back in empty, then cast again', () => {
    let s = run(stepLake({ ...begin(), fish: [] }, [{ k: 'cast', seat: 0, power: 1, aim: 0.3 }]), 90);
    expect(s.lines[0]!.phase).toBe('out');
    s = run(s, 240, () => [{ k: 'reel', seat: 0, turns: 3 / 60 }]);
    expect(s.lines[0]).toMatchObject({ phase: 'in', lost: null });
  });
});

describe('a bite', () => {
  /** The first bite, for somebody who only waits. */
  const bitten = (seed = 1) => {
    let s = begin(1, seed);
    const wait = angler(0, () => 0);
    for (let i = 0; i < 60 * 40 && s.lines[0]!.phase !== 'bite'; i++) s = stepLake(s, wait(s));
    expect(s.lines[0]!.phase).toBe('bite');
    return s;
  };
  it('hooks when the rod is pulled up or the reel is wound', () => {
    expect(stepLake(bitten(), [{ k: 'pull', seat: 0 }]).lines[0]!.phase).toBe('fight');
    expect(stepLake(bitten(), [{ k: 'reel', seat: 0, turns: 0.1 }]).lines[0]!.phase).toBe('fight');
  });
  it('is missed by somebody who does nothing', () => {
    const s = run(bitten(), BITE + 1);
    expect(s.lines[0]).toMatchObject({ phase: 'out', lost: 'missed', fish: null });
  });
  it('never has two fish on one line, or one fish on two', () => {
    run(begin(8, 3), 60 * 40, (s) => {
      const after = s.fish.filter((f) => f.after !== null);
      expect(new Set(after.map((f) => f.after)).size).toBe(after.length);
      for (const f of after) expect(s.lines[f.after!]!.fish).toBe(f.id);
      return s.lines.flatMap((_, seat) => angler(seat, careful)(s));
    });
  });
});

describe('landing fish', () => {
  const games = (winds: Parameters<typeof angler>[1], leans = false) =>
    [1, 2, 3, 4, 5, 6].map((seed) => count(begin(1, seed, 2), 60 * 120, angler(0, winds, leans))).reduce(
      (sum, g) => ({ land: sum.land + g.of('land'), snap: sum.snap + g.of('snap'), loose: sum.loose + g.of('loose') }),
      { land: 0, snap: 0, loose: 0 },
    );
  it('rewards winding while the fish rests and stopping while it runs', () => {
    const good = games(careful);
    // Several fish in two minutes, and the line hardly ever snaps.
    expect(good.land / 6).toBeGreaterThan(5);
    expect(good.land / 6).toBeLessThan(16);
    expect(good.snap).toBeLessThan(good.land / 8);
  });
  it('snaps the line of somebody who never stops winding', () => {
    const rough = games(() => 4);
    expect(rough.snap).toBeGreaterThan(rough.land / 4);
  });
  it('goes quicker for somebody who leans against it', () => {
    expect(games(careful, true).land).toBeGreaterThanOrEqual(games(careful).land);
  });
  it('lets a fish go that nobody winds in', () => {
    expect(games(() => 0).loose).toBeGreaterThan(5);
  });
});

it('brings one very big fish, and ends when the time is up', () => {
  const { s, of } = count(begin(2, 5), 60 * 75, (s) => [...angler(0, careful)(s), ...angler(1, careful)(s)]);
  expect(of('legend')).toBe(1);
  expect(of('end')).toBe(1);
  expect(finished(s)).toBe(true);
  const [first, second] = ranking(s);
  expect(first!.total).toBeGreaterThanOrEqual(second!.total);
  expect(first!.total).toBeGreaterThan(0);
});

it('gives whoever has a fish on when the time is up a little longer', () => {
  let s = begin();
  const fish = s.fish[0]!;
  s = { ...s, tick: s.since + 3600, fish: [{ ...fish, after: 0 }], lines: [{ ...s.lines[0]!, phase: 'fight', fish: fish.id, x: 0, z: 8, woundAt: s.since + 3600, until: 1e9 }] };
  s = run(s, 60);
  expect(ticksLeft(s)).toBe(0);
  expect(extraTime(s)).toBe(true);
  s = run(s, 600, () => [{ k: 'reel', seat: 0, turns: 2 / 60 }]);
  expect(s.lines[0]!.catches).toHaveLength(1);
  expect(['over', 'idle']).toContain(s.phase);
});

it('lets somebody join in the middle', () => {
  const s = stepLake(begin(2), [{ k: 'join', seat: 3 }]);
  expect(s.lines).toHaveLength(4);
  expect(placeOf(0, 4)).toBe(-placeOf(3, 4));
});

it('comes out the same when moves arrive late', () => {
  const start: Input = { k: 'start', players: 2, seed: 9 };
  const moves: { tick: number; data: Input }[] = [];
  let s = stepLake(initialLake({ minutes: 1 }), [start]);
  for (let t = 1; t < 2400; t++) {
    const now = s.phase === 'fishing' ? [...angler(0, careful)(s), ...angler(1, careful, true)(s)] : [];
    moves.push(...now.map((data) => ({ tick: t, data })));
    s = stepLake(s, now);
  }
  const late = new Rollback<LakeState, Input>(initialLake({ minutes: 1 }), stepLake, 45);
  late.add({ tick: 0, source: 'screen', seq: 0, data: start });
  let seq = 0;
  while (late.tick < 2400) {
    late.advance();
    while (moves[seq] && moves[seq]!.tick + (seq % 20) <= late.tick) {
      late.add({ tick: moves[seq]!.tick, source: 'phone', seq, data: moves[seq]!.data });
      seq++;
    }
  }
  for (; seq < moves.length; seq++) late.add({ tick: moves[seq]!.tick, source: 'phone', seq, data: moves[seq]!.data });
  expect(late.replayed).toBeGreaterThan(100);
  expect(late.state).toEqual(s);
});

it('has a size, a home and a share for every fish', () => {
  expect(Object.values(SPECIES).reduce((sum, k) => sum + k.common, 0)).toBeCloseTo(1);
  for (const k of Object.values(SPECIES)) expect(k.far[1]).toBeLessThanOrEqual(FURTHEST);
});
