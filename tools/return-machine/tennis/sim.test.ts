import { describe, expect, it } from 'vitest';
import { Rollback } from '../../../src/motion/rollback.ts';
import { aim, COURT, landing } from './physics.ts';
import { initialState, LEVELS, MS_PER_TICK, planServe, SET_SIZE, step, summarise, SWING_LEAD, type Config, type Input, type Level, type Result, type Side, type SimState } from './sim.ts';

const base: Config = { level: 'rally', spin: 'flat', place: 'wide', hand: 'right', game: 'return', players: 1, racket: 'swung' };
type SwingInput = Extract<Input, { k: 'swing' }>;

/** Plays the first ball of a set, with an optional swing `ms` from the ideal moment. */
function firstBall(config: Partial<Config> = {}, swing?: { ms: number; power?: number; lift?: number; curve?: number; stance?: Side }): { result: Result; idealTick: number; input?: SwingInput } {
  const run = (input?: SwingInput) => {
    let s = initialState(5, { ...base, ...config });
    let idealTick = 0;
    for (let t = 0; !s.results.length; t++) {
      if (t > 2000) throw new Error('The ball never came to rest');
      const inputs: Input[] = t === 0 ? [{ k: 'start' }] : [];
      if (t === 10 && swing?.stance) inputs.push({ k: 'stance', player: 0, side: swing.stance });
      if (input && t === Math.floor(input.peak) - SWING_LEAD) inputs.push(input);
      s = step(s, inputs);
      idealTick ||= s.serve?.arrives.tick ?? 0;
    }
    return { result: s.results[0]!, idealTick };
  };
  const { idealTick, result } = run();
  if (!swing) return { idealTick, result };
  const input: SwingInput = { k: 'swing', player: 0, peak: idealTick + swing.ms / MS_PER_TICK, power: swing.power ?? 0.6, lift: swing.lift ?? 0, curve: swing.curve ?? 0 };
  return { ...run(input), input };
}

describe('serves', () => {
  it('always land in the correct service box, over the net', () => {
    for (const level of ['rally', 'club', 'tour'] as const) {
      for (const spin of ['flat', 'kick', 'slice'] as const) {
        for (const place of ['wide', 'body', 't'] as const) {
          for (let n = 1; n <= 8; n++) {
            const { ball, serve } = planServe(n * 977, { ...base, level, spin, place }, n);
            const { at, overNet } = landing(ball);
            const where = `${level} ${spin} ${place} #${n}`;
            expect(overNet, where).toBeGreaterThan(0);
            expect(at.z, where).toBeGreaterThan(0);
            expect(at.z, where).toBeLessThan(COURT.serviceLine);
            expect(at.x * serve.court, where).toBeGreaterThan(0);
            expect(Math.abs(at.x), where).toBeLessThan(COURT.halfWidth);
          }
        }
      }
    }
  });
});

describe('returns', () => {
  it('a well-timed swing goes back in on every level', () => {
    for (const level of Object.keys(LEVELS) as Level[]) {
      const { result } = firstBall({ level }, { ms: 0 });
      expect(result.points, level).toBeGreaterThan(0);
      expect(result.timing).toBeCloseTo(0, 1);
    }
  });

  it('early pulls across the court and late goes down the line, mirrored on the other side', () => {
    const x = (ms: number, place: Config['place']) => firstBall({ place }, { ms }).result.landed!.x;
    // Wide in the right-hand court reaches the returner on their right; down the T, on their left.
    expect(x(-60, 'wide')).toBeLessThan(-1);
    expect(x(60, 'wide')).toBeGreaterThan(1);
    expect(x(-60, 't')).toBeGreaterThan(1);
    expect(x(60, 't')).toBeLessThan(-1);
  });

  it('topspin keeps a full-blooded swing in that would otherwise fly long', () => {
    expect(firstBall({}, { ms: 0, power: 1, lift: 0 }).result.outcome).toBe('out');
    expect(firstBall({}, { ms: 0, power: 1, lift: 0.7 }).result.points).toBeGreaterThan(0);
  });

  it('holding the racket on the other side mirrors the aim', () => {
    const x = (stance: Side) => firstBall({}, { ms: -60, stance }).result.landed!.x;
    expect(x(1)).toBeLessThan(-1);
    expect(x(-1)).toBeGreaterThan(1);
  });

  it('curve bends the ball the way the wrist rolled, and says so', () => {
    const shot = (curve: number) => firstBall({}, { ms: 0, power: 0.4, curve }).result;
    const straight = shot(0).landed!.x;
    expect(shot(-1).landed!.x).toBeLessThan(straight - 0.7);
    expect(shot(1).landed!.x).toBeGreaterThan(straight + 0.7);
    expect(shot(1).spin).toBe('curving right');
  });

  it('misses explain themselves', () => {
    expect(firstBall().result).toMatchObject({ outcome: 'miss', timing: null, points: 0 });
    const early = firstBall({}, { ms: -260 }).result;
    expect(early.outcome).toBe('miss');
    expect(early.timing).toBeCloseTo(-260, 0);
    const late = firstBall({}, { ms: 220 }).result;
    expect(late.outcome).toBe('miss');
    expect(late.timing).toBeCloseTo(220, 0);
  });
});

describe('with rollback', () => {
  const play = (input: SwingInput, delayTicks: number): SimState => {
    const r = new Rollback<SimState, Input>(initialState(5, base), step, 90);
    r.add({ tick: 0, source: 'screen', seq: 0, data: { k: 'start' } });
    const arrives = Math.ceil(input.peak) + delayTicks;
    r.advance(arrives);
    expect(r.add({ tick: Math.floor(input.peak) - SWING_LEAD, source: 'phone', seq: 0, data: input })).toBe('ok');
    r.advance(1500 - arrives);
    return r.state;
  };

  it('a swing that arrives 300 ms late plays exactly like one that was instant', () => {
    const { input } = firstBall({}, { ms: 30 });
    const instant = play(input!, 0);
    expect(instant.results[0]!.points).toBeGreaterThan(0);
    expect(play(input!, 36)).toEqual(instant);
  });
});

describe('a set', () => {
  it('is ten balls from alternating courts, then stops', () => {
    let s = step(initialState(1, base), [{ k: 'start' }]);
    const courts: number[] = [];
    for (let t = 0; t < 20_000 && s.phase !== 'idle'; t++) {
      s = step(s, []);
      if (s.serve && courts.length < s.number) courts.push(s.serve.court);
    }
    expect(s.phase).toBe('idle');
    expect(s.results).toHaveLength(SET_SIZE);
    expect(courts).toEqual([1, -1, 1, -1, 1, -1, 1, -1, 1, -1]);
  });

  it('adds up', () => {
    const r = (points: number, timing: number | null, kmh = 90): Result => ({ serve: 1, outcome: points ? 'in' : 'miss', points, timing, kmh, landed: null, spin: '' });
    expect(summarise([r(1, 10), r(3, 20, 120), r(0, null, 0), r(1, 60)])).toEqual({ points: 5, returned: 3, streak: 1, bestStreak: 2, fastest: 120, timing: 20 });
    expect(summarise([])).toMatchObject({ points: 0, fastest: 0, timing: null });
  });
});

describe('aim', () => {
  it('lands spinning shots on their target', () => {
    for (const [topspin, sidespin] of [[0, 0], [45, 0], [-25, 0], [10, 28]] as const) {
      const { at } = landing(aim({ from: { x: 2, y: 1, z: 12 }, to: { x: -2.5, z: -9 }, speed: 30, topspin, sidespin }));
      expect(at.x).toBeCloseTo(-2.5, 0);
      expect(at.z).toBeCloseTo(-9, 0);
    }
  });
});
