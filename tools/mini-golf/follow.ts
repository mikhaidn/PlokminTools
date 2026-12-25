/**
 * Draws a club that somebody really holds. Its readings are late, uneven and sometimes out of
 * order, so it is drawn a little ahead of the last one, at the speed it had, and eased. Pure.
 */

/** Never guess further ahead than this. */
const AHEAD_MS = 45;
/** Speed is measured over at least this long, or uneven times would shake it. */
const SPAN_MS = 24;
const KEEP_MS = 120;
/** How closely it follows what it knows. */
const EASE_MS = 16;

export interface Swinging {
  along: number;
  across: number;
}

export class Follower {
  private readings: (Swinging & { at: number })[] = [];
  private drawn: Swinging | null = null;

  /** `at` is when it was held like this, on this page's clock. False when something newer is already known. */
  hear({ at, along, across }: Swinging & { at: number }): boolean {
    const last = this.readings.at(-1);
    if (last && at <= last.at && last.at - at < 1000) return false;
    // A clock that has been set again, or a phone that was away.
    if (last && Math.abs(at - last.at) > 1000) this.readings = [];
    this.readings.push({ at, along, across });
    while (this.readings[0]!.at < at - KEEP_MS) this.readings.shift();
    return true;
  }

  /** Where to draw it now, `ms` after the last time. */
  draw(now: number, ms: number): Swinging {
    const last = this.readings.at(-1);
    if (!last) return { along: 0, across: 0 };
    const from = this.readings.findLast((r) => r.at <= last.at - SPAN_MS);
    const ahead = from ? Math.min(AHEAD_MS, Math.max(0, now - last.at)) / (last.at - from.at) : 0;
    const to = { along: last.along + (last.along - (from?.along ?? 0)) * ahead, across: last.across + (last.across - (from?.across ?? 0)) * ahead };
    const t = 1 - Math.exp(-ms / EASE_MS);
    const was = this.drawn ?? to;
    this.drawn = { along: was.along + (to.along - was.along) * t, across: was.across + (to.across - was.across) * t };
    return this.drawn;
  }
}
