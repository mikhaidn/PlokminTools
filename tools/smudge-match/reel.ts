/**
 * How a fight is shown. It has been worked out already, so the picture knows what is coming: time slows down before the
 * blow lands, stops on it, and hurries on. Every moment has several ways to be staged, and none comes up twice in a row. Pure.
 */
import { TICKS, type Feel } from './feel.ts';
import type { Happening, Take } from './fight.ts';

/** Ways to stage a big moment. */
const BIG = {
  /** The page flips to its negative, in silhouettes. */
  negative: 4,
  /** Both pairs of eyes, in panels of their own, just before. */
  cutin: 4,
  /** A jagged burst of colour. */
  burst: 4,
  /** Everything rushes at one point. */
  lines: 3,
  /** Dots and flat colour, as if it was printed in 1963. */
  pop: 3,
  /** Nothing but white paper, two small figures and a small word. */
  quiet: 1.2,
} as const;
export type Staging = keyof typeof BIG;
export const STAGINGS = Object.keys(BIG) as Staging[];

const WORDS = {
  hit: ['THWAP!', 'KRAK!', 'BONK!', 'SMEK!', 'WHUMP!', 'BIFF!', 'SPLOTCH!'],
  slam: ['THOOM!', 'SPLAT!', 'STOMP!', 'BA-DOOM!', 'KA-THUNK!'],
  miss: ['THUD.', 'TMP.', 'PLOP.'],
  block: ['NOPE!', 'DENIED!', 'BOING!', 'NOT TODAY!', 'SOLID.'],
  clash: ['KLANG!', 'SAME IDEA!', 'JINX!', 'KLONK!'],
  ghost: ['BOO!', 'FROM BEYOND!', 'THUMP!'],
  out: ['SMUDGED!', 'WIPED OUT!', 'ERASED!', 'OFF THE PAGE!', 'RUBBED OUT!'],
  walked: ['WHOOPS.', 'BYE THEN.', 'AS PLANNED?', 'TYPO!'],
  close: ['!?', 'PHEW', 'WHIFF', 'SO CLOSE'],
  quiet: ['pok.', 'tup.', 'oh.', 'fwip.'],
} as const;
type Word = keyof typeof WORDS;

/** What the editor writes beside things in red pencil, now and then. */
const NOTES: Partial<Record<Word, readonly string[]>> = {
  hit: ['too much?', 'ouch', 'more of this', 'is that legal'],
  slam: ['nice feet', 'subtle', 'who approved this'],
  miss: ['why?', 'nobody there', 'bold choice', 'see me after'],
  block: ['ha', 'rude', 'good posture'],
  clash: ['get a room', 'great minds'],
  ghost: ['let it go', 'is this canon?'],
  walked: ['spelling', 'we’ll fix it in print', 'cut this', 'typo'],
  close: ['phew', 'paper-thin'],
};

/** Deals from a set so that whatever was used lately is unlikely, and never comes twice in a row. */
export class Deck {
  private readonly ago = new Map<string, number>();
  private readonly roll: () => number;

  constructor(roll: () => number = Math.random) {
    this.roll = roll;
  }
  pick<T extends string>(from: readonly T[], weight: (of: T) => number = () => 1): T {
    const odds = from.map((name) => weight(name) * Math.min(4, this.ago.get(name) ?? 3));
    let at = this.roll() * odds.reduce((a, b) => a + b, 0);
    let chosen = from.findIndex((_, i) => odds[i]! > 0 && (at -= odds[i]!) < 0);
    if (chosen < 0) chosen = 0;
    for (const name of from) this.ago.set(name, name === from[chosen] ? 0 : (this.ago.get(name) ?? 3) + 1);
    return from[chosen]!;
  }
  maybe(share: number): boolean {
    return this.roll() < share;
  }
}

export interface Cue {
  tick: number;
  /** When it is shown, in ms from the start, and for how long time stops then. */
  at: number;
  hold: number;
  what: Happening;
  /** How it is staged, for the few that matter most. */
  big: Staging | null;
  word: string;
  note: string;
  /** Somebody is off because of it. */
  fatal: boolean;
  seed: number;
}
export interface Reel {
  cues: readonly Cue[];
  /** In ms. */
  length: number;
  /** Which tick is up, with its fraction. */
  tickAt(ms: number): number;
  /** And when a tick is. */
  msAt(tick: number): number;
}

const MS = 1000 / TICKS;
const MOST_BIG = 3;
/** Ticks that are slow before a big moment, and after it. */
const BEFORE = 11;
const AFTER = 12;
const HOLD = { big: 260, walked: 620, small: 70, none: 0 };
/** The negative goes from light to dark and back. More than three flashes a second can bring on a seizure, so there is one in this long at most. */
export const FLASH_EVERY_MS = 1500;
/** How long the last picture stays. */
const REST_MS = 900;

function wordFor(what: Happening): Word {
  if (what.kind === 'slam') return what.ghost ? 'ghost' : what.on.length ? 'slam' : 'miss';
  if (what.kind === 'out') return what.walked ? 'walked' : 'out';
  return what.kind;
}

export function reelOf(take: Take, feel: Feel, deck: Deck): Reel {
  const fatal = (what: Happening): boolean =>
    take.happenings.some((h) => h.kind === 'out' && h.tick > what.tick && h.tick < what.tick + 60 && ((what.kind === 'hit' && h.who === what.who) || (what.kind === 'block' && h.who === what.by) || (what.kind === 'clash' && (h.who === what.by || h.who === what.who)) || (what.kind === 'slam' && what.on.includes(h.who))));
  const weigh = (what: Happening): number => {
    if (what.kind === 'close' || what.kind === 'out') return 0;
    if (what.kind === 'slam' && !what.on.length) return 0;
    return (fatal(what) ? 3 : 0) + (what.kind === 'slam' ? 0.5 + what.on.length * 0.5 : what.kind === 'block' ? 1.1 : what.kind === 'clash' ? 1 : 0.8);
  };
  const big = new Set<Happening>();
  for (const what of [...take.happenings].sort((a, b) => weigh(b) - weigh(a))) {
    if (big.size >= MOST_BIG || weigh(what) < 1) break;
    if ([...big].every((b) => Math.abs(b.tick - what.tick) > BEFORE + AFTER)) big.add(what);
  }

  const last = take.frames.length - 1;
  const pace = new Array<number>(last + 1).fill(1);
  const held = new Array<number>(last + 1).fill(0);
  for (const what of take.happenings) {
    const how = big.has(what) ? 'big' : what.kind === 'out' ? (what.walked ? 'walked' : 'none') : what.kind === 'close' ? 'none' : 'small';
    held[what.tick] = Math.max(held[what.tick]!, HOLD[how]);
    if (how !== 'big') continue;
    for (let i = Math.max(0, what.tick - BEFORE); i < what.tick; i++) pace[i] = Math.min(pace[i]!, feel.slow);
    for (let i = what.tick; i < Math.min(last + 1, what.tick + AFTER); i++) pace[i] = Math.min(pace[i]!, Math.min(1, feel.slow * 2));
  }
  // starts[i] is when tick i comes up, before time stops on it.
  const starts = [0];
  for (let i = 0; i <= last; i++) starts.push(starts[i]! + held[i]! + MS / pace[i]!);

  let flashed = -Infinity;
  const cues = take.happenings.map((what): Cue => {
    const isBig = big.has(what);
    const at = starts[what.tick]!;
    const staging = isBig ? deck.pick(STAGINGS, (s) => (s === 'negative' && at - flashed < FLASH_EVERY_MS ? 0 : BIG[s])) : null;
    if (staging === 'negative') flashed = at;
    const kind = wordFor(what);
    const notes = NOTES[kind];
    return {
      tick: what.tick, at, hold: held[what.tick]!, what, big: staging, fatal: fatal(what), seed: what.tick * 7 + what.x * 3,
      word: deck.pick<string>(WORDS[staging === 'quiet' ? 'quiet' : kind]),
      note: notes && !isBig && deck.maybe(0.3) ? deck.pick<string>(notes) : '',
    };
  });
  return {
    cues,
    length: starts[last + 1]! + REST_MS,
    msAt: (tick) => starts[Math.min(last, Math.max(0, tick))]!,
    tickAt: (ms) => {
      let [lo, hi] = [0, last];
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (starts[mid]! <= ms) lo = mid;
        else hi = mid - 1;
      }
      const into = ms - starts[lo]! - held[lo]!;
      return Math.min(last, lo + Math.max(0, Math.min(0.999, into / (MS / pace[lo]!))));
    },
  };
}
