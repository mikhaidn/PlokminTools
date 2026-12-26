/** One finger on the table: slide to move, tap to turn, flick down to drop, pull down to hurry. Pure. */
import type { Act } from './table.ts';

/** A finger that has gone no further than this, for no longer than that, tapped. */
const TAP_PX = 11;
const TAP_MS = 300;
/** Pulled down this far, the piece hurries. */
const PULL_PX = 34;
/** A flick is judged by the end of it: this fast, and mostly down. */
const FLICK_MS = 90;
const FLICK_SPEED = 0.75;
const FLICK_PX = 30;

interface Point {
  t: number;
  x: number;
  y: number;
}

export class Finger {
  private start: Point | null = null;
  private trail: Point[] = [];
  /** Half balls moved so far. */
  private moved = 0;
  private pulled = false;
  private still = true;

  /**
   * `step` is how many pixels half a ball is, so that the piece stays under the finger, and
   * `middle` where the left half ends: a tap there turns the other way.
   */
  constructor(private readonly say: (act: Act) => void, private readonly step: () => number, private readonly middle: () => number) {}

  down(p: Point): void {
    this.start = p;
    this.trail = [p];
    this.moved = 0;
    this.pulled = false;
    this.still = true;
  }

  move(p: Point): void {
    const { start } = this;
    if (!start) return;
    this.trail = [...this.trail.filter((q) => p.t - q.t < FLICK_MS), p];
    const [dx, dy] = [p.x - start.x, p.y - start.y];
    if (this.still && Math.hypot(dx, dy) < TAP_PX) return;
    this.still = false;
    // Pulling down is never quite straight, so then it takes more to go sideways.
    const step = this.step() * (this.pulled ? 1.6 : 1);
    const by = Math.trunc(dx / step - this.moved);
    if (by && !(dy > FLICK_PX && dy > 2 * Math.abs(dx))) {
      this.moved += by;
      this.say({ do: 'shift', by });
    }
    const pulled = dy > PULL_PX && dy > Math.abs(dx);
    if (pulled && !this.pulled) {
      this.pulled = true;
      this.say({ do: 'soft', on: true });
    }
  }

  up(p: Point): void {
    const { start } = this;
    if (!start) return;
    this.move(p);
    this.start = null;
    if (this.pulled) this.say({ do: 'soft', on: false });
    if (this.still) {
      if (p.t - start.t <= TAP_MS) this.say({ do: 'turn', by: p.x < this.middle() ? -1 : 1 });
      return;
    }
    const from = this.trail[0]!;
    const [dx, dy, ms] = [p.x - from.x, p.y - from.y, Math.max(1, p.t - from.t)];
    if (dy / ms > FLICK_SPEED && dy > 2 * Math.abs(dx) && p.y - start.y > FLICK_PX) this.say({ do: 'drop' });
  }

  /** The system took it away. */
  cancel(): void {
    if (this.start && this.pulled) this.say({ do: 'soft', on: false });
    this.start = null;
  }
}

/** The first finger on `el` plays. */
export function watchFinger(el: HTMLElement, { playing, say, step, middle }: { playing(): boolean; say(act: Act, at: number): void; step(): number; middle(): number }): void {
  let id: number | null = null;
  let now = 0;
  const finger = new Finger((act) => say(act, now), step, middle);
  const point = (e: PointerEvent) => ({ t: (now = e.timeStamp), x: e.clientX, y: e.clientY });
  el.addEventListener('pointerdown', (e) => {
    if (id !== null || !playing() || e.button || (e.target as Element).closest('button, a')) return;
    id = e.pointerId;
    el.setPointerCapture(id);
    finger.down(point(e));
  });
  el.addEventListener('pointermove', (e) => e.pointerId === id && finger.move(point(e)));
  el.addEventListener('pointerup', (e) => {
    if (e.pointerId !== id) return;
    id = null;
    finger.up(point(e));
  });
  el.addEventListener('pointercancel', (e) => {
    if (e.pointerId !== id) return;
    id = null;
    now = e.timeStamp;
    finger.cancel();
  });
  // Otherwise a long press selects or magnifies, and a swipe from the edge can leave the page.
  el.addEventListener('touchstart', (e) => playing() && !(e.target as Element).closest('button, a') && e.preventDefault(), { passive: false });
  el.addEventListener('contextmenu', (e) => playing() && e.preventDefault());
}
