import { describe, expect, it } from 'vitest';
import { ENTRANCE, summon } from './bosses.ts';
import { add } from './foes.ts';
import { pilot } from './pilot.ts';
import { DELIVERED, LEVEL_IDS, LINK, MOST_PARCELS, STRIDE } from './rules.ts';
import { couple, joinRun, newRun, step, STILL, type Hand } from './run.ts';
import { gapAt, STAGES } from './stages.ts';
import { dropParcel, ember, type Happening, type Run } from './state.ts';

const MINUTES = 60 * 60;
/** Nobody comes, and nothing is in the way. */
function quiet(seats: readonly number[] = [0]): Run {
  const run = newRun('mail', seats, 1);
  run.next = Infinity;
  run.phase = 'fly';
  for (const e of run.engines) e.mercy = 0;
  return run;
}
const all = (run: Run, hand: Hand) => new Map(run.engines.map((e) => [e.seat, hand]));
function go(run: Run, ticks: number, hand: Hand = STILL): Happening[] {
  const happened: Happening[] = [];
  for (let i = 0; i < ticks; i++) {
    step(run, all(run, hand));
    happened.push(...run.happened);
  }
  return happened;
}

describe('steering', () => {
  it('goes as far as the finger, and does the rest of a fast swipe in the next ticks', () => {
    const run = quiet();
    const [e] = run.engines;
    const x = e!.x;
    go(run, 1, { dx: 40, dy: 0, open: false });
    expect(e!.x).toBeCloseTo(x + STRIDE);
    go(run, 4);
    expect(e!.x).toBeCloseTo(x + 40);
  });
  it('saves nothing up at the edge', () => {
    const run = quiet();
    const [e] = run.engines;
    go(run, 1, { dx: -500, dy: 0, open: false });
    go(run, 8);
    const x = e!.x;
    go(run, 1, { dx: 5, dy: 0, open: false });
    expect(e!.x).toBeCloseTo(x + 5);
  });
  it('pulls its cars along behind it', () => {
    const run = quiet();
    const [e] = run.engines;
    couple(e!, 'lantern');
    couple(e!, 'rocket');
    for (let i = 0; i < 90; i++) step(run, all(run, { dx: Math.cos(i / 9) * 4, dy: Math.sin(i / 7) * 4, open: false }));
    const [a, b] = e!.cars;
    expect(Math.hypot(a!.x - b!.x, a!.y - b!.y)).toBeCloseTo(LINK);
  });
});

describe('parcels', () => {
  const held = (n: number) => {
    const run = quiet();
    run.engines[0]!.parcels = n;
    go(run, 1, { ...STILL, open: true });
    return run;
  };
  it('give something better the longer you wait', () => {
    expect(held(1).engines[0]!.coal).toBe(2);
    expect([2, 3, 4].map((n) => held(n).engines[0]!.cars[0]!.kind)).toEqual(['lantern', 'rocket', 'beam']);
    for (const n of [1, 2, 3, 4, 5]) expect(held(n).engines[0]!.parcels).toBe(0);
  });
  it('with five, blow everything away', () => {
    const run = quiet();
    add(run, 'lamp', 300, 50);
    for (let i = 0; i < 20; i++) ember(run, { x: 300, y: 50 }, i, 0.5);
    run.engines[0]!.parcels = 5;
    go(run, 1, { ...STILL, open: true });
    expect([run.foes.length, run.embers.length]).toEqual([0, 0]);
  });
  it('come to whoever is near, and no more than five', () => {
    const run = quiet();
    const [e] = run.engines;
    for (let i = 0; i < MOST_PARCELS + 1; i++) dropParcel(run, { x: e!.x + 30, y: e!.y });
    go(run, 30);
    expect(e!.parcels).toBe(MOST_PARCELS);
    expect(run.parcels).toEqual([]);
  });
  it('are left by the last of a group, but not when one of them got away', () => {
    const drops = (kill: number) => {
      const run = quiet();
      run.engines[0]!.y = 30;
      run.groups.set(1, 3);
      for (let i = 0; i < 3; i++) {
        const foe = add(run, 'lamp', i < kill ? 300 : -60, 200, { group: 1 });
        if (i < kill) foe.hp = 0.5;
      }
      go(run, 1);
      run.engines[0]!.parcels = 5;
      go(run, 1, { ...STILL, open: true });
      return run.parcels.length;
    };
    expect([drops(3), drops(2)]).toEqual([1, 0]);
  });
  it('are delivered if they are still held at the next stop', () => {
    const run = quiet();
    run.phase = 'boss';
    run.boss = { ...summon(run, 'clock'), hp: 0, t: ENTRANCE + 1 };
    run.engines[0]!.parcels = 3;
    const before = run.score;
    const happened = go(run, 200);
    expect(happened.some((h) => h.k === 'clear')).toBe(true);
    expect(run.delivered).toBe(3);
    expect(run.score - before).toBeGreaterThanOrEqual(3 * DELIVERED);
    go(run, 400);
    expect([run.stage, run.phase]).toEqual([1, 'fly']);
  });
});

describe('being hit', () => {
  const strike = (run: Run) => {
    const e = run.engines[0]!;
    e.mercy = 0;
    ember(run, e, 0, 0);
    go(run, 1);
  };
  it('costs the last car first, and then the engine', () => {
    const run = quiet();
    const [e] = run.engines;
    couple(e!, 'lantern');
    couple(e!, 'beam');
    strike(run);
    expect(e!.cars.map((c) => c.kind)).toEqual(['lantern']);
    strike(run);
    strike(run);
    expect([e!.cars.length, e!.down > 0, run.spare]).toEqual([0, true, 2]);
    go(run, 120);
    expect(e!.down).toBe(0);
  });
  it('ends the run when nobody is in reserve', () => {
    const run = quiet();
    run.spare = 0;
    strike(run);
    expect(run.phase).toBe('over');
  });
  it('with company, only ends it when everybody is off the rails at once', () => {
    const run = quiet([0, 1]);
    run.spare = 0;
    strike(run);
    expect(run.phase).toBe('fly');
    go(run, 620);
    expect(run.engines.map((e) => e.down)).toEqual([0, 0]);
    for (const e of run.engines) {
      e.mercy = 0;
      ember(run, e, 0, 0);
    }
    go(run, 1);
    expect(run.phase).toBe('over');
  });
  it('walls only push on the Milk run', () => {
    for (const [level, out] of [['milk', false], ['mail', true]] as const) {
      const run = newRun(level, [0], 1);
      run.phase = 'fly';
      const [e] = run.engines;
      Object.assign(e!, { mercy: 0, cars: [] });
      go(run, 30, { dx: 0, dy: 12, open: false });
      expect(e!.down !== 0).toBe(out);
    }
  });
});

it('somebody can come in later', () => {
  const run = quiet();
  joinRun(run, 2);
  joinRun(run, 2);
  expect(run.engines.map((e) => e.seat)).toEqual([0, 2]);
});

it('the same seed and the same hands give the same run', () => {
  const play = () => {
    const run = newRun('mail', [0], 42);
    for (let i = 0; i < 2400; i++) step(run, new Map([[0, pilot(run, run.engines[0]!)]]));
    return JSON.stringify([run.score, run.engines, run.foes]);
  };
  expect(play()).toBe(play());
});

it('there is always room between the ground and the ceiling, at high water too', () => {
  for (const stage of STAGES)
    for (let along = 0; along < stage.length + 600; along += 10)
      for (let tick = 0; tick < (stage.tide?.period ?? 1); tick += 50) {
        const { top, bottom } = gapAt(stage, along, tick);
        expect(bottom - top, `${stage.name} at ${along}`).toBeGreaterThan(90);
      }
});

describe('a pilot that looks ahead', () => {
  it.each(LEVEL_IDS)('gets to the end of the line on %s', (level) => {
    const run = newRun(level, [0], 977);
    for (let i = 0; i < 10 * MINUTES && run.phase !== 'done' && run.phase !== 'over'; i++) step(run, new Map([[0, pilot(run, run.engines[0]!)]]));
    expect(run.phase).toBe('done');
  });
  it('does the last stretch with three others as well', () => {
    const run = newRun('mail', [0, 1, 2, 3], 5, STAGES.length - 1);
    let hands = new Map<number, Hand>();
    for (let i = 0; i < 5 * MINUTES && run.phase !== 'done' && run.phase !== 'over'; i++) {
      // Each of them looks around ten times a second, which is plenty.
      hands = new Map(run.engines.map((e) => [e.seat, (i + e.seat) % 6 ? (hands.get(e.seat) ?? STILL) : pilot(run, e)]));
      step(run, hands);
    }
    expect(run.phase).toBe('done');
  });
});
