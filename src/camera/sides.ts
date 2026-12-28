/**
 * Two people in front of one camera each have a side. When one gets too close to the line between
 * them, their arms get in each other's way and the tracker mixes up their hands. This says who
 * should step back, and which way. Pure.
 */
import { between, sizeOf, type Body } from './body.ts';

export type Way = 'left' | 'right';
export interface Side {
  /** Which way they should go, as they see themselves. Null while they stand well, or can't be seen. */
  step: Way | null;
  /** They are on the line, or over it. What their hands do there may be somebody else's. */
  over: boolean;
  /** How far from the line, -1 to 1 across what the picture shows. Null for somebody who can't be seen. */
  x: number | null;
}

/** All in upper bodies, from the line to the middle of the chest. Closer than the first is too close, and the second is far enough again. */
const [CLOSE, CLEAR] = [0.6, 0.85];
/** In a small room it is only so much of what they had at the start. */
const [CLOSE_PART, CLEAR_PART] = [0.6, 0.8];
const [OVER, OVER_PART] = [0.15, 0.4];
/** Swaying and reaching for something isn't walking over. */
const PATIENCE_MS = 350;

const NOTHING: Side = { step: null, over: false, x: null };

export class Sides {
  /** Halfway between where they stood at the start: across the picture, 0 to 1. */
  line = 0.5;
  /** How far each stood from it at the start. Null until everybody has been seen. */
  private room: number[] | null = null;
  private readonly since: (number | null)[] = [null, null];
  private readonly steps: (Way | null)[] = [null, null];

  /** `found` has everybody by place, from left to right, and `width` is the picture's, in its own heights. */
  see(found: readonly (Body | null)[], at: number, width: number): Side[] {
    if (found.length !== 2) return found.map(() => NOTHING);
    const stand = found.map((b) => b && { x: between(b.shoulders).x / width, size: sizeOf(b) / width });
    const [a, b] = stand;
    if (!this.room && a && b) {
      this.line = (a.x + b.x) / 2;
      this.room = [(this.line - a.x) / a.size, (b.x - this.line) / b.size];
    }
    return stand.map((p, n) => {
      if (!p) {
        this.since[n] = null;
        return { ...NOTHING, step: this.steps[n]! };
      }
      const far = ((p.x - this.line) * (n ? 1 : -1)) / p.size;
      const had = this.room?.[n] ?? Infinity;
      const wrong = far < (this.steps[n] ? Math.min(CLEAR, CLEAR_PART * had) : Math.min(CLOSE, CLOSE_PART * had));
      this.since[n] = wrong ? (this.since[n] ?? at) : null;
      this.steps[n] = wrong && (this.steps[n] || at - this.since[n]! >= PATIENCE_MS) ? (n ? 'right' : 'left') : null;
      const reach = p.x < this.line ? this.line : 1 - this.line;
      return { step: this.steps[n]!, over: far < Math.min(OVER, OVER_PART * had), x: Math.min(1, Math.max(-1, (p.x - this.line) / reach)) };
    });
  }
}
