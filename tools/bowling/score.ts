/** Ten-pin scoring for a game of any length. The last frame gets the extra balls. Pure. */
export const PINS = 10;

export interface FrameScore {
  /** What goes in the small boxes: "X", "/", "–" or a number. */
  marks: readonly string[];
  /** Running total, once every ball this frame counts has been bowled. */
  total: number | null;
}

export interface Card {
  frames: readonly FrameScore[];
  /** Every pin so far, with the bonuses already earned. */
  total: number;
  /** The next ball: which frame, which ball of it, and whether it faces a new rack. Null when finished. */
  next: { frame: number; ball: number; fresh: boolean } | null;
}

const mark = (n: number) => (n === 0 ? '–' : String(n));

export function scoreCard(rolls: readonly number[], length: number): Card {
  const frames: FrameScore[] = [];
  let next: Card['next'] = null;
  let i = 0;
  let total = 0;
  let settled = true;
  for (let f = 0; f < length; f++) {
    const last = f === length - 1;
    const [a, b] = [rolls[i], rolls[i + 1]];
    const strike = a === PINS;
    const spare = !strike && a !== undefined && b !== undefined && a + b === PINS;
    const counted = strike || spare ? 3 : 2;
    const size = last ? counted : strike ? 1 : 2;
    const own = rolls.slice(i, i + size);

    const bonus = rolls.slice(i, i + counted);
    total += bonus.reduce((x, y) => x + y, 0);
    settled &&= bonus.length === counted;
    frames.push({ marks: last ? lastMarks(own) : strike ? ['', 'X'] : own.map((n, k) => (k === 1 && spare ? '/' : mark(n))), total: settled ? total : null });

    if (!next && own.length < size) next = { frame: f, ball: own.length, fresh: isFresh(a, b) };
    i += own.length;
  }
  return { frames, total, next };
}

/** In the last frame, clearing the pins brings a new rack. */
function isFresh(a: number | undefined, b: number | undefined): boolean {
  if (a === undefined) return true;
  return b === undefined ? a === PINS : a < PINS || b === PINS;
}

function lastMarks([a, b, c]: readonly number[]): string[] {
  const out: string[] = [];
  if (a !== undefined) out.push(a === PINS ? 'X' : mark(a));
  if (b !== undefined) out.push(a === PINS ? (b === PINS ? 'X' : mark(b)) : a! + b === PINS ? '/' : mark(b));
  if (c !== undefined) out.push(a === PINS && b! < PINS ? (b! + c === PINS ? '/' : mark(c)) : c === PINS ? 'X' : mark(c));
  return out;
}
