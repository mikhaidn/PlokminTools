import { describe, expect, it } from 'vitest';
import type { MotionSample } from '../../src/motion/peak.ts';
import { axisAngle, mul, type Quat } from '../../src/motion/quat.ts';
import { AIM_FULL, TURN } from './game.ts';
import { fitPutter, pullFrom, Putter, STANDARD_PUTTER, type PutterEvent, type PutterFeel } from './putter.ts';

const rad = Math.PI / 180;
type Pose = readonly [up: number, right: number, swing: number];
/**
 * A phone pointing `up` degrees above level and `right` of the screen, then swung about the line
 * from the chest: 0 is a player facing the screen, 90 one standing side-on with it to the left.
 */
const hold = ([up, right, swing]: Pose, stance: number): Quat =>
  mul(axisAngle([Math.cos(stance * rad), Math.sin(stance * rad), 0], swing * rad), mul(axisAngle([0, 0, 1], -right * rad), axisAngle([1, 0, 0], up * rad)));

const HANG = -86;
class Player {
  readonly putter: Putter;
  readonly samples: MotionSample[] = [];
  readonly events: PutterEvent[] = [];
  private t = 0;
  private at: Pose = [5, 0, 0];
  private readonly stance: number;
  constructor({ stance = 0, feel, aimed }: { stance?: number; feel?: PutterFeel; aimed?: boolean } = {}) {
    this.putter = new Putter(feel, aimed);
    this.stance = stance;
  }
  to(pose: Pose, ms: number): this {
    const from = this.at;
    for (let i = 16; i <= ms; i += 16) {
      const x = i / ms;
      const k = x * x * (3 - 2 * x);
      // Nobody is ever quite still.
      const shake = 0.12 * Math.sin((this.t + i) / 31);
      const s = { t: this.t + i, rate: 0, q: hold(pose.map((v, n) => from[n]! + (v - from[n]!) * k + shake) as unknown as Pose, this.stance) };
      this.samples.push(s);
      const e = this.putter.feed(s);
      if (e) this.events.push(e);
    }
    this.t += ms;
    this.at = pose;
    return this;
  }
  tap(): this {
    const e = this.putter.centre(this.samples.at(-1)!);
    if (e) this.events.push(e);
    return this;
  }
  stay = (ms: number) => this.to(this.at, ms);
  point = (right = 0) => this.to([5, right, 0], 200).stay(700);
  hang = () => this.to([HANG, this.at[1], 0], 600).stay(600);
  /** Back and through, by so many degrees, `ms` for the way through. */
  swing = (back: number, ms: number) => this.to([HANG, this.at[1], -back], 500).to([HANG, this.at[1], back * 0.8], ms).stay(300);
  get did(): string {
    return this.events.map((e) => e.k).join(' ');
  }
  get putt(): Extract<PutterEvent, { k: 'putt' }> {
    const e = this.events.find((e) => e.k === 'putt');
    if (!e) throw new Error(`No putt: ${this.did}`);
    return e;
  }
}

describe('Putter', () => {
  it('putts after pointing, resting and swinging, however the player stands', () => {
    for (const stance of [0, 45, 90, -90]) {
      const p = new Player({ stance }).point(10).hang().swing(25, 350);
      expect(p.did).toBe('set grip rest putt');
      expect(p.putt.aim).toBeCloseTo(0.25, 1);
      expect(p.putt.power).toBeGreaterThan(0.2);
      expect(p.putt.power).toBeLessThan(0.8);
    }
  });

  it('hits harder for a longer or quicker swing, and gently for a small one', () => {
    const power = (back: number, ms: number) => new Player().point().hang().swing(back, ms).putt.power;
    expect(power(40, 350)).toBeGreaterThan(power(20, 350) * 1.5);
    expect(power(20, 250)).toBeGreaterThan(power(20, 450) * 1.3);
    expect(power(10, 500)).toBeLessThan(0.2);
  });

  it('strikes where it rested, halfway through the swing', () => {
    const p = new Player().point().hang();
    const began = p.samples.at(-1)!.t;
    p.swing(30, 400);
    // 500 back, then 30 of the 54 degrees through.
    expect(p.putt.t - began).toBeGreaterThan(680);
    expect(p.putt.t - began).toBeLessThan(760);
  });

  it('does nothing for lowering the arm, a shaky hand or a slow practice swing', () => {
    expect(new Player().point().hang().stay(2000).did).toBe('set grip rest');
    expect(new Player().point().to([-100, 0, 0], 300).to([HANG, 0, 0], 200).stay(600).did).toBe('set grip rest');
    const slow = new Player().point().hang().swing(12, 2800);
    expect(slow.did).toBe('set grip rest');
    // And after that, a real one counts.
    expect(slow.stay(400).swing(25, 350).did).toBe('set grip rest putt');
  });

  it('isn’t fooled by a push towards the screen before the swing', () => {
    const p = new Player().point().hang().to([HANG, 0, 10], 250).to([HANG, 0, -30], 450);
    expect(p.did).toBe('set grip rest');
    expect(p.to([HANG, 0, 25], 350).did).toBe('set grip rest putt');
  });

  it('can be aimed again after resting, and keeps the last line it was held on', () => {
    const p = new Player().point(-12).hang().point(16);
    expect(p.did).toBe('set grip rest drop set');
    p.hang().swing(25, 350);
    expect(p.putt.aim).toBeCloseTo(0.4, 1);
  });

  it('turns the line with the phone while it hangs, whatever way it leans', () => {
    for (const up of [HANG, -60]) {
      const p = new Player().point().to([up, 0, 0], 600).stay(600);
      for (const right of [30, -30, 16]) p.to([up, right, 0], 400);
      p.stay(300);
      expect(p.did).toBe('set grip rest');
      expect(p.putter.aim).toBeCloseTo(0.4, 1);
      p.to([up, 16, -25], 500).to([up, 16, 20], 350);
      expect(p.putt.aim).toBeCloseTo(0.4, 1);
    }
  });

  it('can be turned in the middle of a swing, but not by a little twist', () => {
    const swing = (right: number) => new Player().point().hang().to([HANG, right, -25], 500).to([HANG, right, 20], 350).putt.aim * 40;
    expect(swing(20)).toBeGreaterThan(12);
    expect(swing(20)).toBeLessThan(20);
    expect(swing(-20)).toBeLessThan(-12);
    expect(Math.abs(swing(4))).toBeLessThan(1);
  });

  it('is centred by a tap while it hangs, without pointing at anything', () => {
    const p = new Player().to([HANG, 50, 0], 500).stay(1500);
    expect(p.did).toBe('');
    p.tap().stay(500);
    expect(p.did).toBe('grip rest');
    expect(p.putter.aim).toBeCloseTo(0, 1);
    p.to([HANG, 62, 0], 300).stay(200);
    expect(p.putter.aim).toBeCloseTo(0.3, 1);
    // Again, from here.
    p.tap().swing(25, 350);
    expect(p.did).toBe('grip rest putt');
    expect(p.putt.aim).toBeCloseTo(0, 1);
  });

  it('isn’t centred by a hand that shifts in the middle of a swing', () => {
    const p = new Player().point(12).hang().to([HANG, 12, -25], 500).tap().to([HANG, 12, 20], 350);
    expect(p.putt.aim).toBeCloseTo(0.3, 1);
  });

  it('brings the view around for somebody who keeps turning', () => {
    for (const way of [1, -1]) {
      const p = new Player().point().hang().to([HANG, way * 100, 0], 2500).stay(400);
      const turns = p.events.flatMap((e) => (e.k === 'turn' ? [e.way] : []));
      expect(turns).toEqual([way, way, way]);
      const all = (p.putter.aim * AIM_FULL + turns.length * way * TURN) / rad;
      expect(all).toBeCloseTo(way * 100, -0.5);
      // The way it swings has come around too, so a push that way is still only a push.
      expect(p.swing(25, 350).putt.aim).toBeCloseTo(way * 0.25, 1);
    }
  });

  it('starts over when it is somebody’s turn', () => {
    const p = new Player().point().hang();
    p.putter.reset();
    expect(p.swing(25, 350).did).toBe('set grip rest');
  });
});

describe('fitPutter', () => {
  const take = (back: number, ms: number) => new Player({ aimed: true }).to([HANG, 0, 0], 16).stay(700).swing(back, ms).samples;
  it('makes somebody’s normal putt a middling one, whether they are gentle or strong', () => {
    for (const [back, ms] of [[14, 450], [25, 350], [55, 300]] as const) {
      const { good, feel } = fitPutter([take(back, ms), take(back * 1.05, ms), take(back * 0.95, ms)]);
      expect(good).toBe(3);
      const { power } = new Player({ feel: feel! }).point().hang().swing(back, ms).putt;
      expect(power).toBeGreaterThan(0.35);
      expect(power).toBeLessThan(0.56);
    }
  });
  it('says what was missing', () => {
    expect(fitPutter([new Player({ aimed: true }).to([HANG, 0, 0], 16).swing(30, 300).samples])).toMatchObject({ good: 0, feel: null, hint: expect.stringContaining('still') });
    expect(fitPutter([new Player({ aimed: true }).to([HANG, 0, 0], 16).stay(800).samples])).toMatchObject({ good: 0, hint: expect.stringContaining('Swing back') });
  });
});

describe('pullFrom', () => {
  const pull = (dx: number, dy: number) => pullFrom([{ t: 0, x: 200, y: 300 }, { t: 200, x: 200 + dx, y: 300 + dy }], 400);
  it('sends the ball the other way, harder the further it is pulled', () => {
    expect(pull(0, 124)).toMatchObject({ power: expect.closeTo(0.5), aim: expect.closeTo(0) });
    expect(pull(40, 120)!.aim).toBeLessThan(-0.3);
    expect(pull(0, 900)!.power).toBe(1);
  });
  it('ignores a tap and a push', () => {
    expect(pull(0, 5)).toBeNull();
    expect(pull(0, -200)).toBeNull();
  });
});

it('has a standard that a fitted one can replace', () => expect(Object.keys(fitPutter([]).feel ?? STANDARD_PUTTER)).toEqual(['full']));
