/**
 * From a finger to what a fighter means to do. The finger is the fighter: drag and they run, tap somewhere else and they
 * leap there, hold still and they brace. A phone runs this while somebody draws, and the fight runs on what comes out, so
 * what people see under their finger is what happens, until somebody gets in the way. Pure.
 */
import { TICKS, ticksOf, type Feel } from './feel.ts';
import { keepAnywhere, keepOn, panelAt, type Paper, type Spot } from './paper.ts';

/** Half as wide as a fighter. */
export const R = 1.05;
/** A tap closer than this takes hold of them, and doesn't make them leap. */
export const GRAB = 2;
/** They never walk off by themselves, and always stop this far from the edge. */
const MARGIN = 0.5;
const FURTHEST = 13;
/** Held still for this many ticks, they brace, and then a finger may tremble this much. */
const PLANT = 7;
const TREMBLE = 0.9;

/** Where the finger is, or null while it is up. */
export type Finger = Spot | null;
/** One for every tick, from the start. Those that are missing at the end are null. */
export type Stroke = readonly Finger[];

export interface Step {
  x: number;
  y: number;
  /** How high off the page: 0 is on it. */
  z: number;
  /** They come down here, this moment. */
  lands?: true;
  /** Feet planted: whoever runs into them bounces off. */
  braced?: true;
}
/** What somebody would do if nobody got in the way, tick by tick. */
export type Track = readonly Step[];

interface Leap {
  from: Spot;
  to: Spot;
  ticks: number;
  age: number;
}

export class Pen {
  readonly track: Step[] = [];
  ink: number;
  leap: Leap | null = null;
  /** How many leaps are left. */
  leaps: number;
  private at: Spot;
  private stuck = 0;
  private still = 0;
  private was: Finger = null;
  /** Tapped here, and not gone there yet. */
  private wanted: Spot | null = null;
  private readonly paper: Paper;
  private readonly feel: Feel;

  constructor(start: Spot, paper: Paper, feel: Feel) {
    this.at = { x: start.x, y: start.y };
    this.paper = paper;
    this.feel = feel;
    this.ink = feel.ink;
    this.leaps = feel.leaps;
  }

  /** How much ink there was. */
  get full(): number {
    return this.feel.ink;
  }
  get spot(): Spot {
    return this.at;
  }

  step(finger: Finger): Step {
    if (finger && !this.was && Math.hypot(finger.x - this.at.x, finger.y - this.at.y) > GRAB) this.wanted = finger;
    this.was = finger;
    const step = this.move(finger);
    this.track.push(step);
    return step;
  }

  private move(finger: Finger): Step {
    const braced = this.still >= PLANT;
    if (this.leap) {
      this.still = 0;
      return this.fly(this.leap);
    }
    if (this.stuck > 0) this.stuck--;
    else if (this.wanted) {
      const to = this.wanted;
      this.wanted = null;
      if (this.jump(to)) return this.fly(this.leap!);
    } else if (finger) {
      const far = Math.hypot(finger.x - this.at.x, finger.y - this.at.y);
      if (far < (braced ? TREMBLE : 0.25) || !this.run(finger)) this.still++;
      else this.still = 0;
      if (this.still >= PLANT && this.ink > 0) {
        this.ink = Math.max(0, this.ink - this.feel.braceInk / TICKS);
        return { ...this.at, z: 0, braced: true };
      }
      return { ...this.at, z: 0 };
    }
    this.still = 0;
    return { ...this.at, z: 0 };
  }

  /** False when they are as close as they get. */
  private run(finger: Spot): boolean {
    const to = keepOn(this.paper[panelAt(this.paper, this.at.x, this.at.y)]!, finger.x, finger.y, MARGIN);
    const [dx, dy] = [to.x - this.at.x, to.y - this.at.y];
    const far = Math.hypot(dx, dy);
    const go = Math.min(far, this.feel.speed / TICKS, this.ink);
    if (go < 0.02) return false;
    this.ink -= go;
    this.at = { x: this.at.x + (dx / far) * go, y: this.at.y + (dy / far) * go };
    return true;
  }

  /** As far towards it as there is ink for. False when there is hardly any, or they have leapt already. */
  private jump(to: Spot): boolean {
    if (!this.leaps) return false;
    const [dx, dy] = [to.x - this.at.x, to.y - this.at.y];
    const far = Math.hypot(dx, dy);
    const go = Math.min(far, FURTHEST, this.ink - this.feel.leapInk);
    if (go < 1) return false;
    this.ink -= go + this.feel.leapInk;
    this.leaps--;
    const end = keepAnywhere(this.paper, this.at.x + (dx / far) * go, this.at.y + (dy / far) * go, MARGIN);
    this.leap = { from: this.at, to: end, ticks: Math.max(1, Math.round((this.feel.leapTime + go * 0.016) * TICKS)), age: 0 };
    return true;
  }

  private fly(leap: Leap): Step {
    const part = ++leap.age / leap.ticks;
    this.at = { x: leap.from.x + (leap.to.x - leap.from.x) * part, y: leap.from.y + (leap.to.y - leap.from.y) * part };
    if (part < 1) return { ...this.at, z: 4 * part * (1 - part) * (1.6 + leap.ticks * 0.04) };
    this.at = leap.to;
    this.leap = null;
    this.stuck = Math.round(this.feel.landing * TICKS);
    return { ...this.at, z: 0, lands: true };
  }
}

/** The whole plan at once. A leap that is still in the air when time is up comes down where it was going. */
export function trace(start: Spot, stroke: Stroke, paper: Paper, feel: Feel): Track {
  const pen = new Pen(start, paper, feel);
  const ticks = ticksOf(feel);
  for (let i = 0; i < ticks || (pen.leap && i < ticks + TICKS); i++) pen.step(i < ticks ? (stroke[i] ?? null) : null);
  return pen.track;
}
