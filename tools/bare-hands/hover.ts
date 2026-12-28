/** Choosing by holding a hand over something, from the other side of the room. Pure. */

export interface Dot {
  x: number;
  y: number;
}
export interface Target {
  id: string;
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** A hand has to stay for this long. */
export const HOLD_MS = 1100;
/** What has been filled drains this many times as fast, so a hand that goes missing for a picture or two loses little. */
const DRAIN = 2;
/** No single step counts for more than this. */
const STEP_MS = 120;
/** With `renew(true)`, a hand that was there already counts after this long all the same. */
const PATIENCE_MS = 1500;
/** A hand that is on something already may shiver this far out of it, in pixels. */
const GRIP = 18;

export class Hover {
  private filled = new Map<string, number>();
  /** What a hand was on already when it appeared. It counts once that hand has been away from it. */
  private stale: Set<string> | null = null;
  private last: number | null = null;
  private forgives = false;
  private since: number | null = null;

  /** Something else is on the screen. Nobody chooses from it by accident. With `forgives`, a hand that just stays there is meant after all. */
  renew(forgives = false): void {
    this.filled.clear();
    this.stale = this.since = null;
    this.forgives = forgives;
  }

  /** Call this often. Says what somebody has just chosen. */
  feed(hands: readonly Dot[], targets: readonly Target[], at: number): string | null {
    const ms = this.last === null ? 0 : Math.min(STEP_MS, Math.max(0, at - this.last));
    this.last = at;
    const on = new Set(targets.filter((t) => hands.some((p) => {
      const more = this.filled.get(t.id) ? GRIP : 0;
      return p.x > t.left - more && p.x < t.right + more && p.y > t.top - more && p.y < t.bottom + more;
    })).map((t) => t.id));
    this.stale ??= new Set(on);
    this.since ??= at;
    if (this.forgives && at - this.since > PATIENCE_MS) this.stale.clear();
    for (const id of this.stale) if (!on.has(id)) this.stale.delete(id);

    let chosen: string | null = null;
    for (const { id } of targets) {
      const before = this.filled.get(id) ?? 0;
      const now = on.has(id) && !this.stale.has(id) ? before + ms / HOLD_MS : Math.max(0, before - (DRAIN * ms) / HOLD_MS);
      if (now >= 1) chosen ??= id;
      this.filled.set(id, now >= 1 ? 0 : now);
    }
    return chosen;
  }

  /** How far somebody is with choosing this, 0 to 1. */
  part(id: string): number {
    return this.filled.get(id) ?? 0;
  }

  /** Whether anybody is about to choose something. */
  get busy(): boolean {
    return [...this.filled.values()].some((v) => v > 0);
  }
}
