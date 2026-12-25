import { describe, expect, it } from 'vitest';
import { Rollback } from '../../../src/motion/rollback.ts';
import { initialGame, stepGame, type GameState } from './game.ts';
import { MS_PER_TICK, SWING_LEAD, type Config, type Input, type Side, type Swing } from './sim.ts';
import { aimOffWall, LIVES, move, outcome, stepWall, WIN_AT, type WallState } from './wall.ts';

const duo: Config = { game: 'wall', players: 2, racket: 'swung', level: 'rally', spin: 'mix', place: 'mix', hand: 'right' };
const flat: Omit<Swing, 'peak'> = { power: 0.5, lift: 0, curve: 0 };
type Plan = Omit<Swing, 'peak'> & { ms?: number };

/** Plays a match, asking `plan` how each ball is hit (null = leave it). */
function play(config: Config, plan: (s: WallState) => Plan | null, until: (s: WallState) => boolean = (s) => s.phase === 'idle'): WallState {
  let s = stepWall(initialGame(7, config) as WallState, [{ k: 'start' }]);
  let seen: number | null = null;
  let swing: Extract<Input, { k: 'swing' }> | null = null;
  for (let t = 0; t < 100_000 && !until(s); t++) {
    if (s.arrival && s.arrival.tick !== seen) {
      seen = s.arrival.tick;
      const p = plan(s);
      swing = p && { k: 'swing', player: s.turn, peak: seen + (p.ms ?? 0) / MS_PER_TICK, power: p.power, lift: p.lift, curve: p.curve };
    }
    const due = swing && s.tick >= Math.floor(swing.peak) - SWING_LEAD;
    s = stepWall(s, due ? [swing!] : []);
    if (due) swing = null;
  }
  return s;
}

/** The first hit of a match, as a ball just off the racket. */
const firstHit = (shot: Plan) => outcome(play(duo, () => shot, (s) => s.shots === 1).ball!);

describe('shots', () => {
  it('well-timed ones are always good, whatever the pace, power and spin', () => {
    for (const level of ['rally', 'club', 'tour'] as const) {
      for (const power of [0, 0.5, 1]) {
        for (const lift of [-1, 0, 1]) {
          const s = play({ ...duo, level }, () => ({ power, lift, curve: 0 }), (g) => g.shots === 1);
          expect(outcome(s.ball!).fault, `${level} ${power} ${lift}`).toBeNull();
        }
      }
    }
  });

  it('backspin drops short, topspin goes deep', () => {
    const z = (lift: number) => firstHit({ ...flat, power: 0.3, lift }).at.z;
    expect(z(-0.8)).toBeLessThan(z(0) - 1.5);
    expect(z(0.8)).toBeGreaterThan(z(0));
  });

  it('curve carries on bending the same way after the wall', () => {
    const path = (curve: number) => firstHit({ ...flat, curve });
    const [left, straight, right] = [path(-1), path(0), path(1)];
    expect(left.wall!.x).toBeLessThan(straight.wall!.x);
    expect(left.at.x).toBeLessThan(straight.at.x - 0.6);
    expect(right.at.x).toBeGreaterThan(straight.at.x + 0.6);
  });

  it('the wall mirrors spin, so backspin stays backspin', () => {
    const before = aimOffWall({ x: 0, y: 1, z: 8 }, { x: 0, z: 4 }, 18, -20);
    let b = before;
    for (let m = move(b); ; m = move(b)) {
      b = m.ball;
      if (m.touched === 'wall') break;
    }
    expect(b.v.z).toBeGreaterThan(0);
    expect(Math.sign(b.w.x)).toBe(-Math.sign(before.w.x));
  });
});

describe('a match', () => {
  it('alternates hits, and a player who never misses wins to seven', () => {
    const hitters: number[] = [];
    const s = play(duo, (g) => {
      hitters.push(g.turn);
      return g.turn === 0 ? flat : null; // player 2 never swings
    });
    expect(s.score).toEqual([WIN_AT, 0]);
    expect(s.end).toMatchObject({ player: 1, fault: 'no-swing' });
    expect(new Set(hitters)).toEqual(new Set([0, 1]));
  });

  it('keeps a rally of good shots going', () => {
    expect(play(duo, () => flat, (s) => s.shots === 20 || s.phase === 'over').shots).toBe(20);
  });

  it('blames whoever hit a bad ball, not the next player', () => {
    const s = play(duo, () => ({ ...flat, ms: -140 }), (g) => g.phase === 'over');
    expect(s.end).toMatchObject({ player: 0, fault: 'low' });
    expect(s.score).toEqual([0, 1]);
  });

  it('solo ends after three misses', () => {
    let n = 0;
    const s = play({ ...duo, players: 1 }, () => (++n % 4 ? flat : null));
    expect(s.score[1]).toBe(LIVES);
    expect(s.longest).toBe(3);
  });

  it('puts the player beside the ball on the side they hold the racket', () => {
    const stand = (side: Side) => {
      let s = stepWall(initialGame(7, duo) as WallState, [{ k: 'start' }, { k: 'stance', player: 0, side }]);
      while (!s.arrival) s = stepWall(s, []);
      return s.players[0].to.x - s.arrival.at.x;
    };
    expect(stand(1)).toBeLessThan(0); // ball on their right
    expect(stand(-1)).toBeGreaterThan(0);
  });
});

describe('practice', () => {
  const alone: Config = { ...duo, game: 'practice', players: 1 };

  it('never ends, however many are missed', () => {
    let lost = 0;
    let n = 0;
    const s = play(alone, () => (++n % 3 ? flat : null), (g) => (g.phase === 'over' && g.ball !== null && g.tick === g.since ? ++lost > 12 : false) || g.phase === 'idle');
    expect(lost).toBe(13);
    expect(s.phase).toBe('over');
  });

  it('has no lines: a mistimed ball low on the wall is still in play', () => {
    const s = play(alone, () => ({ ...flat, ms: -140 }), (g) => g.shots === 4 || g.phase === 'over');
    expect(s.shots).toBe(4);
  });

  it('can go on for a long time with every kind of shot', () => {
    let k = 1;
    const rnd = () => (k = (k * 16807) % 2147483647) / 2147483647;
    let lost = 0;
    const s = play(alone, () => ({ power: rnd(), lift: rnd() * 2 - 1, curve: rnd() < 0.3 ? rnd() * 2 - 1 : 0, ms: (rnd() - 0.5) * 120 }), (g) => {
      if (g.phase === 'over' && g.tick === g.since) lost++;
      return g.tick > 40_000;
    });
    expect(s.longest).toBeGreaterThan(20);
    expect(lost).toBeLessThan(15);
  });

  it('answers to effort', () => {
    const kmh = (power: number) => play(alone, () => ({ ...flat, power }), (s) => s.shots === 1).lastHit!.kmh;
    expect(kmh(1)).toBeGreaterThan(kmh(0.2) * 1.7);
  });
});

describe('what the ball runs into', () => {
  /** The first thing it touches on the floor, after coming off the wall. */
  const landing = (lift: number) => {
    let before = 0;
    const s = play({ ...duo, game: 'practice', players: 1 }, () => ({ power: 0.4, lift, curve: 0 }), (g) => {
      if (g.shots === 1 && g.contact?.on === 'floor' && g.touchedWall) return true;
      before = g.ball?.v.z ?? 0;
      return false;
    });
    return { bite: s.contact!.bite, kept: s.ball!.v.z / before, sound: s.events.at(-1)!.kind };
  };

  it('backspin digs into the floor and gives up its pace, and topspin runs on', () => {
    expect(landing(-0.8)).toMatchObject({ bite: true, sound: 'bite' });
    expect(landing(-0.8).kept).toBeLessThan(0.55);
    expect(landing(0.8)).toMatchObject({ bite: false, sound: 'bounce' });
    expect(landing(0.8).kept).toBeGreaterThan(0.75);
  });

  it('a harder ball hits the wall harder', () => {
    const thud = (power: number) => play({ ...duo, game: 'practice' }, () => ({ ...flat, power }), (s) => s.shots === 1 && s.contact?.on === 'wall').contact!.force;
    expect(thud(1)).toBeGreaterThan(thud(0) + 0.3);
  });
});

describe('two phones with different delays', () => {
  it('end up in exactly the same match as two instant ones', () => {
    const run = (delays: [number, number]) => {
      const r = new Rollback<GameState, Input>(initialGame(7, duo), stepGame, 90);
      r.add({ tick: 0, source: 'screen', seq: 0, data: { k: 'start' } });
      const waiting: { due: number; tick: number; seq: number; data: Extract<Input, { k: 'swing' }> }[] = [];
      let seen = 0;
      let seq = 0;
      for (let t = 0; t < 2400; t++) {
        for (const w of waiting.filter((x) => x.due === t)) r.add({ tick: w.tick, source: `phone-${w.data.player}`, seq: w.seq, data: w.data });
        const s = r.state as WallState;
        if (s.arrival && s.arrival.tick > seen + 30) {
          seen = s.arrival.tick;
          const peak = seen + 2;
          waiting.push({ due: Math.ceil(peak) + delays[s.turn], tick: Math.floor(peak) - SWING_LEAD, seq: seq++, data: { k: 'swing', player: s.turn, peak, ...flat } });
        }
        r.advance();
      }
      return r.state as WallState;
    };
    const instant = run([0, 0]);
    expect(instant.shots).toBeGreaterThan(5);
    expect(run([3, 30])).toEqual(instant);
  });
});

it('switching games keeps the clock running', () => {
  let s = initialGame(1, { ...duo, game: 'return' });
  for (let i = 0; i < 5; i++) s = stepGame(s, []);
  s = stepGame(s, [{ k: 'config', config: { game: 'wall' } }]);
  expect(s.game).toBe('wall');
  expect(s.tick).toBe(6);
});
