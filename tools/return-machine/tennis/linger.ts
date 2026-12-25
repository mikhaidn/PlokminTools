/**
 * Which moment to draw. Word of a swing always comes a little after the ball was met, and by then
 * the ball would be drawn past the player. So it slows down at the racket for as long as that word
 * can take, stays on the strings for an instant, and then leaves from there, catching up on the way.
 * The rules never notice: they run on the real clock, and only the picture falls behind.
 *
 * Times are in ticks. Pure, apart from what it remembers of the last frame.
 */

/** Share of its speed the ball loses while it waits for a swing. */
const SLOW = 0.7;
/** How long word of a swing takes: the phone has to see it slow down, and then send it. */
const WORD = 11;
/** Time on the strings: for a touch, and more for a full hit. That is where weight comes from. */
const HOLD = 3;
const HOLD_MORE = 5;
/** The picture makes up most of what it is behind in about this long. */
const CATCH_UP = 36;
/** For a racket whose every move is known, word is complete this long after the ball was due. */
const LATE = 4;
/** A hit found this close to the last one is the same one, worked out again. */
const SAME = 12;
/** History only goes back so far. */
const MOST = 60;

export interface Moment {
  now: number;
  /** When the ball now coming reaches the player, or null when none is. */
  due: number | null;
  /** The last time a racket met the ball. */
  hit: { tick: number; force: number } | null;
  /** How far behind the screen is, in ticks: swings come that much later. */
  delay: number;
  /** Up to which tick a real racket is known. Then the picture waits for that, and for no longer. */
  known?: number;
}

export class Linger {
  private last = 0;
  private behind = 0;
  private hold = 0;
  private met: number | null = null;

  /** The tick to draw, with its fraction. `fresh` says the ball was only now found to have been hit. */
  at({ now, due, hit, delay, known }: Moment): { tick: number; fresh: boolean } {
    const dt = Math.max(0, now - this.last);
    this.last = now;
    const recent = hit !== null && now - hit.tick < MOST;
    const fresh = recent && (this.met === null || Math.abs(hit.tick - this.met) > SAME);
    if (hit) this.met = hit.tick;
    const unsure = recent && known !== undefined && known < hit.tick;
    const waiting = due !== null && now >= due && (known === undefined ? now - due < WORD + delay : known < due + LATE);
    if (fresh) {
      this.behind = Math.max(0, now - hit.tick);
      this.hold = HOLD + HOLD_MORE * hit.force;
    } else if (this.hold > 0 || unsure) {
      this.behind += unsure ? dt : Math.min(dt, this.hold);
      this.hold -= dt;
    } else if (waiting) this.behind += dt * SLOW;
    else this.behind *= Math.exp(-dt / CATCH_UP);
    this.behind = Math.min(MOST, this.behind);
    return { tick: now - this.behind, fresh };
  }

  /** Nothing in play, so nothing to be behind on. */
  reset(now: number): number {
    this.last = now;
    this.behind = this.hold = 0;
    return now;
  }
}
