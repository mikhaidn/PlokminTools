import { describe, expect, it } from 'vitest';
import type { MotionSample } from '../../src/motion/peak.ts';
import { axisAngle, mul, type Quat } from '../../src/motion/quat.ts';
import { AIM_FULL, TURN } from './game.ts';
import { fitPutter, pullFrom, Putter, readClub, STANDARD_PUTTER, type PutterEvent, type PutterFeel } from './putter.ts';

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
  private at: Pose = [HANG, 0, 0];
  private readonly stance: number;
  constructor({ stance = 0, feel, at = [HANG, 0, 0], up = true }: { stance?: number; feel?: PutterFeel; at?: Pose; up?: boolean } = {}) {
    this.putter = new Putter(feel);
    this.putter.turn(up);
    this.stance = stance;
    this.at = at;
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
  thumb(down = true): this {
    if (down) this.putter.press(this.t);
    else this.putter.lift();
    return this;
  }
  tap(): this {
    this.putter.centre(this.samples.at(-1)!.q);
    return this;
  }
  stay = (ms: number) => this.to(this.at, ms);
  face = (right: number) => this.to([HANG, right, 0], 500).stay(300);
  back = (by: number, ms = 500) => this.to([HANG, this.at[1], -by], ms);
  through = (by: number, ms: number) => this.to([HANG, this.at[1], by], ms);
  /** Back and through, by so many degrees, `ms` for the way through. */
  swing = (back: number, ms: number) => this.back(back).through(back * 0.8, ms).stay(300);
  get did(): string {
    return this.events.map((e) => (e.k === 'swing' && !e.real ? 'practice' : e.k)).join(' ');
  }
  get swings() {
    return this.events.filter((e) => e.k === 'swing');
  }
  get putt(): Extract<PutterEvent, { k: 'swing' }> {
    const e = this.swings.find((e) => e.real);
    if (!e) throw new Error(`No putt: ${this.did}`);
    return e;
  }
}
/** At the ball, with the thumb down. */
const ready = (how?: ConstructorParameters<typeof Player>[0]) => new Player(how).stay(600).thumb().stay(300);

describe('a putt', () => {
  it('is a swing with the thumb down, however the player stands', () => {
    for (const stance of [0, 45, 90, -90]) {
      const p = ready({ stance }).swing(25, 350);
      expect(p.did).toBe('ready swing');
      expect(p.putt.aim).toBeCloseTo(0, 1);
      expect(p.putt.power).toBeGreaterThan(0.2);
      expect(p.putt.power).toBeLessThan(0.8);
    }
  });

  it('is harder for a longer or quicker swing, and gentle for a small one', () => {
    const power = (back: number, ms: number) => ready().swing(back, ms).putt.power;
    expect(power(40, 350)).toBeGreaterThan(power(20, 350) * 1.5);
    expect(power(20, 250)).toBeGreaterThan(power(20, 450) * 1.3);
    expect(power(10, 500)).toBeLessThan(0.2);
  });

  it('strikes where the phone rested, halfway through the swing', () => {
    const p = ready();
    const began = p.samples.at(-1)!.t;
    p.swing(30, 400);
    // 500 back, then 30 of the 54 degrees through.
    expect(p.putt.t - began).toBeGreaterThan(680);
    expect(p.putt.t - began).toBeLessThan(760);
  });

  it('happens once, until the next turn and the next press of the thumb', () => {
    const p = ready().swing(25, 350).swing(25, 350);
    expect(p.did).toBe('ready swing practice');
    p.putter.turn(true);
    expect(p.swing(25, 350).did).toBe('ready swing practice practice');
    expect(p.thumb(false).thumb().stay(300).swing(25, 350).did).toBe('ready swing practice practice ready swing');
  });
});

describe('practice', () => {
  it('is every swing without the thumb, as often as somebody likes, and says how hard it was', () => {
    const p = new Player().stay(600).swing(25, 350).swing(25, 350);
    p.back(25).through(20, 350).back(25).through(20, 350);
    expect(p.did).toBe('practice practice practice practice');
    expect(p.swings[0]!.power).toBeCloseTo(ready().swing(25, 350).putt.power, 1);
  });

  it('is also a swing whose thumb came down on the way through, or went up before the ball', () => {
    const late = new Player().stay(600).back(30).through(-20, 100).thumb().through(25, 350);
    expect(late.did).not.toContain('swing');
    expect(ready().back(30).thumb(false).through(25, 350).did).toBe('ready practice');
    // On the way back is in time.
    expect(new Player().stay(600).back(15, 250).thumb().back(30, 300).through(25, 350).did).toBe('ready swing');
  });

  it('is all there is while somebody else is up', () => {
    expect(ready({ up: false }).swing(25, 350).did).toBe('practice');
  });
});

describe('nothing is struck by', () => {
  it('waiting, turning around, shifting about or a slow swing', () => {
    expect(ready().stay(3000).did).toBe('ready');
    expect(ready().face(25).face(-25).face(0).did).toBe('ready');
    expect(ready().to([HANG + 5, 3, 4], 200).to([HANG, 0, 0], 200).did).toBe('ready');
    const slow = ready().swing(12, 2800);
    expect(slow.did).toBe('ready');
    expect(slow.stay(1000).swing(25, 350).did).toBe('ready swing');
  });

  it('lifting the phone to look at it, and lowering it again', () => {
    const p = ready().to([40, 0, 0], 600).stay(500).to([HANG, 0, 0], 600).stay(600);
    // Ready again, once it is back at the ball.
    expect(p.did).toBe('ready ready');
    expect(p.swing(25, 350).did).toBe('ready ready swing');
  });

  it('a push towards the hole before the swing', () => {
    const p = ready().through(10, 250).back(30, 450);
    expect(p.did).toBe('ready');
    expect(p.through(25, 350).did).toBe('ready swing');
  });
});

describe('the line', () => {
  it('turns with the phone while it hangs, whatever way it leans', () => {
    for (const up of [HANG, -60]) {
      const p = ready({ at: [up, 0, 0] });
      for (const right of [30, -30, 16]) p.to([up, right, 0], 400);
      p.stay(300);
      expect(p.did).toBe('ready');
      expect(p.putter.club.aim).toBeCloseTo(0.4, 1);
      p.to([up, 16, -25], 500).to([up, 16, 20], 350);
      expect(p.putt.aim).toBeCloseTo(0.4, 1);
    }
  });

  it('can be turned in the middle of a swing, but not by a little twist', () => {
    const swing = (right: number) => ready().to([HANG, right, -25], 500).to([HANG, right, 20], 350).putt.aim * 40;
    expect(swing(20)).toBeGreaterThan(12);
    expect(swing(20)).toBeLessThan(20);
    expect(swing(-20)).toBeLessThan(-12);
    expect(Math.abs(swing(4))).toBeLessThan(1);
  });

  it('is straight ahead at first, and after a tap, but not after one in the middle of a swing', () => {
    const p = new Player({ at: [HANG, 50, 0] }).stay(600);
    expect(p.putter.club.aim).toBeCloseTo(0, 1);
    expect(p.face(62).putter.club.aim).toBeCloseTo(0.3, 1);
    expect(p.tap().stay(100).putter.club.aim).toBeCloseTo(0, 1);
    p.face(74).back(25).tap().through(20, 350);
    expect(p.swings[0]!.aim).toBeCloseTo(0.3, 1);
  });

  it('brings the view around for somebody who keeps turning, and starts from the front with the next putt', () => {
    for (const way of [1, -1]) {
      const p = ready().to([HANG, way * 100, 0], 2500).stay(400);
      const turns = p.events.flatMap((e) => (e.k === 'turn' ? [e.way] : []));
      expect(turns).toEqual([way, way, way]);
      const all = (p.putter.club.aim * AIM_FULL + turns.length * way * TURN) / rad;
      expect(Math.abs(all - way * 100)).toBeLessThan(2);
      expect(p.swing(25, 350).putt.aim).toBeCloseTo(way * 0.25, 1);
      // Facing the screen again is straight ahead again.
      p.to([HANG, way * 12, 0], 1500).stay(300).putter.turn(true);
      expect(p.stay(200).putter.club.aim).toBeCloseTo(way * 0.3, 1);
    }
  });

  it('starts over for somebody who holds the phone another way', () => {
    const p = ready({ up: false }).face(100);
    p.putter.turn(true);
    expect(p.stay(400).putter.club.aim).toBeCloseTo(0, 1);
    expect(p.did).toBe('');
  });
});

describe('the club', () => {
  const at = (p: Player) => {
    const { along, across } = p.putter.club;
    return [Math.round(along * 90) + 0, Math.round(across * 90) + 0];
  };
  it('goes where the phone goes, before anything has been learned about it', () => {
    const near = (p: Player, to: number) => {
      expect(Math.abs(at(p)[0]! - to)).toBeLessThan(2);
      expect(Math.abs(at(p)[1]!)).toBeLessThan(2);
    };
    near(new Player().to([HANG - 24, 0, 0], 300), -20);
    near(ready().back(30), -30);
    near(ready().through(30, 400), 30);
    expect(Math.abs(Math.abs(at(ready({ stance: 90 }).through(20, 400))[1]!) - 20)).toBeLessThan(2);
    expect(ready().putter.club.ready).toBe(true);
  });

  it('swings along the line, also after turning and after the phone’s north has drifted', () => {
    expect(at(ready().face(20).to([HANG, 20, 0], 100)).map(Math.abs)).toEqual([0, 0]);
    const p = new Player({ stance: 50 }).stay(600);
    expect(Math.abs(at(p.back(30))[1]!)).toBeGreaterThan(15);
    p.through(0, 400).stay(500);
    for (let i = 0; i < 8; i++) p.swing(25, 350).through(0, 300).stay(400);
    const [along, across] = at(p.back(30));
    expect(along).toBeLessThan(-28);
    expect(Math.abs(across!)).toBeLessThan(6);
  });

  it('finds the ball again where the phone hangs still for a while', () => {
    const p = ready().to([HANG + 15, 0, 0], 400).stay(1300);
    expect(at(p)).toEqual([0, 0]);
    expect(p.did).toBe('ready');
  });

  it('is checked on arrival', () => {
    expect(readClub(JSON.parse(JSON.stringify(ready().putter.club)))).toMatchObject({ ready: true });
    for (const bad of [null, 3, {}, { aim: 2, along: 0, across: 0, ready: true }, { aim: 0, along: NaN, across: 0, ready: true }, { aim: 0, along: 0, across: 0 }]) expect(readClub(bad)).toBeNull();
  });
});

describe('fitPutter', () => {
  const take = (back: number, ms: number) => new Player().stay(700).swing(back, ms).samples;
  it('makes somebody’s normal putt a middling one, whether they are gentle or strong', () => {
    for (const [back, ms] of [[14, 450], [25, 350], [55, 300]] as const) {
      const { good, feel } = fitPutter([take(back, ms), take(back * 1.05, ms), take(back * 0.95, ms)]);
      expect(good).toBe(3);
      const { power } = ready({ feel: feel! }).swing(back, ms).putt;
      expect(power).toBeGreaterThan(0.35);
      expect(power).toBeLessThan(0.56);
    }
  });
  it('says what was missing', () => {
    expect(fitPutter([new Player().swing(30, 300).samples])).toMatchObject({ good: 0, feel: null, hint: expect.stringContaining('still') });
    expect(fitPutter([new Player().stay(800).samples])).toMatchObject({ good: 0, hint: expect.stringContaining('Swing back') });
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
