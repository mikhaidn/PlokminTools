/**
 * Which side of the body a phone is held on, from where its top edge points. Straight ahead or
 * straight up says nothing. A side must be held briefly to count, so a follow-through doesn't.
 */
import { headDirection, type Quat } from './quat.ts';

const ENTER = 0.4;
const LEAVE = 0.25;
const HOLD_MS = 180;

export class Stance {
  side: 1 | -1 | null = null;
  private candidate: 1 | -1 | null = null;
  private since = 0;

  /** Returns true when the side has changed. */
  update(q: Quat, now: number): boolean {
    const across = headDirection(q)[0];
    const seen = across > ENTER || (this.side === 1 && across > LEAVE) ? 1 : across < -ENTER || (this.side === -1 && across < -LEAVE) ? -1 : null;
    if (seen !== this.candidate) {
      this.candidate = seen;
      this.since = now;
    }
    if (seen === this.side || now - this.since < HOLD_MS) return false;
    this.side = seen;
    return true;
  }
}
