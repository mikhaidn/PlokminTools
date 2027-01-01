/**
 * How many pixels a game draws for each one of the page. Weak TVs can't fill a whole screen of them
 * 60 times a second, and smooth matters more than sharp there, so it takes fewer, a step at a time,
 * until the frames come in time. Where that doesn't help, the picture gets its pixels back.
 */
export interface SharpnessOptions {
  /** Never more than this for each of the page's, however fine the screen is. */
  most?: number;
  /** Nor more than this in all. */
  mostPixels?: number;
  /** Never fewer than this for each of the page's. */
  least?: number;
  /** Frames that take longer than this, in milliseconds, are too slow. */
  slow?: number;
}

const STEP = 0.75;
/** Frames are judged by the average of this long, and of at least a few. */
const LOOK_MS = 1000;
const FEW = 5;
/** A hiccup counts for no more than this, and after a longer wait the game was held, or out of view. */
const [HICCUP_MS, AWAY_MS] = [200, 1000];
/** A page that has just opened is busy with other things, and a new size takes a few frames to settle. */
const [OPENING, SETTLING] = [20, 3];
/** Fewer pixels have helped if frames take less than this part of the time they took. */
const HELPED = 0.9;
/** When they haven't, it only tries again once frames take this much longer still. */
const WORSE = 1.3;

export class Sharpness {
  private readonly most: number;
  private readonly mostPixels: number;
  private readonly least: number;
  private slow: number;
  /** The part of the pixels across that is left, and what there would be with all of them. */
  private share = 1;
  private full = 1;
  private last = -Infinity;
  private ignore = OPENING;
  private frames = 0;
  private took = 0;
  /** How it was before it started to take fewer. */
  private before: { share: number; ms: number } | null = null;

  constructor({ most = 2, mostPixels = Infinity, least = 0.5, slow = 24 }: SharpnessOptions = {}) {
    this.most = most;
    this.mostPixels = mostPixels;
    this.least = least;
    this.slow = slow;
  }

  /** What to multiply the size of a canvas by, which is `w` by `h` on the page. */
  ratio(w = 1, h = 1): number {
    this.full = Math.min(this.most, devicePixelRatio || 1, Math.sqrt(this.mostPixels / Math.max(1, w * h)));
    return Math.max(Math.min(this.full, this.least), this.full * this.share);
  }

  /** Call it with every frame that is drawn. True when `ratio` has changed, so the canvas needs its new size. */
  keepUp(now = performance.now()): boolean {
    const ms = now - this.last;
    this.last = now;
    if (ms > AWAY_MS) return this.start();
    if (this.ignore > 0) {
      this.ignore--;
      return false;
    }
    this.frames++;
    this.took += Math.min(HICCUP_MS, ms);
    if (this.took < LOOK_MS || this.frames < FEW) return false;
    const pace = this.took / this.frames;
    this.start();
    if (pace <= this.slow) {
      this.before = null;
      return false;
    }
    if (this.full * this.share > this.least) {
      this.before ??= { share: this.share, ms: pace };
      return this.take(this.share * STEP);
    }
    const { before } = this;
    this.before = null;
    if (!before || pace < before.ms * HELPED) return false;
    this.slow = pace * WORSE;
    return this.take(before.share);
  }

  private start(): false {
    this.frames = this.took = 0;
    return false;
  }

  private take(share: number): true {
    this.share = share;
    this.ignore = SETTLING;
    return true;
  }
}
