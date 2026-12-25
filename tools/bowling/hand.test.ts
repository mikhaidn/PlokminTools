import { describe, expect, it } from 'vitest';
import { axisAngle, mul, type Quat } from '../../src/motion/quat.ts';
import type { MotionSample } from '../../src/motion/peak.ts';
import { aimFromSwipe, aimOf, fitHand, Hand, throwFromSwipe, type HandEvent, type HandFeel } from './hand.ts';

const rad = Math.PI / 180;
/** A phone pointing `up` degrees above level, `right` of the screen, and turned `roll` clockwise in the hand. */
const hold = (up: number, right = 0, roll = 0): Quat => mul(mul(axisAngle([0, 0, 1], -right * rad), axisAngle([1, 0, 0], up * rad)), axisAngle([0, 1, 0], roll * rad));

type Pose = [up: number, right?: number, roll?: number];
/** Moves between poses at 60 Hz, easing in and out, and collects what the hand did. */
class Arm {
  readonly hand: Hand;
  readonly samples: MotionSample[] = [];
  constructor(feel?: HandFeel) {
    this.hand = new Hand(feel);
  }
  t = 0;
  events: HandEvent[] = [];
  private at: Pose = [5];
  to(pose: Pose, ms: number): this {
    const from = this.at;
    for (let i = 16; i <= ms; i += 16) {
      const x = i / ms;
      const k = x * x * (3 - 2 * x);
      const v = (n: number) => (from[n] ?? 0) + ((pose[n] ?? 0) - (from[n] ?? 0)) * k;
      const s = { t: this.t + i, rate: 0, q: hold(v(0), v(1), v(2)) };
      this.samples.push(s);
      const e = this.hand.feed(s);
      if (e) this.events.push(e);
    }
    this.t += ms;
    this.at = pose;
    return this;
  }
  get did(): string {
    return this.events.map((e) => e.k).join(' ');
  }
  get thrown(): Extract<HandEvent, { k: 'bowl' }> {
    const e = this.events.at(-1);
    if (e?.k !== 'bowl') throw new Error(`No throw: ${this.did}`);
    return e;
  }
}

/** Points, swings back and swings forward. */
const underarm = ({ aim = 0, side = 0, roll = 0, ms = 400, back = -125 } = {}, feel?: HandFeel) =>
  new Arm(feel).to([5, aim], 100).to([5, aim], 500).to([back, side], 700).to([20, side, roll], ms).to([20, side, roll], 200);

describe('Hand', () => {
  it('throws after pointing, swinging back and swinging forward', () => {
    const arm = underarm();
    expect(arm.did).toBe('set grip bowl');
    // It leaves at the fastest moment, half way through the forward swing.
    expect(arm.thrown.t).toBeGreaterThan(1300 + 150);
    expect(arm.thrown.t).toBeLessThan(1300 + 300);
  });

  it('reads pace from the arm coming forward', () => {
    const [slow, middling, fast] = [900, 500, 300].map((ms) => underarm({ ms }).thrown.power);
    expect(slow).toBeGreaterThan(0);
    expect(slow).toBeLessThan(0.35);
    expect(middling).toBeGreaterThan(slow! + 0.15);
    expect(fast).toBeGreaterThan(0.85);
  });

  it('keeps the line that was pointed at, through a straight swing', () => {
    expect(underarm().thrown.aim).toBeCloseTo(0);
    expect(underarm({ aim: 11 }).thrown.aim).toBeCloseTo(0.5, 1);
    expect(underarm({ aim: -11 }).thrown.aim).toBeCloseTo(-0.5, 1);
  });

  it('forgives a slightly crooked swing, and pulls the ball for a wild one', () => {
    expect(Math.abs(underarm({ side: 9 }).thrown.aim)).toBeLessThan(0.03);
    expect(underarm({ side: 35 }).thrown.aim).toBeGreaterThan(0.2);
    expect(underarm({ side: -35 }).thrown.aim).toBeLessThan(-0.2);
  });

  it('reads hook from the wrist, without bending the line', () => {
    expect(underarm().thrown.hook).toBeCloseTo(0);
    const left = underarm({ roll: -120 }).thrown;
    expect(left.hook).toBeLessThan(-0.4);
    expect(left.aim).toBeCloseTo(0);
    expect(underarm({ roll: 120 }).thrown.hook).toBeGreaterThan(0.4);
  });

  it('throws again only after pointing again', () => {
    const arm = underarm();
    arm.to([-125], 600).to([20], 400);
    expect(arm.did).toBe('set grip bowl');
    arm.to([5], 300).to([5], 600).to([-125], 700).to([20], 400).to([20], 200);
    expect(arm.did).toBe('set grip bowl set grip bowl');
  });
});

describe('somebody who has been measured', () => {
  /** A slow, crooked arm that turns the wrist and hardly goes behind. */
  const usual = { ms: 700, side: 25, roll: -90, back: -98 };
  const { good, feel } = fitHand([usual, { ...usual, ms: 760 }, { ...usual, roll: -80 }].map((o) => underarm(o).samples));

  it('bowls a straight, medium ball with a normal throw, which the standard misses', () => {
    expect(good).toBe(3);
    expect(underarm(usual).did).not.toContain('bowl');
    const { power, aim, hook } = underarm(usual, feel!).thrown;
    expect(power).toBeCloseTo(0.55, 1);
    expect(aim).toBeCloseTo(0, 1);
    expect(hook).toBeCloseTo(0);
  });

  it('still bowls faster, wider and with a hook on purpose', () => {
    expect(underarm({ ...usual, ms: 480 }, feel!).thrown.power).toBeGreaterThan(0.85);
    expect(underarm({ ...usual, side: 65, back: -120 }, feel!).thrown.aim).toBeGreaterThan(0.2);
    expect(underarm({ ...usual, roll: 60 }, feel!).thrown.hook).toBeGreaterThan(0.4);
  });

  it('still keeps the ball when the arm is only lowered and raised', () => {
    for (const ms of [250, 400, 800]) expect(new Arm(feel!).to([5], 600).to([-88], 500).to([-88], 300).to([5], ms).to([5], 600).did).toBe('set grip drop set');
  });

  it('hears what was missing from a throw that wasn’t one', () => {
    expect(fitHand([new Arm().to([5], 600).to([-80], 500).to([20], 400).samples])).toMatchObject({ good: 0, hint: 'Swing back past your leg, then forward' });
    expect(fitHand([new Arm().to([-88], 600).to([5], 300).samples])).toMatchObject({ good: 0, hint: 'Hold still on the screen first, then swing' });
  });
});

describe('Hand keeps the ball when', () => {
  it('a hanging arm comes up to point, however fast', () => {
    for (const ms of [250, 400, 800]) expect(new Arm().to([-88], 300).to([-88], 1000).to([5], ms).to([5], 200).did).not.toContain('bowl');
  });

  it('the arm is lowered after pointing and raised again', () => {
    for (const ms of [250, 400, 800]) expect(new Arm().to([5], 600).to([-88], 500).to([-88], 300).to([5], ms).to([5], 600).did).toBe('set grip drop set');
  });

  it('the arm swings back and only returns to hang', () => {
    expect(new Arm().to([5], 600).to([-125], 700).to([-88], 400).to([-88], 1500).did).toBe('set grip');
  });

  it('the phone is waved about in front', () => {
    const arm = new Arm().to([5], 600);
    for (let i = 0; i < 6; i++) arm.to([40, 30], 250).to([-20, -30], 250);
    expect(arm.did).toBe('set');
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
    // The line on the lane shows it before the finger lifts.
    expect(aimFromSwipe(swipe(0, -5), 400)).toBeNull();
    expect(aimFromSwipe(swipe(60, -250), 400)).toBe(throwFromSwipe(swipe(60, -250), 400)!.aim);
  });
});
