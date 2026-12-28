/** One quick movement, from when it gets going until it has nearly stopped, out of pictures that don't come evenly. Pure. */

/** What something did between two pictures, in upper bodies. */
export interface Move {
  since: number;
  at: number;
  dx: number;
  dy: number;
}
export interface Dash {
  /** The middle of all the ways it went, each at its own time. */
  at: number;
  /** Its fastest, in upper bodies a second. */
  peak: number;
  /** All the way it went, how much of that was sideways, and where that brought it. */
  path: number;
  across: number;
  dx: number;
  dy: number;
}

/** It is over once it has slowed to this share of its fastest, or after this long. */
const SLOWED = 0.45;
const LONGEST_MS = 340;
/** Speed is measured over at least this long. Pictures don't come evenly, so between two of them it means little. */
const OVER_MS = 45;

export class Burst {
  private readonly starts: number;
  /** The last few moves, or all of a movement that is going on. */
  private moves: Move[] = [];
  /** The fastest it has been, or null in between. */
  private peak: number | null = null;

  /** `starts` is how fast is quick, in upper bodies a second. */
  constructor(starts: number) {
    this.starts = starts;
  }

  /** Nothing is going on. */
  get quiet(): boolean {
    return this.peak === null;
  }

  lose(): void {
    this.moves = [];
    this.peak = null;
  }

  /** Returns a movement just after it. */
  feed(move: Move): Dash | null {
    this.moves.push(move);
    const { at } = move;
    const speed = this.speed();
    if (this.peak === null) {
      if (speed < this.starts) {
        while (this.moves.length > 1 && at - this.moves[1]!.since >= OVER_MS) this.moves.shift();
        return null;
      }
      this.peak = 0;
    }
    this.peak = Math.max(this.peak, speed);
    if (speed > SLOWED * this.peak && at - this.moves[0]!.since < LONGEST_MS) return null;

    const { peak, moves } = this;
    this.lose();
    const sum = (of: (m: Move) => number) => moves.reduce((total, m) => total + of(m), 0);
    const far = (m: Move) => Math.hypot(m.dx, m.dy);
    const path = sum(far);
    return { at: sum((m) => (far(m) * (m.since + m.at)) / 2) / path, peak, path, across: sum((m) => Math.abs(m.dx)), dx: sum((m) => m.dx), dy: sum((m) => m.dy) };
  }

  private speed(): number {
    const end = this.moves.at(-1)!.at;
    const from = this.moves.findLastIndex((m) => end - m.since >= OVER_MS);
    const recent = this.moves.slice(Math.max(0, from));
    const [x, y] = [recent.reduce((sum, m) => sum + m.dx, 0), recent.reduce((sum, m) => sum + m.dy, 0)];
    return Math.hypot(x, y) / (Math.max(OVER_MS, end - recent[0]!.since) / 1000);
  }
}
