import { describe, expect, it } from 'vitest';
import { axisAngle, mul, type Quat } from '../../src/motion/quat.ts';
import { Pointer, swipedUp } from './pointer.ts';

const rad = Math.PI / 180;
/** A phone pointing `right` of straight ahead and `up` from level, in degrees. */
const hold = (right: number, up: number): Quat => mul(axisAngle([0, 0, 1], -right * rad), axisAngle([1, 0, 0], up * rad));

type Pose = readonly [right: number, up: number];
/** Moves between poses at 60 Hz, at an even speed. */
class Hand {
  readonly pointer = new Pointer();
  t = 0;
  private at: Pose;
  constructor(at: Pose = [0, 0]) {
    this.at = at;
    this.still(300);
  }
  to(pose: Pose, ms: number): this {
    const [a, b] = [this.at, pose];
    const rate = (Math.hypot(b[0] - a[0], b[1] - a[1]) * 1000) / ms;
    for (let i = 16; i <= ms; i += 16) this.pointer.feed({ t: this.t + i, rate, q: hold(a[0] + ((b[0] - a[0]) * i) / ms, a[1] + ((b[1] - a[1]) * i) / ms) });
    this.t += ms;
    this.at = pose;
    return this;
  }
  still = (ms: number) => this.to(this.at, ms);
  get aim() {
    return this.still(32).pointer.aim()!;
  }
}

describe('Pointer', () => {
  it('moves the mark with the phone, and stops at the edges', () => {
    const hand = new Hand();
    expect(hand.aim).toEqual({ x: 0, y: 0 });
    hand.to([9, 5.5], 400);
    expect(hand.aim.x).toBeCloseTo(0.5);
    expect(hand.aim.y).toBeCloseTo(0.5);
    expect(hand.to([25, 0], 400).aim.x).toBe(1);
  });

  it('remembers where the mark was a moment ago', () => {
    const hand = new Hand().to([9, 0], 400).still(200);
    const before = hand.t;
    hand.to([9, 6], 100);
    expect(hand.pointer.aim(before)!.y).toBeCloseTo(0);
    expect(hand.pointer.aim()!.y).toBeGreaterThan(0.4);
  });

  it('brings the screen along when somebody sits aside', () => {
    const aside = new Hand().to([30, 0], 800).still(600);
    expect(aside.to([12, 0], 600).aim.x).toBeCloseTo(0);
    // Sweeping past the edge and back is only aiming.
    expect(new Hand().to([30, 0], 300).to([0, 0], 300).aim.x).toBeCloseTo(0);
  });

  it('has no mark when put down, and takes the new height when picked up', () => {
    const hand = new Hand().to([0, -80], 600).still(1200).to([0, 14], 700);
    expect(hand.pointer.aim()).toBeNull();
    expect(hand.still(300).aim.y).toBeCloseTo(0);
    expect(hand.to([0, 19.5], 400).aim.y).toBeCloseTo(0.5);
  });

  it('starts over when centred', () => {
    const hand = new Hand().to([30, 0], 800).still(600);
    hand.pointer.centre();
    expect(hand.to([0, 9], 1).still(200).aim).toEqual({ x: 0, y: 0 });
  });
});

describe('swipedUp', () => {
  /** A finger moving by dx, dy pixels in `ms`, on a pad 400 across. */
  const swipe = (dx: number, dy: number, ms: number, rest = 0) => {
    const points = Array.from({ length: 1 + rest / 16 }, (_, i) => ({ t: 1000 - rest + i * 16, x: 200, y: 500 }));
    for (let i = 1; i <= 8; i++) points.push({ t: 1000 + (ms * i) / 8, x: 200 + (dx * i) / 8, y: 500 + (dy * i) / 8 });
    return swipedUp(points, 400);
  };

  it('throws on the way up, and only up', () => {
    expect(swipe(0, -80, 80)).toMatchObject({ t: 980 });
    expect(swipe(30, -80, 80)).not.toBeNull();
    for (const [dx, dy] of [[0, 80], [120, -40], [0, -20], [0, 0]] as const) expect(swipe(dx, dy, 80), `${dx}, ${dy}`).toBeNull();
  });

  it('is a faster star for a faster swipe, and nothing for a finger that creeps', () => {
    expect(swipe(0, -200, 60)!.power).toBe(1);
    expect(swipe(0, -80, 80)!.power).toBeLessThan(0.5);
    expect(swipe(0, -80, 1500)).toBeNull();
  });

  it('works for a finger that was resting on the glass', () => {
    const thrown = swipe(0, -80, 60, 800)!;
    expect(thrown.t).toBeGreaterThan(900);
    expect(thrown.power).toBeGreaterThan(0);
  });
});
