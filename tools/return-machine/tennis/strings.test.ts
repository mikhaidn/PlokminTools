import { describe, expect, it } from 'vitest';
import { axisAngle, mul, type Quat, type V3 } from '../../../src/motion/quat.ts';
import { Rollback } from '../../../src/motion/rollback.ts';
import { armTo, hold, minus, place, racketAt, racketSpeed, size, type Held } from './arm.ts';
import { initialGame, stepGame, type GameState } from './game.ts';
import { bounce, type Ball, type Vec } from './physics.ts';
import type { Config, Input } from './sim.ts';
import { meet, nudge, rebound } from './strings.ts';
import { stepWall, type WallState } from './wall.ts';

const deg = Math.PI / 180;
/** A phone pointing `yaw` degrees right of the screen and `pitch` up, rolled clockwise about its length. Unrolled, its screen looks up. */
const phone = (yaw: number, pitch: number, roll: number): Quat => mul(mul(axisAngle([0, 0, 1], -yaw * deg), axisAngle([1, 0, 0], pitch * deg)), axisAngle([0, 1, 0], roll * deg));
const still: V3 = [0, 0, 0];
const at = (x: number, y: number, z: number): Vec => ({ x, y, z });
const UPRIGHT = phone(0, 85, 0);
const TRAY = phone(0, 0, 0);

describe('the arm', () => {
  it('bends at the elbow when the racket is up in front, and is longer out to the side', () => {
    const bend = (q: Quat) => {
      const { grip } = place(q);
      const { shoulder, elbow } = armTo(grip, 1);
      expect(size(minus(elbow, shoulder))).toBeCloseTo(0.32, 5);
      expect(size(minus(grip, elbow))).toBeCloseTo(0.32, 5);
      return size(minus(grip, shoulder));
    };
    expect(bend(phone(0, 60, 0))).toBeLessThan(0.5);
    expect(bend(phone(90, 0, 90))).toBeGreaterThan(bend(phone(45, 60, 60)));
  });

  it('leans the body to a hand that is out of reach', () => {
    const { shoulder } = armTo(at(1.2, 0.8, -0.4), 1);
    expect(shoulder.x).toBeGreaterThan(0.5);
  });

  it('knows how fast the strings go from two poses, and coasts only briefly without a third', () => {
    // 720 degrees a second, from the right towards the front.
    const swing = (t: number) => ({ t, q: phone(120 - t * 6, 0, 90), push: still });
    const held = [0, 2, 4, 6].map(swing).reduce<Held | null>(hold, null)!;
    const speed = racketSpeed(held);
    expect(size(speed)).toBeGreaterThan(11);
    expect(size(speed)).toBeLessThan(17);
    expect(speed.z).toBeLessThan(-10);
    expect(racketAt(held, 40).middle).toEqual(racketAt(held, 10).middle);
  });

  it('ignores a pose that was overtaken on the way', () => {
    const held = hold(hold(null, { t: 10, q: UPRIGHT, push: still }), { t: 12, q: UPRIGHT, push: still });
    expect(hold(held, { t: 11, q: TRAY, push: still })).toBe(held);
  });
});

describe('the strings', () => {
  const ball: Ball = { p: at(0, 1, 5), v: at(1, -6, 9), w: at(40, 5, -30) };

  it('are the same physics as the floor, but may face any way', () => {
    const [floor, strings] = [bounce(ball), rebound(ball, at(0, 1, 0), at(0, 0, 0))];
    // Only the liveliness and the grip differ. With this little sliding both grip fully.
    expect(strings.v.x).toBeCloseTo(floor.v.x, 6);
    expect(strings.v.z).toBeCloseTo(floor.v.z, 6);
    expect(strings.w.x).toBeCloseTo(floor.w.x, 6);
    expect(strings.w.z).toBeCloseTo(floor.w.z, 6);
  });

  it('give a ball topspin when they brush up it, and backspin when they cut down', () => {
    const coming: Ball = { p: at(0, 1, 5), v: at(0, 0, 10), w: at(0, 0, 0) };
    const spin = (up: number) => -rebound(coming, at(0, 0, 1), at(0, up, -8)).w.x / (2 * Math.PI);
    expect(spin(6)).toBeGreaterThan(12);
    expect(spin(-6)).toBeLessThan(-12);
    expect(spin(0)).toBeCloseTo(0, 6);
  });

  it('send the ball where the face looks', () => {
    const coming: Ball = { p: at(0, 1, 5), v: at(0, 0, 10), w: at(0, 0, 0) };
    expect(rebound(coming, at(Math.sin(-0.3), 0, -Math.cos(0.3)), at(0, 0, 0)).v.x).toBeLessThan(-3);
    expect(rebound(coming, at(Math.sin(0.3), 0, -Math.cos(0.3)), at(0, 0, 0)).v.x).toBeGreaterThan(3);
  });

  it('meet a ball that comes past the face, and not one that comes past the edge', () => {
    const held = (q: Quat) => hold(null, { t: 0, q, push: still });
    const pass = (q: Quat) => {
      let b: Ball = { p: at(0.1, 1.3, 7), v: at(0, 0, 12), w: at(0, 0, 0) };
      for (let t = 1; t < 60; t++) {
        const next: Ball = { ...b, p: at(b.p.x, b.p.y, b.p.z + 0.1) };
        const met = meet({ x: 0, z: 9.9, held: held(q) }, t, b, next);
        if (met) return met;
        b = next;
      }
      return null;
    };
    expect(pass(UPRIGHT)).toMatchObject({ ball: { v: { z: expect.any(Number) } } });
    expect(pass(TRAY)).toBeNull();
    expect(pass(phone(90, 0, 0))).toBeNull();
  });

  it('are helped no more than it takes', () => {
    const shot: Ball = { p: at(0, 1, 9), v: at(0, 2, -14), w: at(0, 0, 0) };
    expect(nudge(shot, 3, () => 5)).toBe(shot);
    const tried: Ball[] = [];
    const helped = nudge(shot, 3, (b) => (tried.push(b), b.v.y > 2.6 ? 4 : 1));
    expect(helped).toBe(tried.at(-1));
    expect(tried.length).toBeLessThan(5);
  });
});

const config: Config = { game: 'practice', players: 1, racket: 'real', level: 'rally', spin: 'mix', place: 'mix', hand: 'right' };
type Hand = (s: WallState) => { q: Quat; push?: V3 };
/** Seconds until the ball gets there. */
const due = (s: WallState) => (s.arrival ? (s.arrival.tick - s.tick) / 120 : 9);

/** Practises until `balls` are lost, or for five minutes. */
function practise(hand: Hand, balls = 6): { shots: WallState[]; lost: WallState[] } {
  let s = stepWall(initialGame(7, config) as WallState, [{ k: 'start' }]);
  const shots: WallState[] = [];
  const lost: WallState[] = [];
  for (let t = 0; t < 36_000 && lost.length < balls; t++) {
    const { q, push = still } = hand(s);
    const next = stepWall(s, t % 2 ? [] : [{ k: 'pose', player: 0, pose: { t: s.tick, q, push } }]);
    if (next.shots > s.shots) shots.push(next);
    if (next.phase === 'over' && s.phase !== 'over') lost.push(next);
    s = next;
  }
  return { shots, lost };
}
/** From drawn back on the right to across the body, fastest as the ball arrives. */
const drive = (climb = 0, late = 0): Hand => (s) => {
  const through = s.arrival ? 1 / (1 + Math.exp((due(s) - late) / 0.05)) : 0;
  return { q: phone(170 - 160 * through, climb * (through - 0.5), 90) };
};

describe('practice with a real racket', () => {
  it('a racket that only waits sends the ball back once, and the rally runs down', () => {
    const { shots, lost } = practise(() => ({ q: UPRIGHT }));
    expect(shots.length).toBeGreaterThanOrEqual(lost.length);
    expect(shots.length).toBeLessThan(lost.length * 4);
    expect(shots[0]!.lastHit).toMatchObject({ timing: null, spin: expect.stringContaining('volley') });
  });

  it('a push at the ball keeps volleys going', () => {
    const { shots, lost } = practise((s) => ({ q: UPRIGHT, push: Math.abs(due(s)) < 0.12 ? [0, 3, 0.5] : still }));
    expect(shots.length).toBeGreaterThan(20 * Math.max(1, lost.length));
    expect(shots.slice(0, 20).every((s) => s.lastHit!.spin.includes('volley'))).toBe(true);
  });

  it('so do drives, a little early or late', () => {
    for (const late of [-0.03, 0, 0.03]) expect(practise(drive(20, late)).shots.length, String(late)).toBeGreaterThan(20);
  });

  it('a faster swing hits harder', () => {
    const first = (width: number) => practise((s) => ({ q: phone(170 - 160 * (s.arrival ? 1 / (1 + Math.exp(due(s) / width)) : 0), 0, 90) }), 1).shots[0]!.lastHit!.kmh;
    expect(first(0.04)).toBeGreaterThan(first(0.09) + 10);
  });

  it('a phone held flat lets the ball go by, and is told why', () => {
    const { shots, lost } = practise(() => ({ q: TRAY }));
    expect(shots).toEqual([]);
    expect(lost.map((s) => s.end!.fault)).toEqual(Array(6).fill('edge'));
  });

  it('a racket lifted in front calls the player up for the volley', () => {
    const stand = (q: Quat) => practise(() => ({ q }), 1).lost[0]!.players[0].z;
    expect(stand(UPRIGHT)).toBeLessThan(stand(phone(90, 0, 90)) - 1);
  });
});

describe('poses that arrive late', () => {
  /** Plays along with the ball of a game without any delay, as somebody who sees it would, and sends that over a line. */
  const script = (() => {
    const poses: { t: number; q: Quat; push: V3 }[] = [];
    let s = stepWall(initialGame(7, config) as WallState, [{ k: 'start' }]);
    const hand = drive(20);
    for (let t = 1; t < 2400; t++) {
      const pose = t % 2 ? null : { t: s.tick, q: hand(s).q, push: still };
      if (pose) poses.push(pose);
      s = stepWall(s, pose ? [{ k: 'pose', player: 0, pose }] : []);
    }
    return { poses, end: s };
  })();
  const over = (delay: (i: number) => number): WallState => {
    const r = new Rollback<GameState, Input>(initialGame(7, config), stepGame, 90);
    r.add({ tick: 0, source: 'screen', seq: 0, data: { k: 'start' } });
    const line = script.poses.map((pose, seq) => ({ due: pose.t + delay(seq), pose, seq }));
    for (let t = 0; t < 2400; t++) {
      for (const { pose, seq } of line.filter((p) => p.due === t)) r.add({ tick: pose.t, source: 'racket', seq, data: { k: 'pose', player: 0, pose } });
      r.advance();
    }
    return r.state as WallState;
  };

  it('give the same rally as ones that come at once, on a slow screen too', () => {
    expect(script.end.shots).toBeGreaterThan(8);
    // 4 ticks is a good Wi-Fi. 20 adds a TV that is a tenth of a second behind.
    for (const delay of [0, 4, 20]) {
      const state = over((i) => delay + (delay ? i % 3 : 0));
      expect(state.shots, String(delay)).toBe(script.end.shots);
      expect(state.lastHit).toEqual(script.end.lastHit);
    }
  });
});
