/** What one finger draws while the clock runs: the same on a phone of one's own, and on a part of one that is shared. Pure. */
import { TICKS, ticksOf, type Feel } from './feel.ts';
import { Pen, type Finger, type Stroke } from './pen.ts';
import type { Paper, Spot } from './paper.ts';

/** Turns what a finger does whenever it likes into one place for every tick, and never misses a tap, however short. */
export class Recorder {
  /** What it did since the last tick, oldest first. The first is what it is doing now. */
  private states: Finger[] = [null];

  down(at: Spot): void {
    this.states.push(at);
  }
  move(at: Spot): void {
    if (this.states.at(-1)) this.states[this.states.length - 1] = at;
  }
  up(): void {
    if (this.states.at(-1)) this.states.push(null);
  }
  next(): Finger {
    if (this.states.length > 1) this.states.shift();
    return this.states[0]!;
  }
}

export class Sketch {
  readonly finger = new Recorder();
  readonly pen: Pen;
  private readonly fingers: Finger[] = [];
  private readonly ticks: number;

  constructor(start: Spot, paper: Paper, feel: Feel) {
    this.pen = new Pen(start, paper, feel);
    this.ticks = ticksOf(feel);
  }

  /** Up to this long after the start. */
  until(ms: number): void {
    const now = Math.min(this.ticks, Math.floor((ms * TICKS) / 1000));
    while (this.fingers.length < now) {
      const finger = this.finger.next();
      this.fingers.push(finger);
      this.pen.step(finger);
    }
  }
  get tick(): number {
    return this.fingers.length;
  }
  get done(): boolean {
    return this.fingers.length >= this.ticks;
  }
  get stroke(): Stroke {
    return this.fingers;
  }
  /** Units a second, just now. */
  get pace(): number {
    const [a, b] = [this.pen.track.at(-4), this.pen.track.at(-1)];
    return a && b && !b.z ? (Math.hypot(b.x - a.x, b.y - a.y) * TICKS) / 3 : 0;
  }
}
