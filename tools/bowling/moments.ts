/** Anime mode, the part without drawing: what gets shouted, how time stops when the ball hits, and how often the picture may flash. Pure. */
import { cardOf, playerUp, TICKS_PER_SECOND, type GameState, type Lane } from './game.ts';
import { FASTEST, SLOWEST } from './pins.ts';

export const STYLES = ['normal', 'anime'] as const;
export type Style = (typeof STYLES)[number];

// ---------- Time ----------

/** The picture stands still while the impact frames are up, goes on in slow motion, then catches up with the game, which never waited. */
export const HOLD_MS = 190;
const SLOW_MS = 240;
const SLOW = 0.35;
const FAST = 1.7;
const PEAK = HOLD_MS + SLOW_MS * (1 - SLOW);
/** From the hit until the picture is back in step. */
export const LATE_MS = HOLD_MS + SLOW_MS + PEAK / (FAST - 1);

/** How far the picture is behind the game, this long after the ball hit the pins. */
export function lagAt(ms: number): number {
  if (ms < HOLD_MS) return Math.max(0, ms);
  const slow = ms - HOLD_MS;
  if (slow < SLOW_MS) return HOLD_MS + slow * (1 - SLOW);
  return Math.max(0, PEAK - (slow - SLOW_MS) * (FAST - 1));
}

/** One moment of a lane, `part` of a tick after `tick`. */
export interface Moment {
  tick: number;
  part: number;
  lane: Lane;
}

/** The moments of a lane that were drawn lately, to look back at. */
export class Replay {
  private readonly past: Moment[] = [];

  add(m: Moment): void {
    const oldest = m.tick - (LATE_MS / 1000) * TICKS_PER_SECOND;
    while (this.past[0] && this.past[0].tick < oldest) this.past.shift();
    this.past.push(m);
  }

  /** What there was to see this many milliseconds before the last moment. */
  before(ms: number): Moment {
    const last = this.past.at(-1)!;
    const at = last.tick + last.part - (ms / 1000) * TICKS_PER_SECOND;
    return this.past.findLast((m) => m.tick + m.part <= at) ?? this.past[0]!;
  }
}

// ---------- Flashes ----------

/** Impact frames go from light to dark and back once or twice. More than three flashes a second can bring on a seizure, so all lanes together get one set in this long. */
export const FLASH_EVERY_MS = 1500;

export class Flashes {
  private last = -Infinity;

  /** Whether the picture may flash now. If so, this counts as one. */
  take(now: number): boolean {
    if (now - this.last < FLASH_EVERY_MS) return false;
    this.last = now;
    return true;
  }
}

// ---------- Words ----------

/** What the lettering looks like, and what happens around it. */
export type Tone = 'gold' | 'nice' | 'calm' | 'gloom';

/** What kind of moment it is. The director (director.ts) chooses how to stage it. */
export type Scene = 'strike' | 'spare' | 'nice' | 'gutter' | 'split' | 'shrug';

export interface Shout {
  text: string;
  /** The same feeling in katakana, or '' for none. Drawn from strokes (kana.ts), because many TVs have no Japanese font. */
  kana: string;
  detail: string;
  tone: Tone;
  scene: Scene;
  /** Strikes in a row. */
  streak: number;
}

const RUNS = ['STRIKE!', 'DOUBLE!!', 'TURKEY!!!'];

/** The first of each is the usual one. */
const SAYS = {
  nice: ['NICE!', 'SO NICE!', 'VERY NICE!'],
  spare: ['NICE SPARE!', 'CLEAN!', 'NICE SAVE!'],
  good: ['NOT BAD!', 'OKAY!', 'DECENT!'],
  few: ['HMM…', 'WELL…', 'UH…'],
  close: ['SO CLOSE!', 'ALMOST!', 'ARGH!'],
  rest: ['OH WELL…', 'MEH…', 'HMPH…'],
  gutter: ['GUTTER…', 'OH NO…', 'WHY…'],
  missed: ['MISSED…', 'AIR BALL…', 'NOTHING…'],
  split: ['NO WAY!', 'SERIOUSLY?!', 'CURSED!'],
} as const;

/** What a ball deserves, while the pins are cleared. `seed` picks among the words that fit. */
export function shoutFor(lane: Lane, seed = 0): Shout | null {
  if (lane.phase !== 'clear' || !lane.outcome) return null;
  const { kind, pins, streak } = lane.outcome;
  const say = (of: keyof typeof SAYS): string => SAYS[of][seed % SAYS[of].length]!;
  const speed = `${Math.round(lane.speed * 3.6)} km/h`;
  const detail = `${pins} ${pins === 1 ? 'pin' : 'pins'} · ${speed}`;
  const shout = (text: string, sound: string, tone: Tone, scene: Scene, small = detail): Shout => ({ text, kana: sound, detail: small, tone, scene, streak });
  switch (kind) {
    case 'strike':
      return shout(RUNS[streak - 1] ?? `${streak} IN A ROW!!!`, streak > 2 ? 'ゴゴゴゴ' : 'ストライク', 'gold', 'strike', speed);
    case 'spare':
      return shout(say('spare'), 'ナイス', 'nice', 'spare', `Spare · ${speed}`);
    case 'gutter':
      return shout(say('gutter'), 'ガーン', 'gloom', 'gutter', `Gutter ball · ${speed}`);
    case 'split':
      return shout(say('split'), 'ガーン', 'gloom', 'split', `Split · ${detail}`);
    case 'pins':
      if (!pins) return shout(say('missed'), 'シーン', 'gloom', 'gutter', `No pins · ${speed}`);
      if (lane.faced === 10) return pins > 7 ? shout(say('nice'), 'ナイス', 'nice', 'nice') : shout(say(pins > 4 ? 'good' : 'few'), '', 'calm', 'shrug');
      return shout(say(lane.faced - pins === 1 ? 'close' : 'rest'), '', 'calm', 'shrug');
  }
}

/** Strikes in a row that somebody has going into their next ball. It feeds the fire around it. */
export function heat(s: GameState, player: number): number {
  const rolls = s.rolls[player] ?? [];
  // Ten after a gutter ball is a spare, so go through them in order.
  let run = 0;
  for (let i = 0; i < rolls.length; i++) {
    if (rolls[i] === 10) run++;
    else {
      run = 0;
      i++;
    }
  }
  return run;
}

/** Every throw is a special attack, and its name is called out. */
const MOVES = {
  fire: ['FORBIDDEN ART: TEN PIN ECLIPSE', 'FINAL FORM: BURNING TURKEY', 'ANCIENT SECRET: LANE OF FLAMES'],
  left: ['CRESCENT MOON SPIRAL', 'DRAGON TAIL CURVE', 'LEFT HAND OF FATE'],
  right: ['GALAXY BEND', 'SERPENT RIVER SWEEP', 'RIGHTEOUS CURVE'],
  fast: ['METEOR CANNON', 'THUNDER EXPRESS', 'NO MERCY STRAIGHT', 'RHINO COMET'],
  slow: ['GENTLE SNAIL OF DOOM', 'GRANDMA’S REVENGE', 'SLEEPY BOULDER', 'INEVITABLE MARBLE'],
  rest: ['CLEAN-UP PROTOCOL', 'LAST PIN JUSTICE', 'UNFINISHED BUSINESS'],
  plain: ['HONEST ROLL', 'PATH OF TEN PINS', 'WOODEN FLOOR WALTZ', 'SPHERE OF DESTINY'],
} as const;

/** `seed` picks among the names that fit, so the same ball is always called the same. */
export function moveName(lane: Lane, strikes: number, seed: number): string {
  const power = (lane.speed - SLOWEST) / (FASTEST - SLOWEST);
  const hook = lane.ball?.hook ?? 0;
  const kind = strikes > 1 ? 'fire' : hook < -0.3 ? 'left' : hook > 0.3 ? 'right' : lane.faced < 10 ? 'rest' : power > 0.8 ? 'fast' : power < 0.3 ? 'slow' : 'plain';
  return MOVES[kind][seed % MOVES[kind].length]!;
}

const EPISODES = ['THE PINS MUST FALL', 'A BALL WITH NO PAST', 'TEARS IN THE GUTTER', 'RENTED SHOES, BORROWED TIME', 'THE OIL REMEMBERS', 'TEN AGAINST ONE', 'BEYOND THE FOUL LINE', 'THE SEVENTH PIN KNOWS', 'GUTTERS REMEMBER EVERYTHING', 'MY RIVAL IS A TRIANGLE', 'LANE OF A THOUSAND SIGHS', 'THE BALL RETURNS'];

export interface Title {
  small: string;
  big: string;
}

/** The card before a ball: the episode, when a game begins, and the last frame. */
export function titleFor(s: GameState, lane: Lane, seed = 0): Title | null {
  if (s.phase !== 'playing' || lane.phase !== 'ready') return null;
  const player = playerUp(lane);
  const { next } = cardOf(s, player);
  if (next?.ball !== 0) return null;
  if (next.frame === s.config.frames - 1) return { small: 'THIS IS IT', big: 'FINAL FRAME' };
  // Taking turns, only the first of them opens the episode.
  return next.frame === 0 && lane.up === 0 ? { small: `EPISODE ${s.game}`, big: EPISODES[(s.game - 1 + seed) % EPISODES.length]! } : null;
}

/** A pin that is still up, but leaning enough to hope or to fear: everybody holds their breath. */
export function wobbling(lane: Lane): { id: number; lean: number } | null {
  if (lane.phase !== 'rolling' || !lane.ball?.gone) return null;
  const up = lane.pins.filter((p) => !p.down);
  if (!up.length || up.length > 3) return null;
  const worst = up.reduce((a, b) => (Math.hypot(b.tx, b.tz) > Math.hypot(a.tx, a.tz) ? b : a));
  const lean = Math.hypot(worst.tx, worst.tz);
  return lean > 0.03 ? { id: worst.id, lean: lean * (Math.sign(worst.tx) || 1) } : null;
}
