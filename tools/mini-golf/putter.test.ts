import { describe, expect, it } from 'vitest';
import type { MotionSample } from '../../src/motion/peak.ts';
import { axisAngle, mul, type Quat } from '../../src/motion/quat.ts';
import { fitPutter, pullFrom, Putter, readClub, STANDARD_PUTTER, type PutterFeel, type Swing } from './putter.ts';

const rad = Math.PI / 180;
const smooth = (x: number) => x * x * (3 - 2 * x);
/** The same for every run. */
function chance(seed: number) {
  let s = seed;
  const next = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  return { next, around: () => (next() + next() + next() + next() - 2) * 1.7 };
}

/** How the hands are, in degrees: swung forward from the ball, turned to the right, the shaft rolled, and lifted towards the screen. */
interface Pose {
  swing: number;
  turn: number;
  roll: number;
  lift: number;
}

/**
 * Somebody with a phone for a club, who is never quite still. The shaft leans out from plumb by
 * `lean`, towards where they face, which is `facing` degrees right of the screen. They swing it in
 * a plane that leans just as much, to their left, or to their right if they are `lefty`.
 */
class Player {
  readonly putter: Putter;
  readonly samples: MotionSample[] = [];
  readonly swings: Swing[] = [];
  t = 0;
  at: Pose = { swing: 0, turn: 0, roll: 0, lift: 0 };
  /** What the hand really did, with its trembling. */
  real = 0;
  private readonly shake = { swing: 0, turn: 0, roll: 0 };
  private readonly luck: ReturnType<typeof chance>;
  constructor(private readonly how: { facing?: number; lean?: number; lefty?: boolean; feel?: PutterFeel; up?: boolean; seed?: number; gyro?: boolean } = {}) {
    this.putter = new Putter(how.feel);
    this.putter.turn(how.up ?? true);
    this.luck = chance(how.seed ?? 1);
  }

  private hold({ swing, turn, roll, lift }: Pose): Quat {
    const { facing = 90, lean = 25, lefty = false } = this.how;
    const [f, l] = [facing * rad, lean * rad];
    const base = mul(axisAngle([0, 0, 1], -f), axisAngle([1, 0, 0], (lean - 90) * rad));
    const plane = axisAngle([Math.cos(l) * Math.sin(f), Math.cos(l) * Math.cos(f), Math.sin(l)], (lefty ? -swing : swing) * rad);
    const body = mul(axisAngle([1, 0, 0], lift * rad), axisAngle([0, 0, 1], -turn * rad));
    return mul(body, mul(plane, mul(base, axisAngle([0, 1, 0], roll * rad))));
  }

  to(change: Partial<Pose>, ms: number, each?: () => void): this {
    const from = this.at;
    const goal = { ...from, ...change };
    const began = this.t;
    const pose = (t: number): Pose => {
      const k = smooth(Math.min(1, Math.max(0, (t - began) / ms)));
      const at = (n: keyof Pose) => from[n] + (goal[n] - from[n]) * k;
      return { swing: at('swing') + this.shake.swing, turn: at('turn') + this.shake.turn, roll: at('roll') + this.shake.roll, lift: at('lift') };
    };
    while (this.t < began + ms) {
      this.t += 16;
      const { shake, luck } = this;
      shake.swing += -shake.swing * 0.05 + luck.around() * 0.12;
      shake.turn += -shake.turn * 0.03 + luck.around() * 0.12;
      shake.roll += -shake.roll * 0.04 + luck.around() * 0.2;
      this.real = pose(this.t).swing;
      // Now and then a reading brings the attitude from the one before.
      const late = luck.next() < 0.12 ? 16 : luck.next() * 3;
      const speed = Math.abs(pose(this.t + 4).swing - pose(this.t - 4).swing) / 0.008;
      const s: MotionSample = { t: this.t, rate: speed, q: this.hold(pose(this.t - late)), ...(this.how.gyro === false ? {} : { spin: speed + Math.abs(luck.around()) * 2 }) };
      this.samples.push(s);
      const swing = this.putter.feed(s);
      if (swing) this.swings.push(swing);
      each?.();
    }
    this.at = goal;
    return this;
  }
  stay = (ms: number) => this.to({}, ms);
  tap(): this {
    expect(this.putter.toggle(this.t)).toBe(true);
    return this;
  }
  /** Back, and through, and held a little past the ball. The wrists roll a bit, as they do. */
  back = (by: number, ms = 600) => this.to({ swing: -by, roll: this.at.roll + 5 }, ms);
  through = (to: number, ms = 350) => this.to({ swing: to, roll: this.at.roll - 5 }, ms);
  swing = (back = 25, ms = 350) => this.back(back).through(back * 0.8, ms).to({ swing: 0 }, 700).stay(300);

  get did(): string {
    return this.swings.map((s) => (s.real ? 'putt' : 'practice')).join(' ');
  }
  get putt(): Swing {
    const s = this.swings.find((s) => s.real);
    if (!s) throw new Error(`No putt: ${this.did}`);
    return s;
  }
  /** Degrees. */
  get line(): number {
    return this.putter.club.aim / rad;
  }
  get club(): [along: number, across: number] {
    const { along, across } = this.putter.club;
    return [along / rad, across / rad];
  }
}
type How = ConstructorParameters<typeof Player>[0];
const addressed = (how?: How) => new Player(how).stay(1200);
const locked = (how?: How) => addressed(how).tap().stay(300);
/** Side-on, facing the screen and swinging across it, and in between, right- and left-handed. */
const STANCES: How[] = [{}, { lean: 40 }, { facing: 0 }, { facing: 45 }, { facing: -90, lefty: true }, { facing: 0, lefty: true }, { lean: 8 }];

describe('the club', () => {
  it('swings as far as the hand does and the same way, however somebody stands', () => {
    for (const how of STANCES) {
      const p = locked(how);
      let [sum, n] = [0, 0];
      const compare = () => {
        const [along, across] = p.club;
        sum += (along - p.real) ** 2 + across ** 2;
        n++;
      };
      p.to({ swing: -25, roll: 5 }, 600, compare).to({ swing: 20, roll: 0 }, 350, compare);
      expect(Math.sqrt(sum / n), JSON.stringify(how)).toBeLessThan(4);
    }
  });

  it('never jumps, neither while swinging nor when it finds the ball again', () => {
    for (const how of STANCES) {
      const p = locked(how);
      let [was, real, worst] = [p.club, p.real, 0];
      const watch = () => {
        const now = p.club;
        worst = Math.max(worst, Math.hypot(now[0] - was[0], now[1] - was[1]) - Math.abs(p.real - real));
        [was, real] = [now, p.real];
      };
      // The second one stops a little past the ball, and stays there.
      for (const end of [0, 9]) p.to({ swing: -25 }, 600, watch).to({ swing: 20 }, 350, watch).to({ swing: end }, 600, watch).to({}, 1500, watch);
      expect(worst, JSON.stringify(how)).toBeLessThan(4.5);
      expect(Math.abs(p.club[0])).toBeLessThan(1.5);
    }
  });

  it('is checked on arrival', () => {
    const club = { ...locked().putter.club, at: 5 };
    expect(readClub(JSON.parse(JSON.stringify(club)))).toMatchObject({ locked: true, at: 5 });
    for (const bad of [null, 3, {}, { ...club, aim: 7 }, { ...club, along: NaN }, { ...club, at: -1 }, { ...club, locked: undefined }]) expect(readClub(bad)).toBeNull();
  });
});

describe('a swing', () => {
  it('is practice until the line is locked, then a putt, once', () => {
    for (const how of STANCES) {
      const p = addressed(how).swing().swing().tap().stay(200).swing().swing();
      expect(p.did, JSON.stringify(how)).toBe('practice practice putt practice');
      p.putter.turn(true);
      expect(p.swing().tap().stay(200).swing().did).toBe('practice practice putt practice practice putt');
    }
  });

  it('is as hard every time as the hand was', () => {
    for (const gyro of [true, false]) {
      const powers = Array.from({ length: 20 }, (_, seed) => locked({ seed: seed + 1, gyro }).swing().putt.power);
      // How far it rolls goes with the square.
      expect((Math.max(...powers) / Math.min(...powers)) ** 2).toBeLessThan(gyro ? 1.1 : 1.6);
    }
  });

  it('is harder when it is longer or quicker, and can be very gentle', () => {
    const power = (back: number, ms: number) => locked().swing(back, ms).putt.power;
    expect(power(40, 350)).toBeGreaterThan(power(20, 350) * 1.4);
    expect(power(20, 250)).toBeGreaterThan(power(20, 450) * 1.3);
    expect(power(9, 500)).toBeLessThan(0.25);
  });

  it('strikes where the club hung when the line was locked', () => {
    const p = locked();
    const began = p.t;
    p.swing(30, 400);
    // 600 back, then 30 of the 54 degrees through.
    expect(p.putt.t - began).toBeGreaterThan(780);
    expect(p.putt.t - began).toBeLessThan(850);
  });

  it('may wait at the top, for a windmill', () => {
    expect(locked().back(25).stay(2500).through(20).did).toBe('putt');
  });

  it('can still be called off with a tap at the top', () => {
    expect(locked().back(25).tap().through(20).did).toBe('practice');
  });

  it('is only practice for somebody who isn’t up, and they can’t lock anything', () => {
    const p = addressed({ up: false });
    expect(p.putter.toggle(p.t)).toBe(false);
    expect(p.swing().did).toBe('practice');
  });
});

describe('nothing is struck by', () => {
  it('waiting, turning, or a very slow swing', () => {
    expect(locked().stay(4000).did).toBe('');
    expect(locked().to({ turn: 30 }, 500).to({ turn: -30 }, 900).to({ turn: 0 }, 500).did).toBe('');
    expect(locked().swing(12, 3500).did).toBe('');
  });

  it('a push forward before the swing', () => {
    const p = locked().to({ swing: 9 }, 250).back(28, 700);
    expect(p.did).toBe('');
    expect(p.through(20).did).toBe('putt');
  });

  it('lifting the phone to look at it, which lets go of the line, and lowering it again', () => {
    const p = locked().to({ lift: 130 }, 700);
    expect(p.putter.locked).toBe(false);
    expect(p.putter.toggle(p.t)).toBe(false);
    p.stay(800).to({ lift: 0 }, 700).stay(1000);
    expect(p.did).toBe('');
    expect(p.tap().stay(200).swing().did).toBe('putt');
  });
});

describe('the line', () => {
  it('starts straight ahead and turns with the phone, all the way round', () => {
    const p = addressed();
    expect(Math.abs(p.line)).toBeLessThan(3);
    for (const turn of [20, -35, 110, 15]) expect(Math.abs(p.to({ turn }, 900).stay(400).line - turn)).toBeLessThan(4);
  });

  it('isn’t turned by a swing, but by turning in one', () => {
    for (const how of STANCES) {
      const p = addressed(how);
      const was = p.line;
      let worst = 0;
      const watch = () => (worst = Math.max(worst, Math.abs(p.line - was)));
      p.to({ swing: -25, roll: 5 }, 600, watch).to({ swing: 20, roll: 0 }, 350, watch);
      expect(worst, JSON.stringify(how)).toBeLessThan(3);
    }
    expect(addressed().to({ swing: -25, turn: 25 }, 700).to({ swing: 20 }, 350).swings[0]!.aim / rad).toBeGreaterThan(12);
  });

  it('stays where it was locked, whatever the hand does, and follows again after another tap', () => {
    const p = addressed().to({ turn: 18 }, 500).stay(400);
    const was = p.line;
    p.tap().stay(100).to({ turn: 45 }, 500).stay(300);
    expect(Math.abs(p.line - was)).toBeLessThan(1);
    p.tap().stay(700);
    expect(Math.abs(p.line - 45)).toBeLessThan(4);
    p.tap().stay(100).to({ roll: 12 }, 300).swing();
    expect(Math.abs(p.putt.aim / rad - 45)).toBeLessThan(4);
  });

  it('keeps to the body from putt to putt, and starts over for somebody who stands elsewhere', () => {
    const p = locked().swing().to({ turn: 15 }, 500);
    p.putter.turn(true);
    expect(Math.abs(p.stay(400).line - 15)).toBeLessThan(4);
    p.putter.turn(false);
    p.to({ turn: 120 }, 900);
    p.putter.turn(true);
    expect(Math.abs(p.stay(600).line)).toBeLessThan(4);
  });

  it('is straight ahead from here when centred', () => {
    const p = addressed().to({ turn: 25 }, 500).stay(300);
    p.putter.centre();
    expect(Math.abs(p.stay(200).line)).toBeLessThan(3);
  });
});

describe('fitPutter', () => {
  const take = (back: number, ms: number, seed = 1) => new Player({ seed }).stay(700).swing(back, ms).samples;
  it('makes somebody’s normal putt a middling one, whether they are gentle or strong', () => {
    for (const [back, ms] of [[14, 450], [25, 350], [55, 300]] as const) {
      const { good, feel } = fitPutter([take(back, ms), take(back * 1.05, ms, 2), take(back * 0.95, ms, 3)]);
      expect(good).toBe(3);
      const { power } = locked({ feel: feel! }).swing(back, ms).putt;
      expect(power).toBeGreaterThan(0.38);
      expect(power).toBeLessThan(0.54);
    }
  });
  it('says what was missing', () => {
    expect(fitPutter([new Player().to({ swing: -40 }, 200).to({ swing: 30 }, 200).samples])).toMatchObject({ good: 0, feel: null, hint: expect.stringContaining('still') });
    expect(fitPutter([addressed().samples])).toMatchObject({ good: 0, hint: expect.stringContaining('Swing back') });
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
