import { describe, expect, it } from 'vitest';
import { axisAngle, mul, type Quat } from '../../src/motion/quat.ts';
import { aimOf, Hand, throwFromSwipe } from './hand.ts';

const rad = Math.PI / 180;
/** A phone pointing `up` degrees above level, `right` of the screen, and turned `roll` clockwise in the hand. */
const hold = (up: number, right = 0, roll = 0): Quat => mul(mul(axisAngle([0, 0, 1], -right * rad), axisAngle([1, 0, 0], up * rad)), axisAngle([0, 1, 0], roll * rad));

type Pose = [up: number, right?: number, roll?: number];
/** Moves between poses at 60 Hz, easing in and out; returns the time at the end. */
function move(hand: Hand, t: number, from: Pose, to: Pose, ms: number): number {
  for (let i = 0; i <= ms; i += 16) {
    const x = i / ms;
    const k = x * x * (3 - 2 * x);
    const at = (n: number) => (from[n] ?? 0) + ((to[n] ?? 0) - (from[n] ?? 0)) * k;
    hand.feed({ t: t + i, rate: 0, q: hold(at(0), at(1), at(2)) });
  }
  return t + ms;
}

/** Points, grips, drops the arm back and swings it forward. */
function underarm({ aim = 0, side = 0, roll = 0, ms = 400, thumb = 0 } = {}) {
  const hand = new Hand();
  let t = move(hand, 0, [5, aim], [5, aim], 200);
  hand.grip(t);
  t = move(hand, t, [5, aim], [-120, side], 700);
  t = move(hand, t, [-120, side], [15, side, roll], ms);
  return hand.release(t + thumb);
}

describe('Hand', () => {
  it('reads pace from the arm coming forward', () => {
    const [slow, middling, fast] = [900, 500, 280].map((ms) => underarm({ ms })!.power);
    expect(slow).toBeGreaterThan(0);
    expect(slow).toBeLessThan(0.35);
    expect(middling).toBeGreaterThan(slow! + 0.15);
    expect(fast).toBeGreaterThan(0.85);
  });

  it('keeps the line chosen before the grip, through a straight swing', () => {
    expect(underarm()!.aim).toBeCloseTo(0);
    expect(underarm({ aim: 11 })!.aim).toBeCloseTo(0.5);
    expect(underarm({ aim: -11 })!.aim).toBeCloseTo(-0.5);
  });

  it('forgives a slightly crooked swing, and pulls the ball for a wild one', () => {
    expect(underarm({ side: 9 })!.aim).toBeCloseTo(0);
    expect(underarm({ side: 35 })!.aim).toBeGreaterThan(0.2);
    expect(underarm({ side: -35 })!.aim).toBeLessThan(-0.2);
  });

  it('reads hook from the wrist, without bending the line', () => {
    expect(underarm()!.hook).toBeCloseTo(0);
    const left = underarm({ roll: -90 })!;
    expect(left.hook).toBeLessThan(-0.4);
    expect(left.aim).toBeCloseTo(0);
    expect(underarm({ roll: 90 })!.hook).toBeGreaterThan(0.4);
  });

  it('allows for a late thumb, but not a forgotten one', () => {
    expect(underarm({ thumb: 200 })).not.toBeNull();
    expect(underarm({ thumb: 900 })).toBeNull();
  });

  it('keeps the ball when let go standing still or on the way back', () => {
    const hand = new Hand();
    let t = move(hand, 0, [5], [5], 300);
    hand.grip(t);
    t = move(hand, t, [5], [5], 300);
    expect(hand.release(t)).toBeNull();
    hand.grip(t);
    t = move(hand, t, [5], [-120], 350);
    expect(hand.release(t)).toBeNull();
    expect(hand.release(t)).toBeNull(); // not held any more
  });
});

describe('aimOf', () => {
  it('follows the phone from side to side, and ignores one that hangs down', () => {
    expect(aimOf(hold(0))).toBeCloseTo(0);
    expect(aimOf(hold(20, 11))).toBeCloseTo(0.5);
    expect(aimOf(hold(0, -60))).toBe(-1);
    expect(aimOf(hold(-80, 30))).toBeNull();
    expect(aimOf(hold(0, 180))).toBeNull();
  });
});

describe('throwFromSwipe', () => {
  const swipe = (dx: number, dy: number, ms = 120) => Array.from({ length: 9 }, (_, i) => ({ t: (i * ms) / 8, x: (dx * i) / 8, y: (dy * i) / 8 }));
  it('bowls upward flicks the way they go', () => {
    expect(throwFromSwipe(swipe(0, -250), 400)).toMatchObject({ aim: 0 });
    expect(throwFromSwipe(swipe(60, -250), 400)!.aim).toBeGreaterThan(0.3);
    expect(throwFromSwipe(swipe(-60, -250), 400)!.aim).toBeLessThan(-0.3);
    expect(throwFromSwipe(swipe(0, 250), 400)).toBeNull();
    expect(throwFromSwipe(swipe(0, -5), 400)).toBeNull();
  });
});
