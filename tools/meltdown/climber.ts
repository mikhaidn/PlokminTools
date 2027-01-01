/** A climb as it happens: ticks as time passes, and what there is to hear and feel. */
import { heightOf, newClimb, stepClimb, type Climb } from './climb.ts';
import { clang, thud, weather } from './sound.ts';
import { TICK, type Aim } from './swing.ts';
import type { Mountain } from './mountain.ts';
import type { MountainView, Snowman } from './view.ts';

/** After a longer pause than this, in ticks, it goes on where it was instead of catching up. */
const MAX_CATCH_UP = 24;
const CLANG_MS = 50;

export class Climber {
  climb: Climb;
  before: Climb;
  /** How much of the next tick has passed. */
  part = 1;
  private due = 0;
  private lastClang = 0;
  private readonly wind = weather();

  constructor(
    private readonly view: MountainView,
    private mountain: Mountain,
    climb: Climb = newClimb(mountain),
    /** With every tick in which something ended: a fall, or the climb. */
    private readonly ended: (now: Climb) => void = () => undefined,
  ) {
    this.climb = this.before = climb;
  }

  put(climb: Climb, mountain = this.mountain): void {
    this.mountain = mountain;
    this.climb = this.before = climb;
    this.due = 0;
  }

  /** This much time has passed, with the hand here. */
  advance(ms: number, aim: Aim): void {
    this.due += ms / 1000 / TICK;
    if (this.due > MAX_CATCH_UP) this.due = 1;
    for (; this.due >= 1; this.due--) this.tick(aim);
    this.part = this.due;
  }

  /** How to draw him now. */
  get moving(): Pick<Snowman, 'from' | 'to' | 'part'> {
    return { from: this.before.s, to: this.climb.s, part: this.part };
  }

  /** How windy it is where he is. */
  blow(on: boolean): void {
    const { s } = this.climb;
    this.wind(heightOf(s), Math.hypot(s.vx, s.vy), on);
  }

  private tick(aim: Aim): void {
    this.before = this.climb;
    this.climb = stepClimb(this.climb, aim, this.mountain);
    const { s } = this.climb;
    const now = performance.now();
    if (s.hold && s.clang > 1.2 && now - this.lastClang > CLANG_MS) {
      this.lastClang = now;
      const hard = Math.min(1, s.clang / 12);
      clang(s.hold, hard);
      this.view.clang(s, s.hold, hard);
    }
    if (s.thud > 1.8) {
      const hard = Math.min(1, s.thud / 18);
      thud(hard);
      this.view.thud(s, hard);
      if (hard > 0.4) navigator.vibrate?.(40);
    }
    if (this.climb.fell || (this.climb.top && !this.before.top)) this.ended(this.climb);
  }
}
