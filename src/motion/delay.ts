/**
 * How far the picture on this screen is behind the page that draws it. A TV can add a tenth of a
 * second or more, so somebody who moves in time with what they see moves that much late. It belongs
 * to the screen and not to a player or a game, so every game here reads the same number.
 */
const KEY = 'plokmin:screen-delay';
export const MOST_DELAY = 400;

/** In milliseconds. Take it off the time of anything done in answer to the picture. */
export function screenDelay(): number {
  const ms = Number(localStorage.getItem(KEY));
  return ms > 0 && ms <= MOST_DELAY ? ms : 0;
}

export function saveScreenDelay(ms: number): void {
  if (ms > 0) localStorage.setItem(KEY, String(Math.round(ms)));
  else localStorage.removeItem(KEY);
}

// ---------- Measuring it ----------

/** The ball in the check lands this often. */
export const BEAT_MS = 900;
/** The first taps only find the rhythm. */
const WARM_UP = 2;
export const TAPS = 8;
/** Half the taps have to be this close to the middle one. */
const STEADY_MS = 40;
/** A tap this long before the ball lands is early for that landing, and not very late for the one before. */
const EARLY_MS = 200;

export interface Reading {
  /** Taps that count so far, up to TAPS. */
  count: number;
  /** Null until there are enough of them, close enough together. */
  delay: number | null;
  /** Enough taps, but all over the place. */
  uneven: boolean;
}

const middle = (values: readonly number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

/** `taps` are times on the screen's clock, and the ball lands at `start` and every beat after that. */
export function readTaps(taps: readonly number[], start: number): Reading {
  const late = taps.slice(WARM_UP).slice(-TAPS).map((t) => ((((t - start + EARLY_MS) % BEAT_MS) + BEAT_MS) % BEAT_MS) - EARLY_MS);
  if (late.length < TAPS) return { count: late.length, delay: null, uneven: false };
  const typical = middle(late);
  const uneven = middle(late.map((l) => Math.abs(l - typical))) > STEADY_MS;
  return { count: TAPS, delay: uneven ? null : Math.min(MOST_DELAY, Math.max(0, Math.round(typical))), uneven };
}
