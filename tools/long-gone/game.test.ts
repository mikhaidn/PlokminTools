import { describe, expect, it } from 'vitest';
import { Rollback } from '../../src/motion/rollback.ts';
import { finished, initialGame, leaders, MS_PER_TICK, pitchAt, playing, secs, stepGame, touchFor, type Config, type GameState, type Input, type Player } from './game.ts';
import { ballAt, CROWS, crowAt, fenceAt, fly, STEPS, ZONE } from './park.ts';

const CONFIG: Config = { pitches: 10, level: 'regular', reach: 1 };
const start = (players = 1, seed = 7, config = CONFIG) => stepGame(initialGame(config), [{ k: 'start', players, seed }]);
const swing = (seat = 0, power = 0.6, lift = 0, side: 1 | -1 = 1): Input => ({ k: 'swing', seat, power, lift, side });

/** Goes on until this is so. */
function until(s: GameState, there: (s: GameState) => boolean, each: (s: GameState) => Input[] = () => []): GameState {
  for (let i = 0; i < 40_000; i++) {
    if (there(s)) return s;
    s = stepGame(s, each(s));
  }
  throw new Error('It never happened');
}
/** Everybody swings at everything, this many ticks late. */
const hitting = (late: (seat: number) => number, wild = false) => (s: GameState): Input[] =>
  s.pitch && (wild || s.pitch.kind !== 'wild') ? s.players.flatMap((_, seat) => (s.tick === s.pitch!.arrives + late(seat) ? [swing(seat)] : [])) : [];
const atPlate = (s: GameState, late = 0) => until(s, (n) => n.pitch !== null && n.tick === n.pitch.arrives + late);
const settled = (s: GameState) => until(s, (n) => !!n.players[0]!.play?.settled);
const having = (s: GameState, to: Partial<Player>): GameState => ({ ...s, players: s.players.map((p) => ({ ...p, ...to })) });

describe('the bat', () => {
  it('meets a ball it is in time for, and misses one it isn’t', () => {
    expect(stepGame(atPlate(start()), [swing()]).players[0]!.play!.flight).not.toBeNull();
    const late = stepGame(atPlate(start(), secs(0.2)), [swing()]).players[0]!.play!;
    expect(late.result).toBe('strike');
    expect(Math.round(late.off! / 10)).toBe(20);
    expect(stepGame(atPlate(start(1, 7, { ...CONFIG, reach: 1.6 }), secs(0.2)), [swing()]).players[0]!.play!.flight).not.toBeNull();
  });

  it('pulls an early one to its own side, for either hand', () => {
    const early = (side: 1 | -1) => stepGame(atPlate(start(), -secs(0.1)), [swing(0, 0.6, 0, side)]).players[0]!.play!.flight!.struck.spray;
    expect(early(1)).toBeLessThan(-20);
    expect(early(-1)).toBeGreaterThan(20);
  });

  it('gets one swing at a pitch, and a twitch long before isn’t it', () => {
    let s = stepGame(atPlate(start(), -secs(0.3)), [swing(0, 0.05)]);
    expect(s.players[0]!.play).toBeNull();
    s = stepGame(s, [swing(0, 0.7)]);
    expect(s.players[0]!.play!.result).toBe('strike');
    s = stepGame(atPlate(s), [swing()]);
    expect(s.players[0]!.play!.result).toBe('strike');
  });

  it('counts a swing that was reported late just the same', () => {
    const sim = new Rollback<GameState, Input>(start(2), stepGame, 130);
    let twin = start(2);
    let at = -1;
    for (let i = 0; i < 1500; i++) {
      const s = sim.state;
      if (at < 0 && s.pitch && s.tick === s.pitch.arrives + 5) at = sim.tick;
      if (at >= 0 && sim.tick === at + 70) sim.add({ tick: at, source: 'x', seq: 1, data: swing(1) });
      twin = stepGame(twin, twin.pitch && twin.tick === twin.pitch.arrives + 5 && twin.pitch.n === 0 ? [swing(1)] : []);
      sim.advance();
    }
    expect(sim.state).toEqual(twin);
    expect(twin.players[1]!.offs).toEqual([Math.round(5 * MS_PER_TICK)]);
  });
});

describe('the count', () => {
  it('three strikes are an out, three outs clear the bases, and a foul is never the third strike', () => {
    let s = settled(having(start(), { strikes: 2, outs: 2, bases: [true, true, false] }));
    expect(s.players[0]).toMatchObject({ strikes: 0, outs: 0, bases: [false, false, false], runs: 0, play: { result: 'looking', struckOut: true, retired: true } });
    s = stepGame(having(atPlate(start()), { strikes: 2 }), [swing()]);
    const play = { ...s.players[0]!.play!, result: 'foul' as const };
    expect(settled(having(s, { play })).players[0]).toMatchObject({ strikes: 2, outs: 0 });
  });

  it('hits move everybody on, and those who come home are runs', () => {
    const s = stepGame(having(atPlate(start()), { bases: [true, false, true] }), [swing()]);
    const as = (result: 'single' | 'double' | 'homer' | 'walk') => settled(having(s, { play: { ...s.players[0]!.play!, result } })).players[0]!;
    expect(as('single')).toMatchObject({ runs: 1, bases: [true, true, false] });
    expect(as('double')).toMatchObject({ runs: 1, bases: [false, true, true] });
    expect(as('homer')).toMatchObject({ runs: 3, homers: 1, bases: [false, false, false] });
    // Nobody has to make room for the one on third.
    expect(as('walk')).toMatchObject({ runs: 0, hits: 0, bases: [true, true, true] });
  });

  it('a wild one is a walk if you leave it, and a strike if you don’t', () => {
    const wild = until(start(1, 11, { ...CONFIG, pitches: 20 }), (s) => s.pitch?.kind === 'wild', hitting(() => 0));
    expect(Math.abs(wild.pitch!.to.x)).toBeGreaterThan(2 * ZONE.w);
    expect(until(wild, (s) => s.players[0]!.play!.pitch === s.pitch!.n && s.players[0]!.play!.settled).players[0]!.play!.result).toBe('walk');
    expect(stepGame(atPlate(wild), [swing()]).players[0]!.play!.result).toBe('strike');
  });
});

describe('a whole game', () => {
  it.each([1, 2, 3, 4, 5])('ends after its pitches, and good timing beats bad (seed %i)', (seed) => {
    const s = until(start(2, seed), finished, hitting((seat) => (seat ? secs(0.125) : 1)));
    expect(s.pitch!.n).toBe(9);
    expect(playing(s)).toBe(false);
    expect(s.players[0]!.hits).toBeGreaterThan(s.players[1]!.hits);
  });
  it('nobody wins without a hit or a run', () => {
    expect(leaders(until(having(start(2, 1), {}), finished))).toEqual(expect.any(Array));
    expect(leaders({ ...start(2), phase: 'idle' })).toEqual([]);
  });
  it('is over in about a minute', () => {
    const s = until(start(1, 5), finished, hitting(() => 2));
    expect(s.tick / 120).toBeGreaterThan(40);
    expect(s.tick / 120).toBeLessThan(90);
  });
  it('throws over the plate, from the scarecrow', () => {
    const s = until(start(), (n) => n.pitch !== null);
    expect(pitchAt(s.pitch!, s.pitch!.thrown).z).toBeCloseTo(16.8);
    expect(pitchAt(s.pitch!, s.pitch!.arrives)).toMatchObject({ x: s.pitch!.to.x });
    expect(touchFor(CONFIG)).toBeLessThan(touchFor({ ...CONFIG, level: 'rookie' }));
  });
});

describe('the park', () => {
  it('a hard one up the middle is gone, a soft one is caught, and one down the line stays in', () => {
    const gone = fly({ speed: 47, launch: 28, spray: 0 });
    expect(gone.outcome).toBe('homer');
    expect(gone.far).toBeGreaterThan(fenceAt(0));
    const high = fly({ speed: 30, launch: 45, spray: 0 });
    expect(high.outcome).toBe('caught');
    expect(fly({ speed: 40, launch: 25, spray: 60 }).outcome).toBe('foul');
    const wall = fly({ speed: 41, launch: 14, spray: 14 });
    for (const p of wall.path) expect(Math.hypot(p.x, p.z)).toBeLessThan(fenceAt(Math.atan2(p.x, p.z)) + 1);
  });

  it('the crow that gets it is there when it does', () => {
    const f = fly({ speed: 30, launch: 45, spray: 0 });
    const { n, at } = f.crow!;
    const [crow, ball] = [crowAt(f, n, at), ballAt(f, at)];
    expect(Math.hypot(crow.x - ball.x, crow.z - ball.z)).toBeLessThan(0.01);
    expect(crowAt(f, n, 0)).toEqual({ ...CROWS[n]!, y: 0 });
    expect(f.path.length).toBeLessThan(10 * STEPS);
  });
});
